// Outline-tracing judge. The player has already chosen the animal, so we don't need to
// *recognize* anything: we only measure how well the stroke follows the animal's outline.
//   fit      = share of the player's ink that lies close to the outline   (no wild scribbles)
//   coverage = share of the outline that was actually traced              (no skipped parts)
//   score    = 0.6 * fit + 0.4 * coverage     (the weighting from the original design doc)
(function (root) {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // Resample a polyline so points are ~step px apart.
  function resample(pts, step) {
    const out = [];
    if (!pts.length) return out;
    out.push({ x: pts[0].x, y: pts[0].y });
    let carry = 0;
    for (let i = 1; i < pts.length; i++) {
      let a = pts[i - 1];
      const b = pts[i];
      let d = dist(a, b);
      while (carry + d >= step) {
        const t = (step - carry) / d;
        a = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        out.push(a);
        d = dist(a, b);
        carry = 0;
      }
      carry += d;
    }
    out.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y });
    return out;
  }

  // Strokes are stored flat; a point with brk:true begins a new pen-down stroke.
  function splitStrokes(points) {
    const strokes = [];
    let cur = [];
    for (const p of points) {
      if (p.brk && cur.length) { strokes.push(cur); cur = []; }
      cur.push(p);
    }
    if (cur.length) strokes.push(cur);
    return strokes;
  }

  function nearest(p, pts) {
    let best = Infinity;
    for (const q of pts) {
      const d = dist(p, q);
      if (d < best) best = d;
    }
    return best;
  }

  // guide: polyline in canvas px. tol: px distance that still counts as "on the line".
  function score(stroke, guide, tol) {
    const ink = splitStrokes(stroke).flatMap((s) => resample(s, 4));
    const ref = resample(guide, 4);
    if (ink.length < 6 || !ref.length) return { score: 0, fit: 0, coverage: 0 };
    let near = 0;
    for (const p of ink) if (nearest(p, ref) <= tol * 1.25) near++;
    let covered = 0;
    for (const g of ref) if (nearest(g, ink) <= tol) covered++;
    const fit = near / ink.length;
    const coverage = covered / ref.length;
    return { score: 0.6 * fit + 0.4 * coverage, fit, coverage };
  }

  root.Trace = { score, resample };
})(typeof window !== 'undefined' ? window : globalThis);
