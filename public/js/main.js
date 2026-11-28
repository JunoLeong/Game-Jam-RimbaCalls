(function () {
  const $ = (id) => document.getElementById(id);
  const canvas = $('draw');
  const ctx = canvas.getContext('2d');

  // ---- tuning ----
  const MIN_SCORE = 0.4;                // recognizer score needed to accept the drawing
  const DAMAGE = { 3: 30, 2: 20, 1: 10 }; // % of progress by star tier
  const SCRIPTED = [];                  // rounds where Kak Ranger forces a specific animal (empty = free choice)
  const SAFE_ROUNDS = 2;                // enemy does not counterattack during these first rounds
  const TRACE_TOL = 14;                 // px (on a 400px canvas) that still counts as "on the outline"
  const TRACE_MIN_FIT = 0.7;            // share of ink that must lie on the outline
  const TRACE_MIN_COVER = 0.7;          // share of the outline that must be traced
  // Both gates are required: a weighted total alone lets a full-canvas scribble pass on coverage.
  const LIVES = 3;
  // Enemy counterattacks after every summon once the scripted tutorial rounds are over.
  // Animals (attack) damage the enemy; plants (defence) give shield charges that block counterattacks.

  // ---- state ----
  const S = {
    hp: 100, round: 0, selected: null, startTime: 0, stroke: [], drawing: false,
    busy: false, used: new Set(), timerId: null, tries: 0, lives: LIVES, shield: 0,
  };

  function renderStatus() {
    const ico = (name) => `<img src="assets/ui/sliced/${name}.png" alt="" draggable="false">`;
    $('hearts').innerHTML = ico('heart_full_small').repeat(S.lives) + ico('heart_empty_small').repeat(LIVES - S.lives);
    $('shield').innerHTML = ico('shield_leaf').repeat(S.shield);
  }
  // Boss bar drains from the right. The red art only spans 7.4%..84.1% of bar_red.png (wood cap on the
  // left, vine on the right), so map 0..100% onto that span instead of the whole image width.
  const BAR_L = 7.4, BAR_R = 84.1;
  function setHp(pct) {
    const edge = BAR_L + (BAR_R - BAR_L) * (pct / 100);
    $('hpfill').style.clipPath = `inset(0 ${100 - edge}% 0 0)`;
  }

  const animalById = (id) => ANIMALS.find((a) => a.id === id);

  // ---- canvas sizing ----
  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redraw();
  }
  const W = () => canvas.getBoundingClientRect().width;
  const H = () => canvas.getBoundingClientRect().height;

  // ---- dialog ----
  function say(bm, en) {
    $('dialog').dataset.bm = bm; $('dialog').dataset.en = en;
    $('dialog').innerHTML = `<div class="bm">Kak Ranger: ${bm}</div><div class="en">${en}</div>`;
  }

  // ---- selector ----
  function buildSelector() {
    const el = $('selector');
    el.innerHTML = '';
    ANIMALS.forEach((a) => {
      const b = document.createElement('div');
      b.className = 'animalbtn';
      b.id = 'btn-' + a.id;
      const kind = a.type === 'plant' ? '🛡 defend' : '⚔ attack';
      b.innerHTML = `<span class="em">${Sprites.img('sil_' + a.id, 'sil', a.emoji)}</span><span>${a.short || a.name}</span><span class="kind">${kind}</span>`;
      b.onclick = () => selectAnimal(a.id);
      el.appendChild(b);
    });
  }

  function refreshSelector() {
    const forced = S.round < SCRIPTED.length ? SCRIPTED[S.round] : null;
    ANIMALS.forEach((a) => {
      const b = $('btn-' + a.id);
      b.classList.toggle('active', S.selected === a.id);
      b.classList.toggle('hint', !S.busy && !S.selected && !!forced && a.id === forced);
      b.classList.toggle('disabled', S.busy || (forced && a.id !== forced));
    });
  }

  function selectAnimal(id) {
    if (S.busy) return;
    S.selected = id;
    S.stroke = [];
    S.startTime = performance.now();
    $('acc').textContent = '';
    startTimer();
    refreshSelector();
    redraw();
    const a = animalById(id);
    say(a.hint + '. Ikut garis, lukis laju-laju!', a.hint + '. Follow the line, draw fast!');
  }

  function startTimer() {
    clearInterval(S.timerId);
    S.timerId = setInterval(() => {
      $('timer').textContent = ((performance.now() - S.startTime) / 1000).toFixed(1) + 's';
    }, 100);
  }

  // ---- drawing ----
  function pos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (S.busy) return;
    if (!S.selected) {
      // Don't ignore silently: tell the player to pick an animal first, and flash the buttons.
      const forced = S.round < SCRIPTED.length ? SCRIPTED[S.round] : null;
      say('Pilih binatang dulu, baru lukis.', 'Pick an animal below first, then draw.');
      ANIMALS.filter((a) => !forced || a.id === forced).forEach((a) => {
        const b = $('btn-' + a.id);
        b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash');
      });
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    S.drawing = true;
    S.stroke.push({ ...pos(e), brk: S.stroke.length > 0 }); // brk = new pen-down stroke
    redraw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!S.drawing) return;
    S.stroke.push(pos(e));
    redraw();
  });
  const endStroke = () => { S.drawing = false; };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  function guidePoints() {
    if (!S.selected) return null;
    const a = animalById(S.selected);
    const pad = 0.12;
    const raw = a.outline ? a.outline() : a.shape();
    // The canvas is wider than tall, but outlines are drawn in a centred square so animals keep their proportions.
    const side = guideSide(), ox = (W() - side) / 2, oy = (H() - side) / 2;
    if (a.tilt) {
      // Rotate around the centre of the canvas, shrinking slightly so it stays inside.
      const r = (a.tilt * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), k = 0.9;
      return raw.map((p) => {
        const x = p.x - 0.5, y = p.y - 0.5;
        return { x: ox + (0.5 + (x * c - y * s) * k) * side, y: oy + (0.5 + (x * s + y * c) * k) * side };
      });
    }
    if (a.fill === 'height') {
      // Tall, narrow animal: use almost the full square height, so the outline is big enough
      // that scribbling a box can't fake a trace.
      return raw.map((p) => ({ x: ox + (0.5 + (p.x - 0.5) * 0.9) * side, y: oy + (0.04 + p.y * 0.92) * side }));
    }
    if (a.fill === 'width') {
      // Long, flat animal: span nearly the whole canvas width, centred vertically. The outline's own
      // bounding box is measured so the animal fills the width whatever margin the source art has.
      let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
      raw.forEach((p) => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); });
      const k = (W() * 0.94) / ((x1 - x0) * side); // scale relative to a square of side `side`
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      return raw.map((p) => ({
        x: W() / 2 + (p.x - cx) * side * k,
        y: H() / 2 + (p.y - cy) * side * k,
      }));
    }
    return raw.map((p) => ({
      x: ox + (pad + p.x * (1 - 2 * pad)) * side,
      y: oy + (pad + p.y * (1 - 2 * pad)) * side,
    }));
  }
  const guideSide = () => Math.min(W(), H());

  function drawPath(pts, style, width, glow) {
    if (pts.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = style.color;
    ctx.lineWidth = width;
    if (style.dash) ctx.setLineDash(style.dash);
    if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = 18; }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].brk) ctx.moveTo(pts[i].x, pts[i].y); else ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function redraw() {
    ctx.clearRect(0, 0, W(), H());
    const g = guidePoints();
    if (g) {
      if (animalById(S.selected).outline) {
        // Faint filled silhouette so the player recognises the animal at a glance, then traces its edge.
        ctx.save();
        ctx.fillStyle = 'rgba(139,99,64,.16)';
        ctx.beginPath();
        ctx.moveTo(g[0].x, g[0].y);
        for (let i = 1; i < g.length; i++) ctx.lineTo(g[i].x, g[i].y);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      drawPath(g, { color: 'rgba(139,99,64,.55)', dash: [8, 8] }, 5);
      // start marker
      ctx.fillStyle = '#c9933a';
      ctx.beginPath(); ctx.arc(g[0].x, g[0].y, 7, 0, Math.PI * 2); ctx.fill();
    }
    drawPath(S.stroke, { color: '#8b1a1a' }, 5);
    // glow dot following the pen
    if (S.drawing && S.stroke.length) {
      const p = S.stroke[S.stroke.length - 1];
      ctx.save();
      ctx.shadowColor = '#ffd25a'; ctx.shadowBlur = 20; ctx.fillStyle = '#ffd25a';
      ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  // ---- judging ----
  function tier(sec) { return sec < 3 ? 3 : sec < 6 ? 2 : 1; }
  function quality(score) { return score >= 0.9 ? 'adult' : score >= 0.75 ? 'normal' : 'young'; }

  function done() {
    if (S.busy) return;
    if (!S.selected) { say('Pilih binatang dulu.', 'Pick an animal first.'); return; }
    const seconds = (performance.now() - S.startTime) / 1000;
    const a = animalById(S.selected);
    let ok, score;

    if (a.outline) {
      // Outline animals: judged by how well the stroke traces the silhouette.
      const t = Trace.score(S.stroke, guidePoints(), TRACE_TOL * guideSide() / 400);
      score = t.score;
      ok = t.fit >= TRACE_MIN_FIT && t.coverage >= TRACE_MIN_COVER;
      $('debug').textContent = `trace ${a.id}: fit ${t.fit.toFixed(2)} coverage ${t.coverage.toFixed(2)} score ${score.toFixed(2)} | t=${seconds.toFixed(1)}`;
    } else {
      const result = Recognizer.recognize(S.stroke);
      score = result ? result.scores[S.selected] : 0;
      ok = !!result && result.best.name === S.selected && score >= MIN_SCORE;
      $('debug').textContent = (result
        ? Object.entries(result.scores).map(([k, v]) => k + ':' + v.toFixed(2)).join('  ')
        : 'stroke too small') + '  | t=' + seconds.toFixed(1);
    }

    if (!ok) {
      S.tries++;
      $('acc').textContent = Math.round(score * 100) + '%';
      say('Cuba lagi. Ikut garis ' + a.name + '.', 'Try again. Follow the ' + a.en + ' outline.');
      S.stroke = [];
      S.startTime = performance.now();
      redraw();
      return;
    }
    summon(score, seconds);
  }

  // ---- summon ----
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function summon(score, seconds) {
    S.busy = true;
    clearInterval(S.timerId);
    $('threat').classList.add('hidden');
    refreshSelector();
    const a = animalById(S.selected);
    const stars = tier(seconds);
    const q = quality(score);
    $('acc').textContent = Math.round(score * 100) + '%';
    S.used.add(a.id);

    // 1. glowing trace back along the drawn path
    $('memanggil').style.opacity = 1;
    say(a.call, 'Summoning the ' + a.en + '...');
    const pts = S.stroke.slice();
    const steps = 30;
    for (let i = 2; i <= steps; i++) {
      ctx.clearRect(0, 0, W(), H());
      drawPath(pts, { color: 'rgba(139,26,26,.35)' }, 5);
      drawPath(pts.slice(0, Math.max(2, Math.floor((pts.length * i) / steps))), { color: '#ffd25a' }, 7, '#ffb400');
      await sleep(25);
    }
    $('memanggil').style.opacity = 0;

    // 2. animal bursts out and charges the enemy
    const scale = q === 'adult' ? 1.25 : q === 'normal' ? 1 : 0.7;
    if (stage) stage.summon(a.id, scale); // three.js: the animal runs in from the right
    await sleep(500);

    // 3. effect: animals hurt the enemy, plants raise a shield
    const rt = $('ratetxt');
    const praise = ['', '✨ Cuba lebih laju!', '✨✨ Bagus!', '✨✨✨ Hebat!'][stars];
    if (a.type === 'plant') {
      const charges = stars === 3 ? 2 : 1;
      S.shield = Math.min(3, S.shield + charges);
      renderStatus();
      rt.textContent = praise + `  🛡 +${charges}`;
    } else {
      const dmg = DAMAGE[stars];
      S.hp = Math.max(0, S.hp - dmg);
      setHp(S.hp);
      if (stage) { stage.shake(); stage.burst(); }
      rt.textContent = praise + `  -${dmg}%`;
    }
    rt.style.opacity = 1;
    await sleep(900);
    rt.style.opacity = 0;
    if (stage) stage.fadeAnimal();

    // 3b. enemy counterattack (not during the scripted tutorial rounds, not if already beaten)
    const counter = S.round >= SAFE_ROUNDS && S.hp > 0;
    if (counter) {
      const lost = await enemyAttack();
      if (lost) return;
    }

    // 4. next round or victory
    S.round++;
    S.selected = null;
    S.stroke = [];
    $('timer').textContent = '0.0s';
    ctx.clearRect(0, 0, W(), H());

    if (S.hp <= 0) {
      await victory();
      return;
    }
    S.busy = false;
    nextRoundPrompt();
    refreshSelector();
    redraw();
  }

  // Returns true if the player ran out of lives.
  async function enemyAttack() {
    const rt = $('ratetxt');
    say('Bos Tebang serang balik!', 'Bos Tebang strikes back!');
    // wind-up so the hit never comes out of nowhere
    if (stage) stage.windup();
    await sleep(650);
    if (stage) stage.strike();
    await sleep(300);
    if (S.shield > 0) {
      S.shield--;
      rt.textContent = '🛡 Blocked!';
    } else {
      S.lives--;
      rt.textContent = '💥 Aduh! -1 ❤️';
      document.getElementById('stage').classList.remove('shake');
      void document.getElementById('stage').offsetWidth;
      document.getElementById('stage').classList.add('shake');
    }
    renderStatus();
    rt.style.opacity = 1;
    await sleep(900);
    rt.style.opacity = 0;
    if (S.lives <= 0) {
      S.busy = true;
      const done = 100 - S.hp;
      $('loseprog').textContent = done > 0
        ? `You pushed Bos Tebang back ${done}% of the way. So close!`
        : 'Bos Tebang is still standing. Try an animal next time!';
      $('lose').classList.remove('hidden');
      return true;
    }
    return false;
  }

  // Tell the player ahead of time when the next summon will be answered by a counterattack,
  // so there is still a chance to draw the plant for a shield first.
  function updateThreat() {
    const el = $('threat');
    const strike = S.round >= SAFE_ROUNDS && S.hp > 0;
    const warnSoon = S.round === SAFE_ROUNDS - 1 && S.hp > 0;
    el.classList.toggle('hidden', !(strike || warnSoon));
    el.classList.toggle('soft', !strike);
    $('threattxt').textContent = strike
      ? (S.shield > 0 ? 'Strike next! Shield ready ✔' : 'Strike next!')
      : 'He is getting ready...';
  }

  function nextRoundPrompt() {
    updateThreat();
    const forced = S.round < SCRIPTED.length ? animalById(SCRIPTED[S.round]) : null;
    if (forced) {
      say('Sekarang, panggil ' + forced.name + '!', 'Now, call the ' + forced.en + '!');
    } else if (S.round === SAFE_ROUNDS) {
      // explain the counterattack once, when it first becomes possible
      say('Awas! Bos Tebang akan serang lepas ni. Rafflesia boleh lindung kamu.',
          'Watch out! Bos Tebang now strikes back after each summon. The Rafflesia can shield you.');
    } else if (S.round > SAFE_ROUNDS && S.shield === 0 && S.lives === 1) {
      // only nag again when it matters: no shield and one heart left
      say('Hati-hati! Tinggal satu nyawa. Lukis Rafflesia untuk lindung!',
          'Careful! One heart left. Draw the Rafflesia for a shield!');
    } else {
      say('Pilih binatang, kamu yang tentukan.', 'Your choice, pick any animal.');
    }
  }

  async function victory() {
    if (stage) stage.flee();
    say('Mereka lari! Hutan selamat.', 'They are running away! The forest is safe.');
    await sleep(1400);
    const cards = $('cards');
    cards.innerHTML = '';
    ANIMALS.filter((a) => S.used.has(a.id)).forEach((a) => {
      const c = document.createElement('div');
      c.className = 'card';
      c.innerHTML = `<div style="float:left;width:64px;height:64px;margin-right:8px">${Sprites.img(a.id, 'cardimg', a.emoji)}</div><b>${a.name}</b> (${a.en})<br>${a.fact}`;
      c.style.marginBottom = '6px';
      cards.appendChild(c);
    });
    $('win').classList.remove('hidden');
  }

  // ---- lifecycle ----
  function reset() {
    S.hp = 100; S.round = 0; S.selected = null; S.stroke = []; S.busy = false; S.used = new Set();
    S.lives = LIVES; S.shield = 0;
    renderStatus();
    clearInterval(S.timerId);
    setHp(100);
    $('timer').textContent = '0.0s';
    $('acc').textContent = '';
    if (stage) stage.reset();
    nextRoundPrompt();
    refreshSelector();
    redraw();
  }

  $('clear').onclick = () => { if (!S.busy) { S.stroke = []; redraw(); } };
  $('done').onclick = done;
  $('start').onclick = () => {
    $('title').classList.add('hidden');
    resize();
    reset();
    say('[Penjaga]... Bos Tebang udah masuk hutan kitak. Pilih binatang yang kamu mahu, lepas tu lukis!',
        'Guardian... Bos Tebang has entered our forest. Pick any animal you like below, then draw it!');
  };
  $('replay').onclick = () => { $('win').classList.add('hidden'); reset(); };
  $('retry').onclick = () => { $('lose').classList.add('hidden'); reset(); };
  window.addEventListener('resize', resize);

  // three.js stage. The module loads after this script, so wait for it; sprites must be cut out first too.
  let stage = null, spritesReady = false;
  function startStage() {
    if (stage || !spritesReady || !window.Stage3D) return;
    stage = window.Stage3D.create($('gl'), (k) => Sprites.url(k));
  }
  window.addEventListener('stage3d-ready', startStage);

  // Sprites need a moment to be cut out; the UI is usable (with emoji) before then and upgrades once ready.
  function applySprites() {
    startStage();
    buildSelector();
    refreshSelector();
    const face = Sprites.img('kak', '', '');
    $('face').innerHTML = face;
    $('loseportrait').innerHTML = face;
    const dlg = $('dialog').dataset;
    if (dlg.bm) say(dlg.bm, dlg.en); // redraw the current line now that the portrait exists
  }

  buildSelector();
  resize();
  Sprites.ready.then(() => { spritesReady = true; applySprites(); });
})();
