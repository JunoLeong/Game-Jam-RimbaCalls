// three.js battle stage: parallax forest backdrop, enemy billboards with a white sticker outline,
// the summoned animal charging in, and hit sparks. The HTML UI (HUD, dialog, canvas) sits on top.
import {
  WebGLRenderer, Scene, OrthographicCamera, PlaneGeometry, Mesh, MeshBasicMaterial,
  CanvasTexture, TextureLoader, SRGBColorSpace, Group, Points, BufferGeometry,
  Float32BufferAttribute, PointsMaterial, AdditiveBlending, Color, Vector3,
  LinearFilter,
} from 'three';

// Stage space: x in [-1, 1] * aspect, y in [-1, 1]. Camera is orthographic so sprites stay crisp.
const H = 2;
const ENEMY_X2 = -0.12; // enemy2's position, as a fraction of half-width (left side)
const ENEMY_GAP = 0.55; // enemy1 stands this far left of enemy2, in stage units, so the pair never squeezes together on a narrow stage
const ENEMY_SCALE = 0.55; // shrink the enemies so the stage isn't crowded
const ANIMAL_H = 0.52; // summoned animal's base height in stage units (stage is 2 tall); x0.7 / 1 / 1.25 by draw quality
const FLEE_SECONDS = 2.2; // how long the beaten enemies take to run off screen (main.js waits a bit longer than this before the win screen)
const ANIMAL_MAX_W = 0.62; // and its base width never exceeds this, so flat animals aren't huge

