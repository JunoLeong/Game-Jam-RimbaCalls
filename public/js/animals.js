// Level 1 animals. Each has an abstract one-stroke "sigil" shape (normalized 0..1 coords)
// used both as the on-canvas guide line and as the $1 recognizer template.
// Emoji are PLACEHOLDERS until real art exists.
(function (root) {
  function arc(cx, cy, r, a0Deg, a1Deg, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = ((a0Deg + ((a1Deg - a0Deg) * i) / n) * Math.PI) / 180;
      pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
    return pts;
  }

  function line(x0, y0, x1, y1, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      pts.push({ x: x0 + ((x1 - x0) * i) / n, y: y0 + ((y1 - y0) * i) / n });
    }
    return pts;
  }

  // Smooth closed/open curve through key points (Catmull-Rom), so outlines look hand-drawn.
  function smooth(keys, closed, perSeg) {
    const n = keys.length;
    const out = [];
    const get = (i) => (closed ? keys[(i + n) % n] : keys[Math.max(0, Math.min(n - 1, i))]);
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
      for (let k = 0; k < perSeg; k++) {
        const t = k / perSeg, t2 = t * t, t3 = t2 * t;
        out.push({
          x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        });
      }
    }
    out.push(closed ? { ...out[0] } : { ...keys[n - 1] });
    return out;
  }
  const P = (x, y) => ({ x, y });

  // Kenyalang (hornbill): real silhouette extracted from jam-image art (see outlines.js).
  // Falls back to the hand-placed shape below if outlines.js did not load.
  function hornbillOutline() {
    const traced = root.OUTLINES && root.OUTLINES.kenyalang;
    if (traced) return traced.map(([x, y]) => ({ x, y }));
    return hornbillFallback();
  }
  function hornbillFallback() {
    return smooth([
      P(0.95, 0.40),                                   // beak tip
      P(0.80, 0.30), P(0.66, 0.26),                    // top of beak, rising to casque
      P(0.60, 0.15), P(0.50, 0.14), P(0.44, 0.22),     // casque bump
      P(0.38, 0.28), P(0.30, 0.34),                    // back of head
      P(0.24, 0.46), P(0.15, 0.58), P(0.05, 0.74),     // back down the tail
      P(0.12, 0.80), P(0.22, 0.72),                    // tail tip, underside
      P(0.34, 0.68), P(0.46, 0.58),                    // belly
      P(0.54, 0.46), P(0.62, 0.42),                    // chest to throat
      P(0.74, 0.46), P(0.86, 0.46),                    // lower beak
    ], true, 10);
  }

  // Buaya (crocodile): real silhouette extracted from jam-image art (see outlines.js).
  // Falls back to the hand-placed shape below if outlines.js did not load.
  function crocodileOutline() {
    const traced = root.OUTLINES && root.OUTLINES.buaya;
    if (traced) return traced.map(([x, y]) => ({ x, y }));
    return crocodileFallback();
  }
  function crocodileFallback() {
    return smooth([
      P(0.96, 0.46),                                   // snout tip
      P(0.88, 0.40), P(0.76, 0.40),                    // top of snout
      P(0.70, 0.30), P(0.64, 0.38),                    // eye bump
      P(0.56, 0.36), P(0.50, 0.28), P(0.44, 0.36),     // back ridge
      P(0.36, 0.34), P(0.30, 0.28), P(0.24, 0.38),     // back ridge
      P(0.16, 0.42), P(0.08, 0.52), P(0.05, 0.68),     // tail curling down
      P(0.10, 0.76), P(0.14, 0.62),                    // tail tip, underside
      P(0.24, 0.56), P(0.40, 0.58), P(0.56, 0.56),     // belly
      P(0.68, 0.54), P(0.80, 0.56), P(0.90, 0.56),     // jaw
    ], true, 10);
  }

  // Orang Utan: long swinging arms  (zig-zag)
  function orangutanShape() {
    return [
      { x: 0.08, y: 0.72 }, { x: 0.28, y: 0.22 }, { x: 0.5, y: 0.72 },
      { x: 0.72, y: 0.22 }, { x: 0.92, y: 0.72 },
    ];
  }

  // Rafflesia: real silhouette extracted from jam-image art (see outlines.js), same as the animals.
  // No symbol fallback on purpose: if outlines.js is missing this should fail loudly, not draw a wrong shape.
  function rafflesiaOutline() {
    return root.OUTLINES.rafflesia.map(([x, y]) => ({ x, y }));
  }

  // Orang Utan: real silhouette extracted from jam-image art (branch cropped off), see outlines.js.
  function orangutanOutline() {
    const traced = root.OUTLINES && root.OUTLINES.orangutan;
    if (traced) return traced.map(([x, y]) => ({ x, y }));
    return orangutanShape(); // zig-zag fallback
  }

  // Harimau Dahan (clouded leopard): real silhouette extracted from jam-image art (branch erased).
  // No symbol fallback on purpose: if outlines.js is missing this should fail loudly, not draw a wrong shape.
  function cloudedLeopardOutline() {
    return root.OUTLINES.harimaudahan.map(([x, y]) => ({ x, y }));
  }

  root.ANIMALS = [
    {
      id: 'kenyalang', name: 'Kenyalang', en: 'Hornbill', emoji: '🐦',
      outline: hornbillOutline, hint: 'Trace the hornbill from its beak',
      call: 'Kenyalang, terbai!',
      fact: "Sarawak is called the \"Land of the Hornbills\" and the Rhinoceros Hornbill on its state crest is so revered by the Iban, they hold a festival in its honour.",
    },
    {
      id: 'harimaudahan', name: 'Harimau Dahan', short: 'Dahan', en: 'Bornean Clouded Leopard', emoji: '🐆', // short = label on the selector button
      outline: cloudedLeopardOutline,
      hint: 'Trace the Bornean clouded leopard from its head',
      call: 'Harimau Dahan, mari!',
      fact: "The Bornean clouded leopard has the longest canine teeth of any living cat relative to body size, longer even than a tiger's. For over 100 years, scientists thought it was the same species as the mainland clouded leopard. In 2006, DNA proved the clouded leopards of Borneo and Sumatra are a separate species.",
    },
    {
      id: 'orangutan', name: 'Orang Utan', en: 'Orangutan', emoji: '🦧',
      outline: orangutanOutline, fill: 'height', // tall + narrow: stretched to canvas height so scribbling can't fake it
      hint: 'Trace the orangutan from its raised hand',
      call: 'Orang Utan, mari!',
      fact: "\"Orang Utan\" means \"person of the forest\" in Malay. Sarawak's Semenggoh Wildlife Centre has been rehabilitating rescued orangutans back into the wild since the 1970s.",
    },
    {
      id: 'buaya', name: 'Buaya', en: 'Crocodile', emoji: '🐊',
      outline: crocodileOutline, fill: 'width', // long and flat: scaled up to span the canvas width
      hint: 'Trace the crocodile from its snout',
      call: 'Buaya, mari!',
      fact: "In Sarawak, the saltwater crocodile is nicknamed \"Bujang Senang\", the happy bachelor. The largest one caught in Sarawak on record measured 5.7 metres, roughly the length of a pickup truck.",
    },
    {
      id: 'rafflesia', name: 'Rafflesia', en: 'Rafflesia', emoji: '🌺', type: 'plant',
      outline: rafflesiaOutline, hint: 'Trace the five-petal Rafflesia from its top petal',
      call: 'Bunga Pakma, lindung!',
      fact: "Rafflesia tuan-mudae has no leaves, stems, or roots. It lives invisibly inside a vine for years, then bursts open as the world's largest flower, blooming for just 5 to 7 days before rotting away.",
    },
  ];

  // Animals with an `outline` are judged by tracing accuracy (Trace); the rest still use the $1 recognizer.
  root.ANIMALS.forEach((a) => { if (a.shape) root.Recognizer.addTemplateVariants(a.id, a.shape()); });
})(typeof window !== 'undefined' ? window : globalThis);
