// Loads the jam-image sprites (opaque PNGs on a flat grey backdrop), removes the backdrop by
// flood-filling from the borders, crops the empty margin, and exposes each as a PNG data URL.
(function (root) {
  const BASE = 'assets/';
  const FILES = {
    axe: 'enemy/worker_axe.png',
    parang: 'enemy/worker_parang.png',
    // the frightened running poses shown when the enemies are beaten (they face right, the stage flips them to run left)
    run_axe: 'enemy/run_worker_axe.png',
    run_parang: 'enemy/run_worker_parang.png',
    // level 2: Bos Tebang's hired crew
    chainsaw: 'enemy/worker_chainsaw.png',
    surveyor: 'enemy/worker_surveyor.png',
    driver: 'enemy/excavator_driver.png',
    run_chainsaw: 'enemy/run_worker_chainsaw.png',
    run_surveyor: 'enemy/run_worker_surveyor.png',
    run_driver: 'enemy/run_excavator_driver.png',
    // level 3: Bos Tebang & crew
    burner: 'enemy/worker_burner.png',
    run_burner: 'enemy/run_worker_burner.png',
    bostebang: 'enemy/villain_bos_tebang.png',
    kenyalang: 'animals and plant/summon_kenyalang.png',
    harimaudahan: 'animals and plant/summon_clouded_leopard.png',
    orangutan: 'animals and plant/summon_orangutan.png',
    buaya: 'animals and plant/summon_crocodile.png',
    // black silhouettes for the selector buttons (don't reveal the animal before it is drawn)
    sil_kenyalang: 'kenyalang_silhouette.png',
    sil_harimaudahan: 'harimaudahan_silhouette.png',
    sil_orangutan: 'orangutan_silhouette.png',
    sil_buaya: 'buaya_silhouette.png',
    rafflesia: 'animals and plant/Rafflesia.png',
    sil_rafflesia: 'rafflesia_silhouette.png',
  };
  // Square crops (fractions of the source) used as portraits instead of cut-out sprites.
  const CROPS = { kak: { file: 'kak_ranger_portrait.png', x: 0.06, y: 0.06, size: 0.88 } }; // already a head-and-shoulders shot; trim the grey margin

  const urls = {};

  function load(src) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('failed ' + src));
      im.src = src;
    });
  }

  // Backdrop = low-saturation, fairly light pixels reachable from the image border.
  // The black outline around every sprite stops the fill, so inner whites/greys survive.
  function isBg(d, i) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    return mx - mn < 22 && mn > 140;
  }

  // Regions (fractions of the source image) painted over before cutting out, to remove stray
  // props baked into the art. The clouded leopard silhouette stands on a branch.
  const ERASE = { sil_harimaudahan: [{ x0: 0.295, y0: 0.527, x1: 0.70, y1: 0.58 }] };

  // Silhouettes: darkness becomes opacity (so enclosed white gaps become transparent too), and only
  // the largest dark blob is kept, which drops detached props such as the branch under the leopard.
  function silhouette(c, x, img, w, h, key) {
    const d = img.data;
    const dark = new Uint8Array(w * h);
    for (let k = 0; k < w * h; k++) dark[k] = d[k * 4] < 128 ? 1 : 0;
    const label = new Int32Array(w * h);
    const sizes = [0];
    let n = 0;
    const stack = [];
    for (let s = 0; s < w * h; s++) {
      if (!dark[s] || label[s]) continue;
      n++; sizes.push(0); label[s] = n; stack.push(s);
      while (stack.length) {
        const k = stack.pop();
        sizes[n]++;
        const px = k % w, py = (k / w) | 0;
        if (px > 0 && dark[k - 1] && !label[k - 1]) { label[k - 1] = n; stack.push(k - 1); }
        if (px < w - 1 && dark[k + 1] && !label[k + 1]) { label[k + 1] = n; stack.push(k + 1); }
        if (py > 0 && dark[k - w] && !label[k - w]) { label[k - w] = n; stack.push(k - w); }
        if (py < h - 1 && dark[k + w] && !label[k + w]) { label[k + w] = n; stack.push(k + w); }
      }
    }
    let best = 1;
    for (let i = 2; i <= n; i++) if (sizes[i] > sizes[best]) best = i;
    // The leopard's tail touches the branch, so for that sprite also cut the branch strip by position.
    const cut = ERASE[key] || [];
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let k = 0; k < w * h; k++) {
      const px = k % w, py = (k / w) | 0;
      const inCut = cut.some((r) => px >= r.x0 * w && px <= r.x1 * w && py >= r.y0 * h && py <= r.y1 * h);
      const keep = label[k] === best && !inCut;
      d[k * 4] = d[k * 4 + 1] = d[k * 4 + 2] = 0;
      d[k * 4 + 3] = keep ? 255 : 0;
      if (keep) {
        if (px < x0) x0 = px; if (px > x1) x1 = px;
        if (py < y0) y0 = py; if (py > y1) y1 = py;
      }
    }
    x.putImageData(img, 0, 0);
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
    const out = document.createElement('canvas');
    const s = Math.min(1, 320 / Math.max(cw, ch));
    out.width = Math.max(1, Math.round(cw * s));
    out.height = Math.max(1, Math.round(ch * s));
    const ox = out.getContext('2d');
    ox.imageSmoothingQuality = 'high';
    ox.drawImage(c, x0, y0, cw, ch, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  function cutout(im, key) {
    const w = im.naturalWidth, h = im.naturalHeight;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0);
    (ERASE[key] || []).forEach((r) => {
      x.fillStyle = '#fff';
      x.fillRect(r.x0 * w, r.y0 * h, (r.x1 - r.x0) * w, (r.y1 - r.y0) * h);
    });
    const img = x.getImageData(0, 0, w, h);
    const d = img.data;
    if (key.startsWith('sil_')) return silhouette(c, x, img, w, h, key);
    const seen = new Uint8Array(w * h);
    const stack = [];
    const push = (px, py) => {
      const k = py * w + px;
      if (seen[k] || !isBg(d, k * 4)) return;
      seen[k] = 1; stack.push(k);
    };
    for (let i = 0; i < w; i++) { push(i, 0); push(i, h - 1); }
    for (let j = 0; j < h; j++) { push(0, j); push(w - 1, j); }
    while (stack.length) {
      const k = stack.pop();
      const px = k % w, py = (k / w) | 0;
      if (px > 0) push(px - 1, py);
      if (px < w - 1) push(px + 1, py);
      if (py > 0) push(px, py - 1);
      if (py < h - 1) push(px, py + 1);
    }
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let k = 0; k < w * h; k++) {
      if (seen[k]) { d[k * 4 + 3] = 0; continue; }
      const px = k % w, py = (k / w) | 0;
      if (px < x0) x0 = px; if (px > x1) x1 = px;
      if (py < y0) y0 = py; if (py > y1) y1 = py;
    }
    x.putImageData(img, 0, 0);
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
    const out = document.createElement('canvas');
    // Downscale: keep up to 720px so big sprites like the excavator stay crisp on large/retina screens
    const s = Math.min(1, 720 / Math.max(cw, ch));
    out.width = Math.max(1, Math.round(cw * s));
    out.height = Math.max(1, Math.round(ch * s));
    const ox = out.getContext('2d');
    ox.imageSmoothingQuality = 'high';
    ox.drawImage(c, x0, y0, cw, ch, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  function crop(im, c) {
    const w = im.naturalWidth, h = im.naturalHeight, sz = c.size * Math.min(w, h);
    const out = document.createElement('canvas');
    out.width = out.height = 192;
    const ox = out.getContext('2d');
    ox.imageSmoothingQuality = 'high';
    ox.drawImage(im, c.x * w, c.y * h, sz, sz, 0, 0, 192, 192);
    return out.toDataURL('image/png');
  }

  const cropsReady = Promise.all(Object.entries(CROPS).map(([key, c]) =>
    load(BASE + c.file).then((im) => { urls[key] = crop(im, c); }).catch((e) => console.warn(e.message))
  ));

  const ready = Promise.all([cropsReady, ...Object.entries(FILES).map(([key, f]) =>
    load(BASE + f).then((im) => { urls[key] = cutout(im, key); }).catch((e) => console.warn(e.message))
  )]);

  root.Sprites = {
    ready,
    url: (key) => urls[key] || null,
    // <img> markup, or the fallback text if the sprite failed to load
    img: (key, cls, fallback) => (urls[key]
      ? `<img class="${cls || ''}" src="${urls[key]}" alt="" draggable="false">`
      : (fallback || '')),
  };
})(window);
