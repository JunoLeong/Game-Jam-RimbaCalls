// three.js battle stage: parallax forest backdrop, enemy billboards with a white sticker outline,
// the summoned animal charging in, and hit sparks. The HTML UI (HUD, dialog, canvas) sits on top.
import {
  WebGLRenderer, Scene, OrthographicCamera, PlaneGeometry, Mesh, MeshBasicMaterial,
  CanvasTexture, TextureLoader, SRGBColorSpace, Group, Points, BufferGeometry,
  Float32BufferAttribute, PointsMaterial, AdditiveBlending, Color, Vector3,
} from 'three';

// Stage space: x in [-1, 1] * aspect, y in [-1, 1]. Camera is orthographic so sprites stay crisp.
const H = 2;
const ENEMY_X = { bos: -0.62, machine: -0.30, saw: 0.10 }; // fractions of half-width, left side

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
    const t = loader.load(url, () => { t.userData.loaded = true; (t.userData.waiting || []).forEach((fn) => fn()); });
    t.userData = { loaded: false, waiting: [] };
    t.colorSpace = SRGBColorSpace;
    return (texCache[key] = t);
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
  }
  addActor('machine', 'excavator', 1.05, ENEMY_X.machine, -0.88);
  addActor('bos', 'bos', 1.5, ENEMY_X.bos, -0.95);
  addActor('saw', 'chainsaw', 1.15, ENEMY_X.saw, -0.92);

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

    // size sprites once their textures have decoded
    Object.values(actors).forEach((g) => { if (!g.userData.sized) g.userData.sized = sizeSprite(g); });

    // parallax drift on the backdrop
    bg.position.x = Math.sin(fx.t * 0.25) * 0.03 * aspect;

    // enemies: placement + each one's own idle motion
    for (const g of Object.values(actors)) {
      const u = g.userData;
      if (!u.sized) continue;
      const baseX = u.xFrac * aspect;
      let x = baseX, y = u.footY + u.height / 2, rot = 0, sx = 1, sy = 1;
      if (u.id === 'bos') { // rants: leans and squashes in a short burst, then rests
        const c = (fx.t % 2.4) / 2.4;
        if (c < 0.5) { const s = Math.sin((c / 0.5) * Math.PI * 4); rot = -s * 0.05; sy = 1 - Math.abs(s) * 0.04; sx = 1 + Math.abs(s) * 0.03; }
      } else if (u.id === 'saw') { rot = Math.sin(fx.t * 4.5 + u.phase) * 0.07; }
      else if (u.id === 'machine') { x += Math.sin(fx.t * 40) * 0.003; y += Math.cos(fx.t * 47) * 0.003; rot = Math.sin(fx.t * 2.1) * 0.012; }

      // hit shake
      if (fx.shake > 0) x += Math.sin(fx.t * 70) * 0.05 * (fx.shake / 0.4);
      // wind-up: lean back
      if (fx.windup > 0) { const k = ease(1 - fx.windup / 0.6); x -= 0.07 * k; rot += 0.1 * k; }
      // counterattack dash toward the player
      if (fx.strike > 0) { const k = Math.sin((1 - fx.strike / 0.5) * Math.PI); x += k * 1.3 * fx.strikeDir; }
      // flee off screen to the left
      if (fx.fleeing) { const k = ease(Math.min(1, fx.flee)); x -= k * 2.4; rot -= k * 0.35; }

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
      animal.position.y = c.y + Math.sin(k * Math.PI) * 0.15;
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
      const h = 1.3, w = h * (t.image.width / t.image.height);
      const m = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.02 }));
      m.scale.set(flip ? -w : w, h, 1);
      // soft white outline for the animal too
      for (let i = 0; i < 8; i++) {
        const o = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.02 }));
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
    /** Rebuild textures after Sprites finished cutting the art. */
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
      setAnimal(key, true);
      fx.fade = 0;
      fx.charge = { t: 0, dur: 0.45, fromX: aspect * 0.82, toX: aspect * 0.02, y: -0.9 + (1.3 * scale) / 2, scale, onLand };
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
