// All game audio is synthesised with the Web Audio API: no audio files, so nothing to download or license.
// Sfx.init() must run from a user gesture (the Start button) because browsers block audio until then.
// Style: bouncy, cartoony, Borneo flavour (sape-like plucks, kendang-like drums, gong), with reverb on everything.
(function (root) {
  let ac = null, master = null, cryBus = null, sfxBus = null, ambBus = null, musicBus = null, noiseBuf = null;
  let muted = false, ambOn = false, ambTimer = null;
  try { muted = localStorage.getItem('muted') === '1'; } catch (e) {}

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.85; master.connect(ac.destination);
    // a little compressor so layered sounds do not clip
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    comp.connect(master);
    sfxBus = ac.createGain(); sfxBus.gain.value = 0.95; sfxBus.connect(comp);
    cryBus = ac.createGain(); cryBus.gain.value = 2.2; cryBus.connect(comp);
    ambBus = ac.createGain(); ambBus.gain.value = 0.5; ambBus.connect(comp);
    musicBus = ac.createGain(); musicBus.gain.value = 0.38; musicBus.connect(comp);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // reverb: decaying noise impulse, shared by everything
    const len = Math.floor(ac.sampleRate * 1.8), ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const a = ir.getChannelData(c); for (let i = 0; i < len; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    const rev = ac.createConvolver(); rev.buffer = ir;
    const send = ac.createGain(); send.gain.value = 0.2;
    sfxBus.connect(send); cryBus.connect(send); musicBus.connect(send); ambBus.connect(send);
    send.connect(rev); rev.connect(comp);
  }

  // ---- building blocks ----
  // Oscillator with a pitch glide f0 -> f1 and an attack/decay envelope. o.at = absolute start time.
  function tone(f0, f1, dur, o) {
    if (!ac) return;
    o = o || {};
    const t = o.at != null ? Math.max(ac.currentTime, o.at) : ac.currentTime + (o.delay || 0);
    const osc = ac.createOscillator(), g = ac.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    if (o.vib) { // vibrato: [rate Hz, depth Hz]
      const l = ac.createOscillator(), lg = ac.createGain();
      l.frequency.value = o.vib[0]; lg.gain.value = o.vib[1];
      l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + dur + 0.05);
    }
    const v = o.vol == null ? 0.3 : o.vol, a = o.attack || 0.008;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out = osc;
    if (o.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; osc.connect(f); out = f; }
    if (o.bp) { const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(o.bp[0], t);
      f.frequency.exponentialRampToValueAtTime(o.bp[1], t + dur); f.Q.value = o.bp[2] || 4; out.connect(f); out = f;
      const mk = ac.createGain(); mk.gain.value = 4; out.connect(mk); out = mk; } // formant sweep = "mouth"
    out.connect(g); g.connect(o.bus || sfxBus);
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  // Filtered noise burst (whoosh, thump, shaker).
  function noise(dur, o) {
    if (!ac) return;
    o = o || {};
    const t = o.at != null ? Math.max(ac.currentTime, o.at) : ac.currentTime + (o.delay || 0);
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = noiseBuf; src.loop = true;
    f.type = o.type || 'bandpass'; f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(o.f0 || 1000, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    const v = o.vol == null ? 0.3 : o.vol, a = o.attack || 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(o.bus || sfxBus);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  const arp = (notes, gap, type, vol, len, delay) => notes.forEach((f, i) => tone(f, f, len || 0.25, { type: type || 'triangle', vol: vol || 0.25, delay: (delay || 0) + i * gap }));
  // cartoon slide whistle
  const whistle = (f0, f1, dur, vol, delay) => tone(f0, f1, dur, { type: 'sine', vol: vol || 0.25, vib: [9, 25], delay: delay || 0, attack: 0.03 });
  const boing = (delay) => tone(500, 140, 0.4, { type: 'sine', vol: 0.4, vib: [28, 120], delay: delay || 0 });
  const sparkle = (delay, n) => { for (let i = 0; i < (n || 5); i++) tone(2000 + Math.random() * 2500, 0, 0.12, { type: 'sine', vol: 0.07, delay: (delay || 0) + i * 0.05 }); };

  // ---- animal calls (one per summon) ----
  const CALLS = {
    kenyalang() { // hornbill: "ha-ha-HONK!" with flapping wings
      noise(0.5, { type: 'bandpass', f0: 600, f1: 300, vol: 0.25, q: 0.8, attack: 0.15 });
      [0, 0.13, 0.26].forEach((d, i) => tone(600 + i * 70, 420, 0.1, { type: 'sawtooth', vol: 0.25, bp: [900, 1500, 3], delay: d }));
      tone(380, 780, 0.45, { type: 'sawtooth', vol: 0.34, bp: [800, 2200, 4], delay: 0.42, vib: [16, 28] });
      sparkle(0.45, 3);
    },
    harimaudahan() { // clouded leopard: big cartoon ROAR with a growl tail
      tone(90, 200, 0.28, { type: 'sawtooth', vol: 0.35, lp: 900, bp: [400, 1600, 2] });
      tone(200, 70, 0.55, { type: 'sawtooth', vol: 0.4, lp: 1100, vib: [30, 20], delay: 0.25 });
      noise(0.8, { type: 'lowpass', f0: 900, f1: 200, vol: 0.5, q: 2, attack: 0.05 });
      tone(120, 80, 0.4, { type: 'square', vol: 0.18, lp: 400, vib: [50, 12], delay: 0.7 });
      boing(0.9);
    },
    orangutan() { // "oo-oo-AH-AH" and two chest thumps
      [[330, 0], [310, 0.2], [440, 0.4], [400, 0.6]].forEach(([f, d], i) =>
        tone(f, f * 1.2, 0.17, { type: 'triangle', vol: 0.4, bp: [i < 2 ? 500 : 1100, i < 2 ? 700 : 1500, 3], delay: d, vib: [8, 14] }));
      [0.85, 1.0].forEach((d) => { tone(110, 55, 0.14, { type: 'sine', vol: 0.55, delay: d }); noise(0.08, { type: 'lowpass', f0: 600, vol: 0.35, delay: d }); });
      sparkle(0.4, 3);
    },
    buaya() { // crocodile: CHOMP CHOMP, a hiss and a gulp
      [0, 0.3].forEach((d) => { noise(0.1, { type: 'highpass', f0: 1800, vol: 0.7, delay: d }); tone(220, 60, 0.14, { type: 'square', vol: 0.35, lp: 800, delay: d });
        tone(90, 45, 0.2, { type: 'sine', vol: 0.6, delay: d }); });
      noise(0.6, { type: 'bandpass', f0: 4000, f1: 1500, vol: 0.18, q: 0.6, delay: 0.5 });
      tone(180, 90, 0.2, { type: 'sine', vol: 0.4, bp: [300, 120, 5], delay: 0.95 }); // gulp
    },
    rafflesia() { // rafflesia: comedic squelchy toot, bubbling and a puff of stink
      tone(180, 55, 0.7, { type: 'sawtooth', vol: 0.38, lp: 700, vib: [55, 70] });
      tone(130, 60, 0.35, { type: 'square', vol: 0.18, lp: 400, vib: [40, 40], delay: 0.5 });
      for (let i = 0; i < 6; i++) tone(240 + Math.random() * 200, 90, 0.07, { type: 'sine', vol: 0.3, delay: 0.55 + i * 0.07 });
      noise(0.9, { type: 'bandpass', f0: 700, f1: 250, vol: 0.28, q: 3, attack: 0.1, delay: 0.1 });
      whistle(700, 200, 0.5, 0.12, 0.9);
    },
  };

  const SFX = {
    click() { tone(500, 900, 0.09, { type: 'triangle', vol: 0.3 }); tone(1300, 1300, 0.08, { type: 'sine', vol: 0.12, delay: 0.05 }); },
    select() { arp([523, 784], 0.07, 'triangle', 0.28, 0.14); sparkle(0.08, 2); },
    clear() { noise(0.2, { type: 'bandpass', f0: 4000, f1: 600, vol: 0.25, q: 1.2 }); tone(500, 200, 0.12, { type: 'triangle', vol: 0.15 }); },
    hah() { noise(0.1, { type: 'bandpass', f0: 1600, f1: 900, vol: 0.45, q: 2 }); tone(300, 180, 0.12, { type: 'sawtooth', vol: 0.3, lp: 1000, bp: [800, 600, 3] }); },
    fail() { boing(); tone(260, 160, 0.3, { type: 'sawtooth', vol: 0.2, lp: 800, delay: 0.12 }); },
    // magic glow while the drawn path is traced back: rising sweep with twinkles
    trace() { noise(0.85, { type: 'bandpass', f0: 500, f1: 5000, vol: 0.25, q: 2.5, attack: 0.3 });
      arp([392, 523, 659, 784, 1047, 1319, 1568], 0.11, 'sine', 0.14, 0.3); sparkle(0.2, 10); },
    stars3() { arp([523, 659, 784, 1047, 1319, 1568], 0.06, 'triangle', 0.26, 0.4); sparkle(0.2, 10); tone(262, 262, 0.8, { type: 'sine', vol: 0.2, delay: 0.1 }); },
    stars2() { arp([523, 659, 784, 1047], 0.07, 'triangle', 0.25, 0.3); sparkle(0.15, 5); },
    stars1() { arp([523, 659], 0.09, 'triangle', 0.22, 0.25); },
    // enemy gets bonked: big impact, comic star twinkles and a slide-whistle "wheeeee" as he is pushed back
    hit() { tone(150, 35, 0.35, { type: 'sine', vol: 0.8 }); noise(0.25, { type: 'lowpass', f0: 2500, f1: 150, vol: 0.6 });
      tone(1000, 250, 0.1, { type: 'square', vol: 0.2 }); boing(0.05); whistle(1500, 300, 0.7, 0.2, 0.12); sparkle(0.1, 6); },
    stink() { noise(1.3, { type: 'bandpass', f0: 600, f1: 180, vol: 0.3, q: 3, attack: 0.15 });
      tone(100, 55, 1.1, { type: 'sawtooth', vol: 0.22, lp: 300, vib: [6, 10] });
      [0.2, 0.5, 0.8, 1.05].forEach((d) => tone(320, 110, 0.14, { type: 'sine', vol: 0.22, delay: d })); },
    // enemy is stunned: wobbling "bwooo-oo-oo" dizzy, plus orbiting birdies
    stundizzy() { tone(900, 300, 1.2, { type: 'sine', vol: 0.25, vib: [11, 120] }); tone(600, 200, 1.2, { type: 'triangle', vol: 0.12, vib: [8, 90], delay: 0.15 });
      for (let i = 0; i < 6; i++) tone(1800 + (i % 2) * 400, 1800, 0.08, { type: 'sine', vol: 0.1, delay: 0.1 + i * 0.16 }); },
    tick() { tone(1000, 1000, 0.05, { type: 'square', vol: 0.12, lp: 3000 }); noise(0.03, { type: 'highpass', f0: 5000, vol: 0.1 }); },
    tickfast() { tone(1500, 1500, 0.06, { type: 'square', vol: 0.2, lp: 3500 }); tone(1000, 1000, 0.05, { type: 'square', vol: 0.1, delay: 0.07 }); },
    wake() { [0, 0.16, 0.32].forEach((d) => { tone(880, 880, 0.1, { type: 'square', vol: 0.2, lp: 3000, delay: d }); tone(660, 660, 0.1, { type: 'square', vol: 0.2, lp: 3000, delay: d + 0.08 }); });
      whistle(300, 1400, 0.4, 0.2); },
    // enemy winds up: accelerating drum roll with a rising whine
    windup() { for (let i = 0; i < 9; i++) noise(0.05, { type: 'lowpass', f0: 700, vol: 0.25 + i * 0.03, delay: i * (0.12 - i * 0.008) });
      tone(100, 400, 0.7, { type: 'sawtooth', vol: 0.15, lp: 700, attack: 0.5 }); },
    strike() { noise(0.2, { type: 'bandpass', f0: 5000, f1: 800, vol: 0.5, q: 1 }); tone(300, 60, 0.2, { type: 'sawtooth', vol: 0.35, lp: 1000 }); noise(0.07, { type: 'highpass', f0: 2500, vol: 0.5, delay: 0.1 }); },
    block() { arp([1319, 1760, 2349], 0.05, 'triangle', 0.3, 0.3); tone(220, 220, 0.15, { type: 'square', vol: 0.2, lp: 1200 }); sparkle(0.1, 4); },
    hurt() { boing(); tone(330, 110, 0.4, { type: 'sawtooth', vol: 0.3, lp: 1200, delay: 0.05 }); tone(120, 50, 0.4, { type: 'sine', vol: 0.55 }); },
    win() { noise(0.7, { type: 'highpass', f0: 4000, vol: 0.1, attack: 0.5 });
      arp([523, 659, 784, 1047], 0.13, 'triangle', 0.3, 0.4, 0.2);
      arp([784, 988, 1175, 1568], 0.13, 'sine', 0.18, 0.4, 0.2);
      [523, 659, 784, 1047].forEach((f) => tone(f, f, 1.6, { type: 'triangle', vol: 0.13, delay: 0.85 }));
      [0, 0.15, 0.3].forEach((d) => tone(110, 55, 0.15, { type: 'sine', vol: 0.4, delay: d })); sparkle(0.9, 14); },
    // "wah wah wah waaah" sad trombone
    lose() { [[311, 0], [293, 0.38], [277, 0.76]].forEach(([f, d]) => tone(f, f * 0.97, 0.36, { type: 'sawtooth', vol: 0.25, lp: 900, bp: [500, 900, 2], delay: d }));
      tone(262, 175, 1.1, { type: 'sawtooth', vol: 0.28, lp: 900, vib: [6, 8], delay: 1.14 }); },
    phoneRing() {
      if (!ac) return;
      const t = ac.currentTime;
      tone(400, 400, 0.36, { type: 'sine', vol: 0.18, at: t });
      tone(450, 450, 0.36, { type: 'sine', vol: 0.18, at: t });
      tone(400, 400, 0.36, { type: 'sine', vol: 0.18, at: t + 0.52 });
      tone(450, 450, 0.36, { type: 'sine', vol: 0.18, at: t + 0.52 });
      [0, 0.52].forEach((d) => tone(120, 120, 0.34, { type: 'sawtooth', vol: 0.12, lp: 400, at: t + d }));
    },
    distantKenyalang() {
      if (!ac) return;
      noise(0.65, { type: 'bandpass', f0: 380, f1: 180, vol: 0.09, q: 0.8, attack: 0.2 });
      [0, 0.16, 0.32].forEach((d, i) => tone(460 + i * 45, 330, 0.12, { type: 'sawtooth', vol: 0.12, bp: [700, 1200, 2.5], lp: 850, delay: d }));
      tone(310, 620, 0.65, { type: 'sawtooth', vol: 0.15, bp: [600, 1300, 2], lp: 950, delay: 0.5, vib: [10, 16] });
    },
  };

  // Drawing is silent on purpose: the battle music carries the scene.
  function penDown() {}
  function scratch() {}

  function play(name) {
    if (!ac || muted) return;
    if (name.startsWith('cry_')) {
      const c = CALLS[name.slice(4)]; if (!c) return;
      const keep = sfxBus; sfxBus = cryBus; c(); sfxBus = keep; // cries are louder than normal sfx
      musicBus.gain.setTargetAtTime(0.1, ac.currentTime, 0.03);
      musicBus.gain.setTargetAtTime(0.38, ac.currentTime + 1.3, 0.2);
      return;
    }
    const s = SFX[name]; if (s) s();
  }

  // ---- music: 4-bar loop, kendang-like drums, bass, gong, sape-like plucks with echo. "Tension" adds a driving kick and woodblock. ----
  const BPM = 138, S16 = 60 / BPM / 4;
  const NOTE = [0, 220, 262, 294, 330, 392, 440, 523, 587]; // A minor pentatonic
  const MEL = [
    [6, 0, 6, 0, 7, 0, 6, 5, 0, 0, 5, 0, 6, 0, 0, 0],
    [4, 0, 4, 0, 5, 0, 4, 3, 0, 0, 3, 0, 4, 5, 0, 0],
    [6, 0, 6, 7, 8, 0, 7, 6, 0, 5, 0, 6, 0, 7, 0, 0],
    [5, 0, 4, 0, 3, 0, 4, 0, 5, 0, 3, 0, 2, 0, 1, 0],
  ];
  const BASS = [110, 87.3, 98, 82.4];
  let nextBar = 0, barIdx = 0, musicTimer = null, tense = false, hype = false, musicOn = false;

  function schedBar(t, bar) {
    const B = { bus: musicBus };
    const mel = MEL[bar % 4];
    for (let i = 0; i < 16; i++) {
      const at = t + i * S16;
      if (i % 4 === 0 || i === 10 || (hype && i % 2 === 0)) { // driving kick
        tone(160, 50, 0.16, { ...B, at, type: 'sine', vol: i % 8 === 0 ? 0.7 : 0.5 });
        noise(0.04, { ...B, at, type: 'lowpass', f0: 500, vol: 0.2 });
      }
      if (i === 4 || i === 12) { // snare backbeat
        noise(0.14, { ...B, at, type: 'bandpass', f0: 2200, vol: 0.32, q: 1.2 });
        tone(260, 160, 0.1, { ...B, at, type: 'triangle', vol: 0.2 });
      }
      if (i % 2 === 1 || hype) noise(0.04, { ...B, at, type: 'highpass', f0: 7000, vol: hype ? 0.09 : 0.06 }); // hi-hat
      if (i % 2 === 0) tone(BASS[bar % 4], BASS[bar % 4], S16 * 1.8, { ...B, at, type: 'sawtooth', vol: 0.16, lp: 420 }); // pulsing bass
      const m = mel[i];
      if (m) { // sape-like pluck + dotted echo
        const f = NOTE[m];
        tone(f, f * 0.996, 1.3, { ...B, at, type: 'triangle', vol: 0.15, lp: 2400 });
        tone(f * 2, f * 2, 0.4, { ...B, at, type: 'sine', vol: 0.04 });
        tone(f, f, 0.6, { ...B, at: at + S16 * 3, type: 'triangle', vol: 0.05, lp: 1800 });
      }
      if (hype && i % 2 === 0) tone(i % 4 === 0 ? 880 : 660, 660, 0.04, { ...B, at, type: 'square', vol: 0.05, lp: 2500 }); // woodblock tick
    }
    if (bar % 4 === 0) [110, 167, 221, 285, 392].forEach((f, k) => tone(f, f, 3.2 - k * 0.4, { ...B, at: t, type: 'sine', vol: 0.12 - k * 0.015 })); // gong
  }
  function musicTick() {
    if (!ac || !musicOn) return;
    if (nextBar < ac.currentTime) nextBar = ac.currentTime + 0.05;
    while (nextBar < ac.currentTime + 0.6) { schedBar(nextBar, barIdx++); nextBar += 16 * S16; }
    musicTimer = setTimeout(musicTick, 150);
  }
  function startMusic() {
    if (!ac || musicOn) return;
    if (musicBus) musicBus.gain.setTargetAtTime(0.38, ac.currentTime, 0.2);
    musicOn = true; nextBar = ac.currentTime + 0.1; musicTick();
  }
  function tension(on) { hype = !!on; } // extra-busy drums while the stun timer runs
  // Quieten the music for the win / lose jingles.
  function duck(on) { if (musicBus) musicBus.gain.setTargetAtTime(on ? 0.06 : 0.38, ac.currentTime, 0.15); }

  // ---- ambience: wind + insects + random birds/frogs, under the music ----
  let ambNodes = [];
  function ambienceTick() {
    if (!ambOn || !ac) return;
    if (!muted) {
      const r = Math.random();
      if (r < 0.5) { // bird chirp
        const base = 1800 + Math.random() * 1500;
        for (let i = 0; i < 2 + ((Math.random() * 3) | 0); i++) tone(base, base * (1.2 + Math.random() * 0.4), 0.07, { type: 'sine', vol: 0.05, bus: ambBus, delay: i * 0.1 });
      } else if (r < 0.8) { // tree frog
        const b = 500 + Math.random() * 200;
        for (let i = 0; i < 3; i++) tone(b, b * 0.8, 0.1, { type: 'square', vol: 0.025, lp: 1500, bus: ambBus, delay: i * 0.14 });
      }
    }
    ambTimer = setTimeout(ambienceTick, 1800 + Math.random() * 2400);
  }
  function startAmbience() {
    if (!ac) return;
    if (ambBus) ambBus.gain.setTargetAtTime(0.5, ac.currentTime, 0.2);
    startMusic();
    if (ambOn) return;
    ambOn = true;
    ambNodes.forEach((n) => { try { n.stop(); n.disconnect(); } catch (e) {} });
    ambNodes = [];
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
    src.buffer = noiseBuf; src.loop = true;
    f.type = 'lowpass'; f.frequency.value = 700; g.gain.value = 0.035;
    lfo.frequency.value = 0.12; lg.gain.value = 250; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
    src.connect(f); f.connect(g); g.connect(ambBus); src.start();
    const ins = ac.createBufferSource(), bf = ac.createBiquadFilter(), ig = ac.createGain(), tl = ac.createOscillator(), tg = ac.createGain();
    ins.buffer = noiseBuf; ins.loop = true; bf.type = 'bandpass'; bf.frequency.value = 5200; bf.Q.value = 8;
    ig.gain.value = 0.01; tl.frequency.value = 9; tg.gain.value = 0.008; tl.connect(tg); tg.connect(ig.gain); tl.start();
    ins.connect(bf); bf.connect(ig); ig.connect(ambBus); ins.start();
    ambNodes = [src, ins, lfo, tl];
    ambienceTick();
  }

  // Fade out both ambience and music to silence (for Level 3 Bad Ending)
  function stopForest(dur) {
    if (!ac) return;
    dur = dur || 2.0;
    if (musicBus) musicBus.gain.setTargetAtTime(0.0001, ac.currentTime, dur / 3);
    if (ambBus) ambBus.gain.setTargetAtTime(0.0001, ac.currentTime, dur / 3);
    if (ambTimer) { clearTimeout(ambTimer); ambTimer = null; }
    if (musicTimer) { clearTimeout(musicTimer); musicTimer = null; }
    setTimeout(() => {
      ambOn = false;
      musicOn = false;
      ambNodes.forEach((n) => { try { n.stop(); n.disconnect(); } catch (e) {} });
      ambNodes = [];
    }, dur * 1000);
  }

  // Synthesise lorry diesel engine chug fading into the far distance
  function lorryFade(dur) {
    if (!ac || muted) return;
    dur = dur || 4.8;
    const t = ac.currentTime;
    const osc1 = ac.createOscillator(), osc2 = ac.createOscillator();
    const g = ac.createGain(), lp = ac.createBiquadFilter();

    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(54, t);
    osc1.frequency.exponentialRampToValueAtTime(28, t + dur);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(108, t);
    osc2.frequency.exponentialRampToValueAtTime(56, t + dur);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(360, t);
    lp.frequency.exponentialRampToValueAtTime(65, t + dur);

    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.36, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(g);
    g.connect(sfxBus);

    if (noiseBuf) {
      const nSrc = ac.createBufferSource(), nF = ac.createBiquadFilter(), nG = ac.createGain();
      nSrc.buffer = noiseBuf; nSrc.loop = true;
      nF.type = 'lowpass'; nF.frequency.setValueAtTime(280, t);
      nF.frequency.exponentialRampToValueAtTime(50, t + dur);
      nG.gain.setValueAtTime(0.001, t);
      nG.gain.exponentialRampToValueAtTime(0.22, t + 0.3);
      nG.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      nSrc.connect(nF); nF.connect(nG); nG.connect(sfxBus);
      nSrc.start(t); nSrc.stop(t + dur + 0.1);
    }

    osc1.start(t); osc1.stop(t + dur + 0.1);
    osc2.start(t); osc2.stop(t + dur + 0.1);
  }

  function setMuted(m) {
    muted = m;
    try { localStorage.setItem('muted', m ? '1' : '0'); } catch (e) {}
    if (master) master.gain.setTargetAtTime(m ? 0 : 0.85, ac.currentTime, 0.05);
    const b = document.getElementById('mute');
    if (b) {
      b.textContent = '';
      b.classList.toggle('muted', m);
      b.setAttribute('aria-label', m ? 'Unmute' : 'Mute');
      b.style.backgroundImage = 'url(assets/ui/sliced/icon_music_' + (m ? 'off' : 'on') + '.png)';
    }
  }
  function toggleMute() { init(); setMuted(!muted); if (!muted) play('click'); }

  root.Sfx = { init, play, scratch, penDown, startAmbience, tension, duck, setMuted, toggleMute, isMuted: () => muted, stopForest, lorryFade };

  document.addEventListener('DOMContentLoaded', () => {
    const b = document.getElementById('mute');
    if (b) { b.onclick = toggleMute; setMuted(muted); }
  });
  // Pause everything when the tab is hidden so it doesn't play in the background.
  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    if (document.hidden) ac.suspend(); else ac.resume();
  });
})(window);