export function createStage(host, spriteUrl) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  host.appendChild(renderer.domElement);
  Object.assign(renderer.domElement.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });

  const scene = new Scene();
  const cam = new OrthographicCamera(-1, 1, 1, -1, -10, 10);
  let aspect = 1.6;

  // ---- backdrop (three layers of the same art at different scales, for a slow parallax drift) ----
  const loader = new TextureLoader();
  const bgTex = loader.load('assets/background/battle_bg.png');
  bgTex.colorSpace = SRGBColorSpace;
  const bg = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: bgTex }));
  bg.position.z = -5;
  scene.add(bg);

  // ---- sprite helper ----
  const texCache = {};
  function tex(key) {
    if (texCache[key]) return texCache[key];
    const url = spriteUrl(key);
    if (!url) return null;
    const t = loader.load(url, () => {
      t.userData.loaded = true;
      t.minFilter = LinearFilter;
      t.generateMipmaps = false;
      (t.userData.waiting || []).forEach((fn) => fn());
    });
    t.userData = { loaded: false, waiting: [] };
    t.colorSpace = SRGBColorSpace;
    return (texCache[key] = t);
  }

  // Pure-white copy of a loaded sprite (same alpha, every colour pixel turned white). Offsetting this behind the
  // real sprite gives a clean sticker outline; offsetting the coloured sprite itself would just look like ghost layers.
  function whiteOf(t) {
    if (t.userData.white) return t.userData.white;
    const img = t.image, c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    const w = new CanvasTexture(c);
    w.minFilter = LinearFilter;
    w.generateMipmaps = false;
    w.colorSpace = SRGBColorSpace;
    return (t.userData.white = w);
  }

  // White sticker outline: the same sprite drawn 8 times offset around it (white, behind), then the real one.
  function outlined(key, height, flip) {
    const t = tex(key);
    const g = new Group();
    if (!t) return g;
    const mk = (color, z) => {
      const m = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: t, transparent: true, color, alphaTest: 0.02 }));
      m.position.z = z;
      return m;
    };
    const outline = [];
    for (let i = 0; i < 8; i++) {
      const m = mk(0xffffff, -0.01);
      m.userData.angle = (i / 8) * Math.PI * 2;
      outline.push(m);
      g.add(m);
    }
    const main = mk(0xffffff, 0);
    g.add(main);
    g.userData = { outline, main, height, flip: !!flip };
    return g;
  }

  function sizeSprite(g) {
    const t = g.userData.main && g.userData.main.material.map;
    if (!t || !t.userData.loaded) return false;
    const h = g.userData.height, w = h * (t.image.width / t.image.height);
    const px = 0.012; // outline thickness in stage units
    g.userData.main.scale.set(g.userData.flip ? -w : w, h, 1);
    g.userData.outline.forEach((m) => {
      if (!m.userData.white) { m.material.map = whiteOf(t); m.material.needsUpdate = true; m.userData.white = true; }
      m.scale.set(g.userData.flip ? -w : w, h, 1);
      m.position.x = Math.cos(m.userData.angle) * px;
      m.position.y = Math.sin(m.userData.angle) * px;
    });
    g.userData.w = w;
    return true;
  }

  // ---- actors ----
  const actors = {};
  const root = new Group();
  scene.add(root);
  function addActor(id, key, height, xFrac, footY, opts = {}) {
    const g = outlined(key, height, opts.flip);
    g.userData.id = id; g.userData.xFrac = xFrac; g.userData.footY = footY;
    g.userData.phase = Math.random() * 6;
    root.add(g);
    actors[id] = g;
    // the frightened running pose: same spot, hidden until the enemy is beaten. The art faces right, so it is
    // flipped to run left, away from the animals.
    if (opts.runKey) {
      const r = outlined(opts.runKey, height * (opts.runScale || 1), true);
      r.visible = false;
      r.userData.id = id + ':run'; r.userData.isRun = true; r.userData.owner = g;
      root.add(r);
      g.userData.run = r;
    }
  }
  // runScale: the running pose is drawn bigger in its picture than the standing one, so shrink it to match the standing height
  // slot 0 stands nearest the animals, higher slots further left
  const CREWS = {
    1: [['enemy2', 'parang', 1.15, -0.92, 0], ['enemy1', 'axe', 1.05, -0.88, 1]],
    // level 2 reads left to right: excavator (back, large) / chainsaw worker (front) / surveyor (right, mid)
    2: [['enemy2', 'surveyor', 1.1, -0.91, 0], ['enemy1', 'chainsaw', 1.4, -0.96, 1], ['enemy3', 'driver', 1.55, -0.88, 2]],
    // level 3: excavator_driver (back) / chainsaw / burner / villain_bos_tebang (front)
    3: [
      ['enemy4', 'bostebang', 1.42, -0.95, 0],
      ['enemy2', 'burner', 1.25, -0.93, 1],
      ['enemy1', 'chainsaw', 1.35, -0.96, 2],
      ['enemy3', 'driver', 1.55, -0.88, 3],
    ],
  };
  let crewGap = ENEMY_GAP, crewN = 2;
  function setCrew(n) {
    Object.values(actors).forEach((g) => { root.remove(g); if (g.userData.run) root.remove(g.userData.run); });
    Object.keys(actors).forEach((k) => delete actors[k]);
    const list = CREWS[n] || CREWS[1];
    crewGap = list.length > 2 ? 0.45 : ENEMY_GAP; crewN = list.length;
    [...list].reverse().forEach(([id, key, h, foot, slot]) => {
      addActor(id, key, h * ENEMY_SCALE, null, foot, { runKey: 'run_' + key, runScale: 0.95 });
      actors[id].userData.slot = slot;
    });
  }
  setCrew(1);

  const animal = new Group();
  animal.visible = false;
  scene.add(animal);
  let animalKey = null;

  // ---- sparks ----
  const SPARKS = 60;
  const sparkGeo = new BufferGeometry();
  sparkGeo.setAttribute('position', new Float32BufferAttribute(new Float32Array(SPARKS * 3), 3));
  const sparkMat = new PointsMaterial({ size: 0.06, color: new Color(0xffd25a), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
  const sparks = new Points(sparkGeo, sparkMat);
  sparks.position.z = 3;
  scene.add(sparks);
  const vel = Array.from({ length: SPARKS }, () => new Vector3());
  let sparkLife = 0;

  // ---- animation state ----
  const fx = { shake: 0, windup: 0, flee: 0, fleeing: false, strike: 0, strikeDir: 1, t: 0, charge: null };
  const clock = { last: performance.now() };
  let running = true;

  function layout() {
    const r = host.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    aspect = w / h;
    cam.left = -aspect; cam.right = aspect; cam.top = 1; cam.bottom = -1;
    cam.updateProjectionMatrix();
    // 'cover' the backdrop
    const img = bgTex.image;
    const ir = img ? img.width / img.height : 1.5;
    const bh = aspect > ir ? (2 * aspect) / ir : H, bw = bh * ir;
    bg.scale.set(bw * 1.06, bh * 1.06, 1);
  }

  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - clock.last) / 1000);
    clock.last = now;
    fx.t += dt;

    // size sprites once their textures have decoded (the hidden running poses too, so they are ready when needed)
    Object.values(actors).forEach((g) => {
      if (!g.userData.sized) g.userData.sized = sizeSprite(g);
      const r = g.userData.run;
      if (r && !r.userData.sized) r.userData.sized = sizeSprite(r);
    });

    // parallax drift on the backdrop
    bg.position.x = Math.sin(fx.t * 0.25) * 0.03 * aspect;

    // enemies: placement + each one's own idle motion
    // slot x positions: 3 enemies spread across the stage (right to left: surveyor, chainsaw, excavator); 2 enemies keep the old pair spacing.
    // On narrow stages enforce a minimum gap and shift the group right if the leftmost would leave the frame.
    const crewX = [];
    if (crewN > 2) {
      const fr = crewN >= 4 ? [0.08, -0.16, -0.42, -0.70] : [0.02, -0.30, -0.62];
      const minG = crewN >= 4 ? 0.38 : 0.5;
      const leftEdge = -aspect + 0.45;
      for (let i = 0; i < crewN; i++) crewX[i] = i === 0 ? fr[0] * aspect : Math.min(fr[i] * aspect, crewX[i - 1] - minG);
      const over = leftEdge - crewX[crewN - 1];
      if (over > 0) for (let i = 0; i < crewN; i++) crewX[i] += over;
    } else {
      const leftEdge = -aspect + 0.38, minGap = 0.3;
      let x2 = ENEMY_X2 * aspect, gap = crewGap;
      if (crewN > 1) { gap = Math.min(crewGap, Math.max(minGap, (x2 - leftEdge) / (crewN - 1))); x2 = Math.max(x2, leftEdge + (crewN - 1) * gap); }
      for (let i = 0; i < crewN; i++) crewX[i] = x2 - i * gap;
    }
    for (const g of Object.values(actors)) {
      const u = g.userData;
      if (!u.sized) continue;
      const baseX = crewX[u.slot];
      let x = baseX, y = u.footY + u.height / 2, rot = 0, sx = 1, sy = 1;
      if (u.id === 'enemy2') { rot = Math.sin(fx.t * 4.5 + u.phase) * 0.07; } // parang / foreman / surveyor
      else if (u.id === 'enemy1') { rot = Math.sin(fx.t * 1.8 + u.phase) * 0.08; } // axe / chainsaw worker
      else if (u.id === 'enemy3') { // excavator: diesel engine mechanical rumble/vibration
        x += Math.sin(fx.t * 32) * 0.0025;
        y += Math.cos(fx.t * 38) * 0.003;
        rot = Math.sin(fx.t * 2.5) * 0.008;
      }
      else if (u.id === 'enemy4') { // Bos Tebang: imposing stance and slow breathing
        rot = Math.sin(fx.t * 2.2 + u.phase) * 0.04;
        y += Math.sin(fx.t * 3.2) * 0.006;
      }

      // hit shake
      if (fx.shake > 0 && u.id !== 'enemy1') x += Math.sin(fx.t * 70) * 0.05 * (fx.shake / 0.4);
      // wind-up: lean back
      if (fx.windup > 0) { const k = ease(1 - fx.windup / 0.6); x -= 0.07 * k; rot += 0.1 * k; }
      // counterattack dash toward the player
      if (fx.strike > 0) { const k = Math.sin((1 - fx.strike / 0.5) * Math.PI); x += k * 1.3 * fx.strikeDir; }
      // flee: switch to the frightened running pose and bolt off to the left (the two don't leave in perfect step)
      const run = u.run && u.run.userData.sized ? u.run : null;
      if (fx.fleeing && run) {
        const delay = u.slot * 0.12;               // the parang worker is nearer the animals, so he bolts first
        const t = Math.max(0, fx.flee - delay);
        const k = Math.min(1, t / FLEE_SECONDS);
        // accelerate away: slow start, then a sprint (ease-in), well past the left edge
        const rx = baseX - k * k * (baseX + aspect + 1.4) - k * 0.1;
        const bob = Math.abs(Math.sin(fx.t * 11 + u.phase)) * 0.045 * (t > 0 ? 1 : 0); // running bounce (slower steps to match the slower run)
        g.visible = false;
        run.visible = true;
        run.position.set(rx, u.footY + run.userData.height / 2 + bob, 0);
        run.rotation.z = 0;
        run.children.forEach((m) => { m.material.opacity = 1; });
        continue;
      }
      if (fx.fleeing) { const k = ease(Math.min(1, fx.flee)); x -= k * 2.4; rot -= k * 0.35; } // fallback: slide away
      else { g.visible = true; if (u.run) u.run.visible = false; }

      g.position.set(x, y, 0);
      g.rotation.z = rot;
      g.scale.set(sx, sy, 1);
      g.children.forEach((m) => { m.material.opacity = fx.fleeing ? 1 - Math.min(1, fx.flee) : 1; });

    }
    if (fx.shake > 0) fx.shake = Math.max(0, fx.shake - dt);
    if (fx.windup > 0) fx.windup = Math.max(0, fx.windup - dt);
    if (fx.strike > 0) fx.strike = Math.max(0, fx.strike - dt);
    if (fx.fleeing) fx.flee += dt;

    // summoned animal
    if (fx.charge) {
      const c = fx.charge;
      c.t += dt;
      const k = Math.min(1, c.t / c.dur);
      animal.visible = true;
      animal.position.x = c.fromX + (c.toX - c.fromX) * ease(k);
      // feet on the ground line (-0.9): centre = ground + half the animal's current height
      const ah = animal.userData.h || ANIMAL_H;
      animal.position.y = -0.9 + (ah * c.scale) / 2 + Math.sin(k * Math.PI) * 0.15;
      animal.scale.setScalar(c.scale);
      animal.children.forEach((m) => { m.material.opacity = 1; });
      if (k >= 1 && !c.landed) { c.landed = true; if (c.onLand) c.onLand(); }
    }
    if (fx.fade) {
      fx.fade -= dt;
      const o = Math.max(0, fx.fade / 0.4);
      animal.children.forEach((m) => { m.material.opacity = o; });
      if (fx.fade <= 0) { animal.visible = false; fx.fade = 0; fx.charge = null; }
    }

    // sparks
    if (sparkLife > 0) {
      sparkLife -= dt;
      const pos = sparkGeo.attributes.position;
      for (let i = 0; i < SPARKS; i++) {
        pos.array[i * 3] += vel[i].x * dt; pos.array[i * 3 + 1] += vel[i].y * dt; vel[i].y -= 2.2 * dt;
      }
      pos.needsUpdate = true;
      sparkMat.opacity = Math.max(0, sparkLife / 0.7);
    }

    renderer.render(scene, cam);
  }

  function setAnimal(key, flip = true) {
    while (animal.children.length) animal.remove(animal.children[0]);
    const t = tex(key);
    if (!t) return;
    const apply = () => {
      // size by height, but long flat animals (crocodile, clouded leopard) would then be twice as wide as the others,
      // so cap the width too and shrink both together.
      const ar = t.image.width / t.image.height;
      let h = ANIMAL_H, w = h * ar;
      if (w > ANIMAL_MAX_W) { w = ANIMAL_MAX_W; h = w / ar; }
      animal.userData.h = h; // actual height, so the feet stay on the ground whatever the shape
      const m = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.02 }));
      m.scale.set(flip ? -w : w, h, 1);
      // soft white outline for the animal too
      for (let i = 0; i < 8; i++) {
        const o = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: whiteOf(t), transparent: true, alphaTest: 0.02 }));
        const a = (i / 8) * Math.PI * 2;
        o.scale.copy(m.scale); o.position.set(Math.cos(a) * 0.012, Math.sin(a) * 0.012, -0.01);
        animal.add(o);
      }
      animal.add(m);
    };
    if (t.userData.loaded) apply(); else t.userData.waiting.push(() => { if (animalKey === key) apply(); });
    animalKey = key;
  }

  layout();
  window.addEventListener('resize', layout);
  new ResizeObserver(layout).observe(host);
  requestAnimationFrame(frame);

  return {
    setBackground(url) {
      loader.load(url, (t) => { t.colorSpace = SRGBColorSpace; bg.material.map = t; bg.material.needsUpdate = true; bgTex.image = t.image; });
    },
    /** Rebuild textures after Sprites finished cutting the art. */
    /** 1 = axe + parang workers, 2 = Bos Tebang's hired crew (three). */
    setCrew,
    refresh() { Object.values(actors).forEach((g) => { g.userData.sized = false; }); },
    reset() {
      fx.fleeing = false; fx.flee = 0; fx.shake = 0; fx.windup = 0; fx.strike = 0; fx.charge = null; fx.fade = 0;
      animal.visible = false; sparkMat.opacity = 0; sparkLife = 0;
    },
    shake() { fx.shake = 0.4; },
    windup() { fx.windup = 0.6; },
    /** Bos Tebang's crew dashes at the player (right) and back. */
    strike() { fx.strike = 0.5; fx.strikeDir = 1; },
    flee() { fx.fleeing = true; fx.flee = 0; },
    /** Animal appears at the right edge and charges the enemies. scale: 0.8 / 1.15 / 1.5 by quality. */
    summon(key, scale, onLand) {
      setAnimal(key, key !== 'rafflesia'); // the Rafflesia art is already drawn with its buds on the right (trailing as it enters leftward), so it must not be mirrored like the animals
      fx.fade = 0;
      fx.charge = { t: 0, dur: 0.45, fromX: aspect * 0.82, toX: aspect * 0.02, y: -0.9 + (ANIMAL_H * scale) / 2, scale, onLand };
    },
    burst() {
      const pos = sparkGeo.attributes.position;
      const cx = animal.position.x - 0.3, cy = animal.position.y;
      for (let i = 0; i < SPARKS; i++) {
        pos.array[i * 3] = cx; pos.array[i * 3 + 1] = cy; pos.array[i * 3 + 2] = 0;
        const a = Math.random() * Math.PI * 2, s = 0.6 + Math.random() * 1.6;
        vel[i].set(Math.cos(a) * s, Math.sin(a) * s + 0.4, 0);
      }
      pos.needsUpdate = true;
      sparkLife = 0.7; sparkMat.opacity = 1;
    },
    fadeAnimal() { fx.fade = 0.4; },
    dispose() { running = false; renderer.dispose(); window.removeEventListener('resize', layout); },
  };
}
