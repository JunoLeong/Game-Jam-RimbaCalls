(function () {
  const $ = (id) => document.getElementById(id);
  const canvas = $('draw');
  const ctx = canvas.getContext('2d');

  // ---- tuning ----
  // Level 1 is a fixed easy script: attack, attack, DEFEND (the enemy strikes back and the shield blocks it), attack = win.
  // Every attack takes the same 34% so exactly three attacks finish the enemy, however fast the player draws.
  let DAMAGE = { 3: 34, 2: 34, 1: 34 }; // % of progress by star tier (same on purpose: 3 x 34 >= 100)
  let SCRIPTED = [null, null, 'rafflesia']; // rounds where Kak Ranger forces a specific animal (null = free choice of any ATTACK animal)
  let DEFEND_ROUND = 2;               // the one round where the enemy strikes back (0-based); it is answered by the Rafflesia shield
  const SAFE_ROUNDS = 2;                // enemy does not counterattack before this round
  const TRACE_TOL = 14;                 // px (on a 400px canvas) that still counts as "on the outline"
  // Both gates are required: a weighted total alone lets a full-canvas scribble pass on coverage.
  const LIVES = 3;
  const LOCKED = new Set(['orangutan', 'buaya']);
  // Level 2 (Rejang mangrove): everything unlocked, no script. Bos Tebang strikes back after every attack unless stunned.
  function applyLevel() {
    LOCKED.clear();
    const bgUrl = 'assets/background/' + (S.level >= 3 ? 'battle_bg_level3_boss.png' : S.level === 2 ? 'battle_bg_level2_river.png' : 'battle_bg.png');
    if (stage && stage.setBackground) stage.setBackground(bgUrl);
    if (stage && stage.setCrew) stage.setCrew(S.level >= 3 ? 3 : S.level === 2 ? 2 : 1);
    $('hplabel').textContent = S.level >= 3 ? "Bos Tebang and Crew" : S.level === 2 ? "Bos Tebang's Hired Crew" : "Bos Tebang's Workers";
    $('stage').style.backgroundImage = 'url(' + bgUrl + ')';
    if (S.level >= 2) {
      SCRIPTED = []; DEFEND_ROUND = -1; DAMAGE = { 3: 34, 2: 25, 1: 20 };
    } else {
      LOCKED.add('orangutan'); LOCKED.add('buaya');
      SCRIPTED = [null, null, 'rafflesia']; DEFEND_ROUND = 2; DAMAGE = { 3: 34, 2: 34, 1: 34 };
    }
    buildSelector();
  } // Level 1: these animals are not unlocked yet
  const STUN_MIN = 25, STUN_MAX = 25;    // seconds the Rafflesia stench freezes the enemy; when it ends he strikes at once
  // Enemy counterattacks after every summon once the scripted tutorial rounds are over.
  // Animals (attack) damage the enemy; plants (defence) give shield charges that block counterattacks.

  // ---- state ----
  const S = {
    lang: 'both', // 'both' | 'bm' (Bahasa Sarawak) | 'en'
    level: 1, touched: false, flickerHide: false, flickerId: null, focusUntil: 0, focusId: null, cakes: 0, jala: 0, laksa: 0, block: 0, hp: 100, round: 0, selected: null, startTime: 0, stroke: [], drawing: false,
    busy: false, used: new Set(), log: [], timerId: null, tries: 0, lives: LIVES, shield: 0, stunUntil: 0, stunId: null, pendingStun: 0, bossHealed: false,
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

  function getLevelThreshold() {
    if (S.level >= 3) return { score: 0.85, minFit: 0.60, minCover: 0.55, pct: 85 };
    if (S.level === 2) return { score: 0.80, minFit: 0.55, minCover: 0.50, pct: 80 };
    return { score: 0.70, minFit: 0.50, minCover: 0.45, pct: 70 };
  }

  // ---- canvas sizing ----
  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const nw = Math.round(r.width * dpr);
    const nh = Math.round(r.height * dpr);
    if (nw === canvas.width && nh === canvas.height) return;
    canvas.width = nw;
    canvas.height = nh;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redraw();
  }
  const W = () => canvas.getBoundingClientRect().width;
  const H = () => canvas.getBoundingClientRect().height;

  // ---- dialog ----
  function say(bm, en) {
    $('dialog').dataset.bm = bm; $('dialog').dataset.en = en;
    let html = '';
    if (S.lang === 'bm') html = `<div class="bm">Kak Ranger: ${bm}</div>`;
    else if (S.lang === 'en') html = `<div class="en">Kak Ranger: ${en || bm}</div>`;
    else html = `<div class="bm">Kak Ranger: ${bm}</div><div class="en">${en || ''}</div>`;
    $('dialog').innerHTML = html;
  }

  // ---- selector ----
  function buildSelector() {
    const el = $('selector');
    el.innerHTML = '';
    ANIMALS.forEach((a) => {
      const b = document.createElement('div');
      b.className = 'animalbtn';
      b.id = 'btn-' + a.id;
      const locked = LOCKED.has(a.id);
      const kind = locked ? '🔒 locked' : a.type === 'plant' ? '💫 stun' : '⚔ attack';
      if (locked) b.classList.add('locked');
      // locked: same three rows as a normal card (so the button keeps its size), but only the lock and the word Locked
      b.innerHTML = locked
        ? `<span class="em">🔒</span><span>Locked</span><span class="kind">&nbsp;</span>`
        : `<span class="em">${Sprites.img('sil_' + a.id, 'sil', a.emoji)}</span><span>${a.short || a.name}</span><span class="kind">${kind}</span>`;
      b.onclick = () => selectAnimal(a.id);
      el.appendChild(b);
    });
  }

  // Which animals may be drawn this round. A scripted round allows only its animal; otherwise only the ATTACK animals,
  // so nobody can draw the Rafflesia in round 1 and skip the lesson, or waste the last round on a shield.
  const forcedId = () => (S.round < SCRIPTED.length ? SCRIPTED[S.round] : null);
  const allowed = (a) => LOCKED.has(a.id) ? false : (forcedId() ? a.id === forcedId() : (S.level >= 2 || a.type !== 'plant'));

  function refreshSelector() {
    renderItems();
    const forced = forcedId();
    ANIMALS.forEach((a) => {
      const b = $('btn-' + a.id);
      b.classList.toggle('active', S.selected === a.id);
      b.classList.toggle('hint', !S.busy && !S.selected && !!forced && a.id === forced);
      b.classList.toggle('disabled', S.busy || !allowed(a));
    });
  }

  // ---- level 2: the dotted guide flickers once you start drawing, unless Kak Ranger's Kek Lapis gives you focus ----
  const FOCUS_SECONDS = 60;
  const flickering = () => S.level >= 2 && S.touched && !S.focusUntil && !!S.selected;
  function syncFlicker() {
    if (flickering() && !S.flickerId) {
      S.flickerId = setInterval(() => { S.flickerHide = Math.random() < 0.55; redraw(); }, 140);
    } else if (!flickering() && S.flickerId) {
      clearInterval(S.flickerId); S.flickerId = null; S.flickerHide = false; redraw();
    }
  }
  let skillToastTimer = null;
  function showCanvasSkillToast({ img, count, titleBm, titleEn, subBm, subEn }) {
    const el = $('canvas-skill-toast');
    if (!el) return;
    if (skillToastTimer) clearTimeout(skillToastTimer);

    let titleHtml = '';
    let subHtml = '';
    if (S.lang === 'bm') {
      titleHtml = titleBm;
      subHtml = subBm || '';
    } else if (S.lang === 'en') {
      titleHtml = titleEn || titleBm;
      subHtml = subEn || '';
    } else {
      titleHtml = titleBm === titleEn ? titleBm : `${titleBm} / ${titleEn}`;
      subHtml = subBm === subEn ? subBm : `${subBm} · ${subEn}`;
    }

    el.innerHTML = `
      <div class="toast-icon-row">
        <img class="toast-img" src="${img}" alt="">
        <span class="toast-count">${count}</span>
      </div>
      <div class="toast-msg">${titleHtml}</div>
      ${subHtml ? `<div class="toast-sub">${subHtml}</div>` : ''}
    `;
    el.classList.remove('hidden');
    void el.offsetWidth;
    el.classList.add('show');

    skillToastTimer = setTimeout(() => {
      el.classList.remove('show');
      skillToastTimer = setTimeout(() => {
        el.classList.add('hidden');
        skillToastTimer = null;
      }, 260);
    }, 1800);
  }

  function renderItems() {
    const j = $('jala'), l = $('laksa');
    j.classList.toggle('hidden', S.level < 2 || (S.jala <= 0 && S.block <= 0));
    l.classList.toggle('hidden', S.level < 2 || S.laksa <= 0);
    j.disabled = S.busy || S.block > 0;
    l.disabled = S.busy || S.lives >= LIVES;
    $('jalatxt').textContent = 'Kuih Jala';
    $('laksatxt').textContent = 'Laksa';
  }
  function useJala() {
    if (S.busy || S.jala <= 0 || S.block > 0) return;
    S.jala--; S.block = 2; Sfx.play('stars3'); renderItems();
    showCanvasSkillToast({
      img: 'assets/awards/food/kuih_jala.png',
      count: 'x2',
      titleBm: 'Kuih Jala x2',
      titleEn: 'Kuih Jala x2',
      subBm: 'Perisai x2! Serangan disekat.',
      subEn: '2 Shields! Attacks blocked.',
    });
    say('Kuih jala! Serangan dia akan tersekat dua kali.', 'Kuih Jala! The next 2 enemy attacks are blocked.');
  }
  function useLaksa() {
    if (S.busy || S.laksa <= 0 || S.lives >= LIVES) return;
    S.laksa--; S.lives++; Sfx.play('stars3'); renderStatus(); renderItems();
    showCanvasSkillToast({
      img: 'assets/awards/food/sarawak_laksa.png',
      count: 'x1',
      titleBm: 'Dah makan Laksa Sarawak!',
      titleEn: 'Ate Sarawak Laksa!',
      subBm: 'Nyawa pulih 1 ❤️',
      subEn: '+1 Life recovered ❤️',
    });
    say('Dah makan Laksa Sarawak! Nyawa pulih satu.', 'Ate Sarawak Laksa! Recovered 1 life.');
  }
  function renderCake() {
    renderItems();
    const b = $('cake');
    b.classList.toggle('hidden', S.level < 2);
    b.disabled = S.busy || (!S.focusUntil && S.cakes <= 0) || !!S.focusUntil;
    $('caketxt').textContent = S.focusUntil ? 'Fokus!' : S.cakes > 0 ? 'Kek Lapis' : 'Habis';
  }
  function endFocus() {
    clearInterval(S.focusId);
    S.focusId = null;
    S.focusUntil = 0;
    const el = $('focus');
    if (el) {
      el.classList.add('hidden');
      el.innerHTML = '';
    }
    renderCake();
    syncFlicker();
  }
  function eatCake() {
    if (S.busy || S.focusUntil || S.cakes <= 0) return;
    S.cakes--; Sfx.play('stars3');
    S.focusUntil = performance.now() + FOCUS_SECONDS * 1000;
    showCanvasSkillToast({
      img: 'assets/awards/food/kek_lapis.png',
      count: 'x1',
      titleBm: 'Kek Lapis x1',
      titleEn: 'Kek Lapis x1',
      subBm: 'Fokus 60s! Garis tak berkelip.',
      subEn: 'Focus 60s! Steady guide line.',
    });
    const el = $('focus'); el.classList.remove('hidden');
    const tick = () => {
      const left = (S.focusUntil - performance.now()) / 1000;
      if (left <= 0) { endFocus(); say('Fokus habis! Garis mula berkelip balik.', 'Focus is over! The guide flickers again.'); return; }
      el.innerHTML = '<img src="assets/awards/food/kek_lapis.png" alt="">Fokus ' + Math.ceil(left) + 's';
    };
    S.focusId = setInterval(tick, 250); tick();
    renderCake(); syncFlicker();
    say('Sedap! Dah makan Kek Lapis. Fokus kau kuat, garis tak berkelip!', 'Yum! Ate Kek Lapis. Your focus is sharp, the guide stays steady for 60 seconds.');
  }

  function selectAnimal(id) {
    if (S.busy) return;
    if (!allowed(animalById(id))) return; // the script decides which animals are allowed this round, not just the button styling
    S.selected = id; S.touched = false; syncFlicker();
    Sfx.play('select');
    S.stroke = [];
    S.startTime = performance.now();
    $('acc').textContent = '';
    startTimer();
    refreshSelector();
    redraw();
    const a = animalById(id);
    const th = getLevelThreshold();
    if (S.level >= 3) {
      say(`Lukis ${a.name}! Perlu 85% ketepatan untuk serang Bos Tebang.`, `Draw ${a.en}! Need 85% accuracy to attack Bos Tebang.`);
    } else if (S.level === 2) {
      say(`Lukis ${a.name} ikut ingatan, perlu 80% ketepatan.`, `Draw ${a.en} from memory, need 80% accuracy.`);
    } else {
      say(`Ikut garisan ${a.name}, perlu 70% ketepatan.`, `Trace the ${a.en} outline, need 70% accuracy.`);
    }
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
      say('Pilih binatang dulu, baru lukis.', 'Pick an animal below first, then draw.');
      ANIMALS.filter(allowed).forEach((a) => {
        const b = $('btn-' + a.id);
        b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash');
      });
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    S.drawing = true;
    if (!S.touched) { S.touched = true; syncFlicker(); }
    Sfx.penDown();
    S.stroke.push({ ...pos(e), brk: S.stroke.length > 0 }); // brk = new pen-down stroke
    redraw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!S.drawing) return;
    Sfx.scratch();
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
    if (g && !S.flickerHide) {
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

  async function done() {
    if (S.busy) return;
    if (!S.selected) { say('Pilih binatang dulu.', 'Pick an animal first.'); return; }
    const seconds = (performance.now() - S.startTime) / 1000;
    const a = animalById(S.selected);
    const th = getLevelThreshold();
    let ok, score, reason = '';

    if (a.outline) {
      // Outline animals: judged by how well the stroke traces the silhouette.
      const t = Trace.score(S.stroke, guidePoints(), TRACE_TOL * guideSide() / 400);
      score = t.score;
      if (t.coverage < th.minCover) {
        ok = false;
        reason = 'incomplete';
      } else if (t.fit < th.minFit) {
        ok = false;
        reason = 'offtrack';
      } else {
        ok = score >= th.score;
      }
    } else {
      const result = Recognizer.recognize(S.stroke);
      score = result ? result.scores[S.selected] : 0;
      ok = !!result && result.best.name === S.selected && score >= th.score;
    }

    if (!ok) {
      S.tries++;
      const pctScore = Math.round(score * 100);
      $('acc').textContent = pctScore + '%';
      Sfx.play('fail');

      if (S.level >= 2) {
        // Starting from level 2: if not summoned, enemy attacks immediately!
        S.busy = true;
        clearInterval(S.timerId);
        if (S.stunUntil) endStun();
        $('threat').classList.add('hidden');

        if (reason === 'incomplete') {
          say('Awas, Adi\'! Lukisan belum siap, nya nampak peluang nak serang!', 'Look out, Adi\'! The drawing wasn\'t finished, enemy is striking!');
        } else if (reason === 'offtrack') {
          say('Garis lari jauh sangat! Semangat tak sampai, jaga-jaga!', 'Stroke went wild! The spirit didn\'t awaken, watch out!');
        } else if (S.level >= 3) {
          say('Ketepatan tak sampai 85%! Gagal panggil, Bos Tebang serang!', 'Accuracy below 85%! Summon failed, Bos Tebang strikes!');
        } else {
          say('Ketepatan tak sampai 80%! Gagal panggil, musuh serang!', 'Accuracy below 80%! Summon failed, enemy strikes!');
        }

        await sleep(650);
        const lost = await enemyAttack();
        if (lost) return;

        S.busy = false;
        S.stroke = [];
        S.startTime = performance.now();
        startTimer();
        redraw();
        say('Tahan, Adi\'! Ingat, perlu ' + th.pct + '% ketepatan, fokus dan serang semula!', 'Hang in there, Adi\'! Remember, need ' + th.pct + '% accuracy, refocus and strike back!');
        return;
      }

      // Level 1: retry without enemy counterattack
      if (reason === 'incomplete') {
        say('Sikit lagi tu! Sambung lukis keliling bentuk ' + a.name + '.', 'Almost there! Trace all the way around the ' + a.en + '.');
      } else if (reason === 'offtrack') {
        say('Garis lari sikit tu. Rapatkan lagi dengan garisan ya.', 'A bit off track. Keep your brush closer to the dotted line.');
      } else {
        say('Cuba lagi, Adi\'. Perlu 70% ketepatan, ikut bentuk ' + a.name + ' pelan-pelan.', 'Try again, Adi\'. Need 70% accuracy, follow the ' + a.en + ' outline smoothly.');
      }
      S.stroke = [];
      S.startTime = performance.now();
      redraw();
      return;
    }
    summon(score, seconds);
  }

  // Render the player's stroke onto a small offscreen canvas (cropped to the ink) and return a PNG data URL.
  function snapshotStroke(stroke) {
    if (!stroke.length) return '';
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    stroke.forEach((p) => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
    const m = 8, w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0), k = Math.min(1, 200 / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * k + m * 2); c.height = Math.ceil(h * k + m * 2);
    const g = c.getContext('2d');
    g.fillStyle = '#f0e6c8'; g.fillRect(0, 0, c.width, c.height);
    g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#8b1a1a'; g.lineWidth = 5 * Math.max(k, .6);
    g.beginPath();
    stroke.forEach((p, i) => {
      const x = (p.x - x0) * k + m, y = (p.y - y0) * k + m;
      if (i === 0 || p.brk) g.moveTo(x, y); else g.lineTo(x, y);
    });
    g.stroke();
    return c.toDataURL('image/png');
  }

  function showSettlement() {
    const box = $('summary');
    box.innerHTML = '';
    const totalDrawn = S.log.length;
    S.log.forEach((e, i) => {
      const a = animalById(e.id);
      const row = document.createElement('div');
      row.className = 'srow';
      if (i >= 2) row.classList.add('srow-extra', 'collapsed');
      row.innerHTML = `<img class="drawn" src="${e.img}" alt="">
        <div><b>${a.name}</b> (${a.en})<br><span class="stars t${tier(e.seconds)}">${'✨'.repeat(tier(e.seconds))}</span> <span class="secs">${e.seconds.toFixed(1)}s</span><br>${e.type === 'plant' ? 'Stun' : 'Attack'}</div>`;
      box.appendChild(row);
    });
    if (totalDrawn > 2) {
      const moreCount = totalDrawn - 2;
      const toggleBtn = document.createElement('button');
      toggleBtn.className = 'btn-toggle-masterpiece';
      toggleBtn.innerHTML = `<span>View all my masterpiece (+${moreCount})</span><svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5z"/></svg>`;
      toggleBtn.onclick = () => {
        Sfx.play('click');
        const isOpening = toggleBtn.classList.toggle('open');
        box.querySelectorAll('.srow-extra').forEach((r) => {
          r.classList.toggle('collapsed', !isOpening);
        });
        toggleBtn.querySelector('span').textContent = isOpening
          ? 'Show less'
          : `View all my masterpiece (+${moreCount})`;
      };
      box.appendChild(toggleBtn);
    }
    if (S.level === 1) box.insertAdjacentHTML('beforeend', '<div class="srow"><div><b>🔓 Unlocked:</b> Orang Utan and Buaya</div></div>');
    const rw = S.level >= 2
      ? { img: 'kuih_jala', name: 'Kuih Jala', sub: 'Menyekat 2 serangan musuh. Tak payah lukis Rafflesia!' }
      : { img: 'kek_lapis', name: 'Kek Lapis', sub: 'Makan dulu, baru ada power!' };
    $('rimg').src = 'assets/awards/food/' + rw.img + '.png'; $('rimg').alt = rw.name;
    $('rname').textContent = rw.name; $('rsub').textContent = rw.sub;
    $('reward2').classList.toggle('hidden', S.level < 2);
    if (S.level === 1) { S.cakes = 1; }
    else if (S.level >= 2) { S.jala = Math.max(1, S.jala + 1); S.laksa = Math.max(1, S.laksa + 1); renderItems(); } // rewards go into the pack for the next level
    $('backbtn').classList.add('hidden');
    $('win').classList.add('hidden');
    $('settle').classList.remove('hidden');
    Sfx.play('stars3');
  }

  // ---- summon ----
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function summon(score, seconds) {
    S.busy = true;
    clearInterval(S.timerId);
    const wasStunned = !!S.stunUntil;
    if (S.stunUntil) endStun(); // drawn in time: the enemy never gets his strike
    $('threat').classList.add('hidden');
    refreshSelector();
    const a = animalById(S.selected);
    const stars = tier(seconds);
    const q = quality(score);
    $('acc').textContent = Math.round(score * 100) + '%';
    S.used.add(a.id);
    S.log.push({ id: a.id, seconds, type: a.type, img: snapshotStroke(S.stroke) });

    // 1. glowing trace back along the drawn path
    $('memanggil').style.opacity = 1;
    say(a.call, 'Summoning the ' + a.en + '...');
    Sfx.play('trace');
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
    Sfx.play('cry_' + a.id);
    await sleep(500);

    // 3. effect: animals hurt the enemy, plants raise a shield
    const rt = $('ratetxt');
    const praise = ['', '✨ Cuba lebih laju!', '✨✨ Bagus!', '✨✨✨ Hebat!'][stars];
    if (a.type === 'plant') {
      const secs = STUN_MIN + Math.random() * (STUN_MAX - STUN_MIN);
      rt.textContent = `💫 Busuk! Stunned ${secs.toFixed(0)}s`;
      if (stage) stage.shake();
      Sfx.play('stink');
      S.pendingStun = secs;
    } else {
      const rawDmg = DAMAGE[stars];
      // In Level 3: when boss is below 40% HP, defense increases (harder to drain HP)
      const isBossEnragedPhase = S.level >= 3 && S.hp <= 40;
      const dmg = isBossEnragedPhase ? Math.max(14, Math.round(rawDmg * 0.7)) : rawDmg;
      S.hp = Math.max(0, S.hp - dmg);
      setHp(S.hp);
      if (stage) { stage.shake(); stage.burst(); }
      Sfx.play('hit');
      rt.textContent = praise + `  -${dmg}%` + (isBossEnragedPhase ? ' (Kebal)' : '');
    }
    Sfx.play('stars' + stars);
    rt.style.opacity = 1;
    await sleep(900);
    rt.style.opacity = 0;
    if (stage) stage.fadeAnimal();

    // Level 3 Boss last stand / surprise heal: when near death (<= 20% HP or dying), boss recovers +20% HP!
    if (S.level >= 3 && !S.bossHealed && S.hp <= 20) {
      S.bossHealed = true;
      await sleep(350);
      S.hp = Math.min(100, S.hp + 20);
      setHp(S.hp);
      if (stage) stage.shake();
      Sfx.play('windup');
      rt.textContent = '⚡ Bos Tebang: +20% HP!';
      rt.style.opacity = 1;
      say('Awas! Bos Tebang mengamuk dan pulihkan +20% darah!', 'Watch out! Bos Tebang is enraged and healed +20% HP!');
      showCanvasSkillToast({
        img: 'assets/ui/sliced/bubble_exclaim.png',
        count: '+20%',
        titleBm: 'Bos Tebang Mengamuk!',
        titleEn: 'Bos Tebang Enraged!',
        subBm: 'Bos pulihkan +20% HP!',
        subEn: 'Boss healed +20% HP!',
      });
      await sleep(1500);
      rt.style.opacity = 0;
    }

    // 4. next round or victory
    S.round++;
    S.selected = null; S.touched = false; syncFlicker();
    S.stroke = [];
    $('timer').textContent = '0.0s';
    ctx.clearRect(0, 0, W(), H());

    if (S.hp <= 0) {
      await victory();
      return;
    }
    if (S.level >= 2 && a.type !== 'plant' && !wasStunned) {
      if (await enemyAttack()) return; // level 2: he strikes back unless the stench held him
    }
    S.busy = false;
    nextRoundPrompt();
    if (S.pendingStun) { startStun(S.pendingStun); S.pendingStun = 0; }
    refreshSelector();
    redraw();
  }

  // ---- stun: the enemy is frozen by the stench. Draw an attack before it wears off, or he strikes immediately. ----
  function endStun() { clearInterval(S.stunId); S.stunId = null; S.stunUntil = 0; Sfx.tension(false); }
  function startStun(secs) {
    endStun();
    S.stunUntil = performance.now() + secs * 1000;
    S.lastTick = 0;
    Sfx.tension(true);
    Sfx.play('stundizzy');
    const el = $('threat');
    const tick = () => {
      const left = (S.stunUntil - performance.now()) / 1000;
      if (left <= 0) { wake(); return; }
      const sec = Math.ceil(left);
      if (left <= 5 && sec !== S.lastTick) { S.lastTick = sec; Sfx.play(sec <= 2 ? 'tickfast' : 'tick'); }
      el.classList.remove('hidden'); el.classList.add('soft');
      $('threattxt').textContent = `💫 Stunned! Draw now: ${left.toFixed(1)}s`;
    };
    S.stunId = setInterval(tick, 100);
    tick();
    say('Dia pengsan kena bau! Lukis binatang cepat-cepat!', 'He is stunned by the stench! Draw an animal quickly, before he wakes!');
  }
  async function wake() {
    endStun();
    if (S.busy) return;
    S.busy = true; S.drawing = false;
    Sfx.play('wake');
    $('threat').classList.add('hidden');
    clearInterval(S.timerId);
    S.selected = null; S.stroke = []; S.touched = false; syncFlicker();
    ctx.clearRect(0, 0, W(), H());
    refreshSelector();
    const lost = await enemyAttack();
    if (lost) return;
    S.busy = false;
    $('timer').textContent = '0.0s';
    say('Dia dah sedar! Lukis binatang untuk serang.', 'He woke up! Pick an animal and attack.');
    refreshSelector();
    redraw();
  }

  // Returns true if the player ran out of lives.
  async function enemyAttack() {
    const rt = $('ratetxt');
    say('Bos Tebang serang balik!', 'Bos Tebang strikes back!');
    // wind-up so the hit never comes out of nowhere
    if (stage) stage.windup();
    Sfx.play('windup');
    await sleep(650);
    if (stage) stage.strike();
    Sfx.play('strike');
    await sleep(300);
    if (S.block > 0) {
      S.block--;
      rt.innerHTML = '<img src="assets/awards/food/kuih_jala.png" style="height:24px;vertical-align:middle;margin-right:6px">Disekat! (' + S.block + ' lagi)';
      Sfx.play('block');
      renderItems();
    } else if (S.shield > 0) {
      S.shield--;
      rt.textContent = '🛡 Blocked!';
      Sfx.play('block');
    } else {
      S.lives--;
      rt.textContent = '💥 Aduh! -1 ❤️';
      Sfx.play('hurt');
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
      $('backbtn').classList.add('hidden');
      if (S.level >= 3) {
        await playBadEnding();
        return true;
      }
      const done = 100 - S.hp;
      $('loseprog').textContent = done > 0
        ? `You pushed Bos Tebang back ${done}% of the way. So close!`
        : 'Bos Tebang is still standing. Try an animal next time!';
      $('lose').classList.remove('hidden');
      Sfx.duck(true);
      Sfx.play('lose');
      return true;
    }
    return false;
  }

  // Tell the player ahead of time when the next summon will be answered by a counterattack,
  // so there is still a chance to draw the plant for a shield first.
  function updateThreat() {
    const el = $('threat');
    if (S.level >= 2) {
      if (S.stunUntil) return;
      el.classList.remove('hidden', 'soft');
      $('threattxt').textContent = 'Rafflesia stuns him. Else he strikes back!';
      return;
    }
    const strike = S.round === DEFEND_ROUND && S.hp > 0;        // this round ends with the enemy striking back
    const warnSoon = S.round === DEFEND_ROUND - 1 && S.hp > 0;  // the round before: he is getting ready
    if (S.stunUntil) return; // the stun countdown owns this banner
    el.classList.toggle('hidden', !(strike || warnSoon));
    el.classList.toggle('soft', !strike);
    $('threattxt').textContent = strike ? 'Stun him with the Rafflesia!' : 'He is getting ready...';
  }

  function nextRoundPrompt() {
    updateThreat();
    const forced = forcedId() ? animalById(forcedId()) : null;
    if (S.level >= 2) {
      if (!S.stunUntil && !S.pendingStun) {
        if (S.round === 0) say('Pilih binatang, lukis dari ingatan kau!', 'Pick an animal and draw it from memory! Use the Rafflesia to stun him before he strikes back.');
        else say("Teruskan! Serang lagi, Adi'.", "Keep going! Attack again, Adi'.");
      }
    } else if (S.round === DEFEND_ROUND && forced) {
      // the lesson: the enemy is about to strike back, so this round is DEFENCE
      say('Awas! Lukis ' + forced.name + ' untuk pengsankan Bos Tebang!',
          'Watch out! Draw the ' + forced.en + ' to stun Bos Tebang with its stench, then attack before he wakes!');
    } else if (S.stunUntil || S.pendingStun) {
      // the stun countdown handles the message
    } else if (S.round > DEFEND_ROUND) {
      say('Sekarang! Satu serangan lagi, tewaskan Bos Tebang!', 'Now! One more attack and Bos Tebang is done!');
    } else if (S.round === 0) {
      say('Pilih binatang untuk menyerang, lepas tu lukis!', 'Pick an animal to attack, then draw it!');
    } else {
      say('Bagus! Serang lagi, pilih binatang.', 'Nice! Attack again, pick an animal.');
    }
  }

  async function victory() {
    if (stage) stage.flee();
    say('Mereka lari! Hutan selamat.', 'They are running away! The forest is safe.');
    await sleep(2600); // let them finish running off screen (stage3d FLEE_SECONDS = 2.2s + the second runner's small head start delay)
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
    $('backbtn').classList.add('hidden');
    Sfx.duck(true);
    Sfx.play('win');
  }

  // ---- lifecycle ----
  function reset() {
    applyLevel();
    S.hp = 100; S.round = 0; S.selected = null; S.stroke = []; S.busy = false; S.used = new Set(); S.log = [];
    endFocus(); S.block = 0; S.touched = false;
    S.cakes = S.level >= 2 ? 1 : 0;
    S.jala = S.level >= 3 ? 1 : 0;
    S.laksa = S.level >= 3 ? 1 : 0;
    S.lives = LIVES; S.shield = 0; S.pendingStun = 0; S.bossHealed = false; endStun();
    if (skillToastTimer) { clearTimeout(skillToastTimer); skillToastTimer = null; }
    const st = $('canvas-skill-toast');
    if (st) { st.classList.remove('show'); st.classList.add('hidden'); }
    renderStatus(); renderCake();
    clearInterval(S.timerId);
    setHp(100);
    $('timer').textContent = '0.0s';
    $('acc').textContent = '';
    if (stage) stage.reset();
    nextRoundPrompt();
    refreshSelector();
    redraw();
  }

  $('cake').onclick = eatCake;
  $('jala').onclick = useJala;
  $('laksa').onclick = useLaksa;
  $('clear').onclick = () => { if (!S.busy) { Sfx.play('clear'); S.stroke = []; redraw(); } };
  $('clear').onpointerdown = (e) => e.stopPropagation();
  $('done').onclick = () => { if (!S.busy) Sfx.play('hah'); done(); };
  $('howbtn').onclick = () => { Sfx.init(); Sfx.play('click'); $('menumain').classList.add('hidden'); $('menuhow').classList.remove('hidden'); };
  $('howback').onclick = () => { Sfx.play('click'); $('menuhow').classList.add('hidden'); $('menumain').classList.remove('hidden'); };
  $('skillsbtn').onclick = () => { Sfx.init(); Sfx.play('click'); $('menumain').classList.add('hidden'); $('menuskills').classList.remove('hidden'); };
  $('skillsback').onclick = () => { Sfx.play('click'); $('menuskills').classList.add('hidden'); $('menumain').classList.remove('hidden'); };
  // ---- opening dialogue (after Start) ----
  let INTRO1, INTRO = INTRO1 = [
  {
    bm: '"Adi\'... kau boleh dengar sik? Rimba kita dalam bahaya."',
    en: '"Adi\'... can you hear it? Our forest is in danger."'
  },
  {
    bm: '"Bos Tebang dengan geng-geng nya dah masuk. Chainsaw. Excavator. Sidak sik akan berhenti."',
    en: '"Bos Tebang and his crew are moving in. Chainsaws. Excavators. They won\'t stop."'
  },
  {
    bm: '"Tapi hutan tok ada kuasa nya empun. Lukis haiwan-haiwan ya, lukis bena-bena, sidak akan hidup."',
    en: '"But the forest has its own magic. Draw the animals, really draw them, and they will come to life."'
  },
  {
    bm: '"Kenyalang akan nyerang dari langit. Harimau Dahan akan ngelumpat dari bayang. Rafflesia pun ada cara nya."',
    en: '"Kenyalang will strike from the sky. Harimau Dahan will leap from the shadows. Even Rafflesia has its ways."'
  },
  {
    bm: '"Amik pen tok. Nenek aku tinggalkan untuk rimba tok. Sekarang giliran kita jaga."',
    en: '"Take this pen. My grandma left it for this forest. Now it\'s our turn to protect it."'
  },
];

const INTRO2 = [
  {
    bm: '"Kejap-kejap, ada call..."',
    en: '(Phone rings)'
  },
  {
    bm: '"Ha? Bos Tebang dah gerak ke Sibu?! Kawasan Rejang?"',
    en: '"What? Bos Tebang has moved to Sibu?! The Rejang area?"'
  },
  {
    bm: '"Adi\', dengar, nya dah lari ke sungai. Bakau kawasan sinun tebal, susah mok nangga."',
    en: '"Adi\', listen, he\'s fled to the river. The mangroves there are thick, hard to see through."'
  },
  {
    bm: '"Lagi bahaya. Lagi kau mesti ingat, semangat ya dah sik nunjok jalan. Lukis dari ingatan kau."',
    en: '"More dangerous now. And remember, the spirits won\'t guide you anymore. Draw from memory."'
  },
  {
    bm: '"Jangan panik. Kau boleh polah tok."',
    en: '"Don\'t panic. You can do this."',
    note: '(hangs up, looks at you)'
  },
  {
    bm: '"Bah, jom. Rimba masih manggil."',
    en: '"Come on. Rimba still calls."'
  },
];

const INTRO3 = [
  {
    bm: '"Bos Tebang... nya masuk dalam hutan. Dalam gilak."',
    en: '"Bos Tebang... he\'s gone into the forest. Deep. Really deep."'
  },
  {
    bm: '"Kawasan ya, orang kampung pun sik berani masuk."',
    en: '"That area, even the villagers won\'t go in."'
  },
  {
    bm: '"Tapi nya masuk juak. Sebab nya tauk kita sik akan ngikut."',
    en: '"But he went in anyway. Because he knew we wouldn\'t follow."'
  },
  {
    bm: '"Kita mesti buktikan nya salah."',
    en: '"We have to prove him wrong."'
  },
  {
    bm: '"Tok pertarungan terakhir kita."',
    en: '"This is our last fight."'
  },
  {
    bm: '"Adi\' masuk dolok. Aku dah call orang, sidak tengah otw."',
    en: '"You go in first. I\'ve called for backup, they\'re on their way."'
  },
  {
    bm: '"Apa-apa roger akak k?"',
    en: '"Anything comes up, roger me, k?"'
  },
];

  let introIdx = 0;
  // Size the text area to the longest page once, so the box doesn't jump between pages but has no dead space.
  function introHtml(l) {
    let out = '';
    if (S.lang === 'bm') {
      if (l.bm) out += `<div class="bm">${l.bm}</div>`;
      else if (l.en) out += `<div class="bm">${l.en}</div>`;
    } else if (S.lang === 'en') {
      if (l.en) out += `<div class="en">${l.en}</div>`;
      else if (l.bm) out += `<div class="en">${l.bm}</div>`;
    } else {
      if (l.bm) out += `<div class="bm">${l.bm}</div>`;
      if (l.en) out += `<div class="en">${l.en}</div>`;
    }
    if (l.note) out += `<div class="en" style="opacity:.6;font-size:15px;margin-top:4px">${l.note}</div>`;
    if (l.big) out += `<div class="big">${l.big}</div>`;
    return out;
  }
  function fitIntroHeight() {
    const el = $('introline');
    el.style.minHeight = '0';
    let max = 0;
    INTRO.forEach((l) => {
      el.innerHTML = introHtml(l);
      max = Math.max(max, el.offsetHeight);
    });
    el.style.minHeight = max + 'px';
  }
  function showIntroLine() {
    const l = INTRO[introIdx], el = $('introline');
    el.innerHTML = introHtml(l);
    el.classList.remove('fade'); void el.offsetWidth; el.classList.add('fade');
    $('introdots').textContent = INTRO.map((_, i) => (i === introIdx ? '●' : '○')).join('');
    $('intronext').textContent = introIdx === INTRO.length - 1 ? 'Begin' : 'Next';
  }
  function startGame() {
    $('intro').classList.add('hidden');
    $('backbtn').classList.remove('hidden');
    resize();
    reset();
    if (S.level >= 3) say("Pertarungan terakhir! Perlu 85% ketepatan panggil haiwan!", "Final battle! Need 85% accuracy to summon animals!");
    else if (S.level === 2) say("Rejang! Lukis dari ingatan, capai 80% ketepatan!", "Rejang mangrove! Draw from memory, reach 80% accuracy!");
    else say('Bos Tebang dah masuk hutan! Pilih haiwan (70% ketepatan) & lukis!',
        'Bos Tebang is here! Pick an animal (70% accuracy) & draw!');
  }
  // Ending after the last level: Bos Tebang and his crew are arrested.
  const ENDING = [
    { bm: '"Tengok tu, Adi\'. Polis dah sampai."', en: '"Look, Adi\'. The police have arrived."', note: '(Blue lights flicker through the trees)' },
    { bm: '"Bos Tebang... semua kena tangkap. Pekerja dia, jentera dia, semua."', en: '"Bos Tebang... they\'re all arrested. His workers, his machines, everything."', note: '(Bos Tebang and his whole crew are taken away in handcuffs)' },
    { bm: '"Dia ingat hutan ni sunyi. Rupanya hutan ada kawan."', en: '"He thought this forest was empty. Turns out the forest has friends."' },
    { bm: '"Kenyalang boleh terbang balik. Harimau Dahan, Orang Utan, Buaya, semua selamat."', en: '"The Kenyalang can fly back. Clouded Leopard, Orangutan, Crocodile... all are safe."' },
    { bm: '"Terima kasih, Adi\'. Kau memang penjaga Rimba."', en: '"Thank you, Adi\'. You truly are the guardian of the Rimba."' },
  ];

  // Level 3 Bad Ending sequence — strictly driven by user clicks, NO auto-advancement
  const BAD_ENDING_PAGES = [
    // 0: Rimba dah senyap
    {
      who: "Rimba",
      bm: '"Rimba dah senyap."',
      en: '"The forest has gone silent."',
      note: "(Hanya deruman lori kedengaran... semakin jauh)",
      sound: () => Sfx.lorryFade(4.8)
    },
    // 1: Phone call rings, Kak Ranger silent
    {
      who: "Kak Ranger",
      call: true,
      bm: '"..."',
      en: '"..."',
      note: "(Kak Ranger diam seketika / Kak Ranger is silent for a moment)",
      sound: () => Sfx.play('phoneRing')
    },
    // 2:
    {
      who: "Kak Ranger",
      call: true,
      bm: '"Adi\'... akak sik tauk nak cakap apa."',
      en: '"Adi\'... I don\'t know what to say."'
    },
    // 3:
    {
      who: "Kak Ranger",
      call: true,
      bm: '"Sidak dah masuk. Pokok-pokok ya... dah sik ada."',
      en: '"They got in. The trees... they\'re gone."'
    },
    // 4:
    {
      who: "Kak Ranger",
      call: true,
      bm: '"Tapi rimba tok pernah benar-benar hilang."',
      en: '"But a forest never truly disappears."'
    },
    // 5:
    {
      who: "Kak Ranger",
      call: true,
      bm: '"Selagi ada orang yang ingat — nya masih hidup."',
      en: '"As long as someone remembers — it still lives."'
    },
    // 6:
    {
      who: "Kak Ranger",
      call: true,
      bm: '"Kita cuba agik, Adi\'."',
      en: '"We try again, Adi\'."'
    },
    // 7: Distant Kenyalang cry
    {
      who: "Kenyalang",
      bm: '(Jauh di sana, kedengaran sahutan Kenyalang. Jauh... tapi masih ada.)',
      en: '(In the distance, a faint cry of the Kenyalang. Far away. But still there.)',
      isEnd: true,
      sound: () => Sfx.play('distantKenyalang')
    }
  ];

  let badEndIdx = 0;

  function getRetryLabel() {
    if (S.lang === 'bm') return 'Cuba agik';
    if (S.lang === 'en') return 'Try again';
    return 'Cuba agik — Try again';
  }

  function showBadEndLine() {
    const p = BAD_ENDING_PAGES[badEndIdx];
    if (!p) return;

    if (p.sound) p.sound();

    // Update who header
    const whoEl = $('badend-who');
    if (p.call) {
      whoEl.innerHTML = '<b class="nm">Kak Ranger</b><span class="call-badge"><span class="ring-pulse"></span>Panggilan telefon • Phone call</span>';
    } else if (p.who === 'Rimba') {
      whoEl.innerHTML = '<b class="nm" style="color:#6b4423">Rimba</b>';
    } else if (p.who === 'Kenyalang') {
      whoEl.innerHTML = '<b class="nm" style="color:#8b1a1a">Kenyalang</b>';
    } else {
      whoEl.innerHTML = '<b class="nm">Kak Ranger</b>';
    }

    // Update dialogue line
    const el = $('badend-line');
    el.innerHTML = introHtml(p);
    el.classList.remove('fade'); void el.offsetWidth; el.classList.add('fade');

    // Update dots (no space between characters so it never wraps on mobile)
    const dotsEl = $('badend-dots');
    dotsEl.textContent = BAD_ENDING_PAGES.map((_, i) => (i === badEndIdx ? '●' : '○')).join('');

    // Update button
    const nextBtn = $('badend-next');
    const skipBtn = $('badend-skip');
    if (p.isEnd) {
      nextBtn.textContent = getRetryLabel();
      nextBtn.classList.add('btn-badretry');
      skipBtn.classList.add('hidden');
    } else {
      nextBtn.textContent = 'Next';
      nextBtn.classList.remove('btn-badretry');
      skipBtn.classList.remove('hidden');
    }
  }

  function badEndNext() {
    Sfx.play('click');
    const p = BAD_ENDING_PAGES[badEndIdx];
    if (p && p.isEnd) {
      // User pressed [ Cuba agik — Try again ]
      $('badend').classList.add('hidden');
      $('badend').classList.remove('darken-slow');
      $('backbtn').classList.remove('hidden');
      Sfx.startAmbience();
      reset();
      return;
    }
    if (badEndIdx < BAD_ENDING_PAGES.length - 1) {
      badEndIdx++;
      showBadEndLine();
    }
  }

  function badEndSkip() {
    Sfx.play('click');
    badEndIdx = BAD_ENDING_PAGES.length - 1;
    showBadEndLine();
  }

  function fitBadEndHeight() {
    const el = $('badend-line');
    if (!el) return;
    el.style.minHeight = '52px';
  }

  function playBadEnding() {
    S.busy = true;
    $('backbtn').classList.add('hidden');

    // Fade forest sounds & battle music to silence
    Sfx.stopForest(2.4);

    const overlay = $('badend');
    overlay.classList.remove('hidden');
    overlay.classList.add('darken-slow');

    fitBadEndHeight();

    badEndIdx = 0;
    showBadEndLine();

    // Attach click handlers — strictly manual advance on user click!
    $('badend-next').onclick = badEndNext;
    $('badend-line').onclick = badEndNext;
    $('badend-skip').onclick = badEndSkip;
  }
  window.playBadEnding = playBadEnding;

  function introDone() {
    if (INTRO === ENDING) { $('intro').classList.add('hidden'); $('end').classList.remove('hidden'); Sfx.play('win'); return; }
    startGame();
  }
  function introNext() {
    Sfx.play('click');
    if (introIdx >= INTRO.length - 1) { introDone(); return; }
    introIdx++; showIntroLine();
  }
  $('intronext').onclick = introNext;
  $('introline').onclick = introNext;
  $('introskip').onclick = () => { Sfx.play('click'); introDone(); };

  // Options menu: language switcher + jump straight to a level (its intro dialogue plays first).
  const LANG_LABELS = {
    both: 'Language: Both (Dwi)',
    bm: 'Language: Bahasa Sarawak',
    en: 'Language: English',
  };
  const LANG_ORDER = ['both', 'bm', 'en'];

  function updateLangBtn() {
    $('langtoggle').textContent = LANG_LABELS[S.lang] || LANG_LABELS.both;
  }

  $('langtoggle').onclick = () => {
    Sfx.play('click');
    const idx = LANG_ORDER.indexOf(S.lang);
    S.lang = LANG_ORDER[(idx + 1) % LANG_ORDER.length];
    updateLangBtn();
  };
  updateLangBtn();

  const INTROS = () => ({ 1: INTRO1, 2: INTRO2, 3: INTRO3 });
  function playLevel(n) {
    Sfx.init(); Sfx.play('click'); Sfx.startAmbience();
    S.level = n; INTRO = INTROS()[n];
    S.cakes = n >= 2 ? 1 : 0; // only Kek Lapis for Level 2; Level 3 also unlocks Jala & Laksa
    S.jala = n >= 3 ? 1 : 0;
    S.laksa = n >= 3 ? 1 : 0;
    $('menuopts').classList.add('hidden'); $('menumain').classList.remove('hidden');
    $('title').classList.add('hidden');
    $('intro').classList.remove('hidden');
    fitIntroHeight();
    introIdx = 0; showIntroLine();
  }
  document.querySelectorAll('#menuopts [data-level]').forEach((b) => { b.onclick = () => playLevel(+b.dataset.level); });
  $('optbtn').onclick = () => { Sfx.init(); Sfx.play('click'); updateLangBtn(); $('menumain').classList.add('hidden'); $('menuopts').classList.remove('hidden'); };
  $('optback').onclick = () => { Sfx.play('click'); $('menuopts').classList.add('hidden'); $('menumain').classList.remove('hidden'); };

  $('start').onclick = () => {
    S.level = 1; INTRO = INTRO1;
    S.cakes = 0; S.jala = 0; S.laksa = 0;
    Sfx.init(); Sfx.play('click'); Sfx.startAmbience(); // audio can only start from a user gesture
    $('title').classList.add('hidden');
    $('intro').classList.remove('hidden');
    fitIntroHeight();
    introIdx = 0; showIntroLine();
  };
  $('tosettle').onclick = () => {
    Sfx.play('click');
    if (S.level >= 3) { // last level: play the ending instead of the next-level reward screen
      $('win').classList.add('hidden');
      INTRO = ENDING;
      $('intro').classList.remove('hidden');
      fitIntroHeight();
      introIdx = 0; showIntroLine();
      return;
    }
    showSettlement();
  };
  $('endagain').onclick = () => { Sfx.duck(false); Sfx.play('click'); $('end').classList.add('hidden'); S.level = 1; INTRO = INTRO1; $('title').classList.remove('hidden'); };
  // No level 2 yet: Next level restarts from the first level for now.
  $('nextlevel').onclick = () => {
    Sfx.duck(false); Sfx.play('click'); $('settle').classList.add('hidden');
    S.level = Math.min(3, S.level + 1); // level 3 is the last one for now: Next level replays it
    INTRO = S.level >= 3 ? INTRO3 : INTRO2;
    $('intro').classList.remove('hidden');
    fitIntroHeight();
    introIdx = 0; showIntroLine();
  };
  $('retry').onclick = () => { Sfx.init(); Sfx.duck(false); Sfx.play('click'); $('lose').classList.add('hidden'); $('backbtn').classList.remove('hidden'); reset(); };

  function exitToMenu() {
    badEndingActive = false;
    const be = $('badend');
    if (be) { be.classList.add('hidden'); be.classList.remove('darken-slow'); }
    Sfx.play('click');
    clearInterval(S.timerId);
    endFocus();
    endStun();
    S.busy = false;
    S.drawing = false;
    S.selected = null;
    S.stroke = [];
    if (stage) stage.reset();
    $('backbtn').classList.add('hidden');
    $('threat').classList.add('hidden');
    if (skillToastTimer) { clearTimeout(skillToastTimer); skillToastTimer = null; }
    const st = $('canvas-skill-toast');
    if (st) { st.classList.remove('show'); st.classList.add('hidden'); }
    $('title').classList.remove('hidden');
    $('menumain').classList.remove('hidden');
    $('menuopts').classList.add('hidden');
    $('menuhow').classList.add('hidden');
    $('menuskills').classList.add('hidden');
  }
  $('backbtn').onclick = exitToMenu;

  window.addEventListener('resize', resize);
  // The pad also changes size when other blocks change height (the dialogue grows or shrinks a line when an
  // animal is picked, which pushes the pad). Re-sync the canvas backing size whenever its own box changes,
  // otherwise the dotted guide is drawn for the old size and then jumps.
  if (window.ResizeObserver) new ResizeObserver(() => {
    const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (Math.round(r.width * dpr) !== canvas.width || Math.round(r.height * dpr) !== canvas.height) resize();
  }).observe(canvas);

  // three.js stage. The module loads after this script, so wait for it; sprites must be cut out first too.
  let stage = null, spritesReady = false;
  function startStage() {
    if (stage || !spritesReady || !window.Stage3D) return;
    stage = window.Stage3D.create($('gl'), (k) => Sprites.url(k));
    if (stage && stage.setCrew) stage.setCrew(S.level >= 3 ? 3 : S.level === 2 ? 2 : 1);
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
