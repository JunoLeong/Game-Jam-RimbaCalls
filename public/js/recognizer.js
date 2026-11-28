// $1 Unistroke Recognizer (Wobbrock, Wilson, Li 2007) - compact re-implementation.
// Rotation / scale / position invariant. Direction-sensitive (we add reversed + mirrored templates).
(function (root) {
  const NUM_POINTS = 64;
  const SQUARE = 250;
  const HALF_DIAG = 0.5 * Math.sqrt(2 * SQUARE * SQUARE);
  const ANGLE_RANGE = (45 * Math.PI) / 180;
  const ANGLE_PREC = (2 * Math.PI) / 180;
  const PHI = 0.5 * (-1 + Math.sqrt(5));

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function pathLength(p) {
    let d = 0;
    for (let i = 1; i < p.length; i++) d += dist(p[i - 1], p[i]);
    return d;
  }

  function resample(points, n) {
    const pts = points.map((p) => ({ x: p.x, y: p.y }));
    const I = pathLength(pts) / (n - 1);
    let D = 0;
    const out = [{ x: pts[0].x, y: pts[0].y }];
    for (let i = 1; i < pts.length; i++) {
      const d = dist(pts[i - 1], pts[i]);
      if (d > 0 && D + d >= I) {
        const t = (I - D) / d;
        const q = {
          x: pts[i - 1].x + t * (pts[i].x - pts[i - 1].x),
          y: pts[i - 1].y + t * (pts[i].y - pts[i - 1].y),
        };
        out.push(q);
        pts.splice(i, 0, q);
        D = 0;
      } else {
        D += d;
      }
    }
    while (out.length < n) out.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y });
    return out;
  }

  function centroid(p) {
    let x = 0, y = 0;
    for (const q of p) { x += q.x; y += q.y; }
    return { x: x / p.length, y: y / p.length };
  }

  function indicativeAngle(p) {
    const c = centroid(p);
    return Math.atan2(c.y - p[0].y, c.x - p[0].x);
  }

  function rotateBy(p, theta) {
    const c = centroid(p);
    const cos = Math.cos(theta), sin = Math.sin(theta);
    return p.map((q) => ({
      x: (q.x - c.x) * cos - (q.y - c.y) * sin + c.x,
      y: (q.x - c.x) * sin + (q.y - c.y) * cos + c.y,
    }));
  }

  function scaleTo(p, size) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const q of p) {
      minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x);
      minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y);
    }
    const w = Math.max(maxX - minX, 1e-6), h = Math.max(maxY - minY, 1e-6);
    return p.map((q) => ({ x: (q.x * size) / w, y: (q.y * size) / h }));
  }

  function translateToOrigin(p) {
    const c = centroid(p);
    return p.map((q) => ({ x: q.x - c.x, y: q.y - c.y }));
  }

  function normalize(points) {
    let p = resample(points, NUM_POINTS);
    p = rotateBy(p, -indicativeAngle(p));
    p = scaleTo(p, SQUARE);
    return translateToOrigin(p);
  }

  function pathDistance(a, b) {
    let d = 0;
    for (let i = 0; i < a.length; i++) d += dist(a[i], b[i]);
    return d / a.length;
  }

  function distanceAtAngle(p, tpl, theta) {
    return pathDistance(rotateBy(p, theta), tpl);
  }

  function distanceAtBestAngle(p, tpl) {
    let a = -ANGLE_RANGE, b = ANGLE_RANGE;
    let x1 = PHI * a + (1 - PHI) * b;
    let f1 = distanceAtAngle(p, tpl, x1);
    let x2 = (1 - PHI) * a + PHI * b;
    let f2 = distanceAtAngle(p, tpl, x2);
    while (Math.abs(b - a) > ANGLE_PREC) {
      if (f1 < f2) {
        b = x2; x2 = x1; f2 = f1;
        x1 = PHI * a + (1 - PHI) * b;
        f1 = distanceAtAngle(p, tpl, x1);
      } else {
        a = x1; x1 = x2; f1 = f2;
        x2 = (1 - PHI) * a + PHI * b;
        f2 = distanceAtAngle(p, tpl, x2);
      }
    }
    return Math.min(f1, f2);
  }

  const templates = [];

  function addTemplate(name, points) {
    templates.push({ name, points: normalize(points) });
  }

  // Adds the shape plus reversed, mirrored and mirrored+reversed copies,
  // so players can draw in either direction / handedness.
  function addTemplateVariants(name, points) {
    const mirrored = points.map((p) => ({ x: 1 - p.x, y: p.y }));
    addTemplate(name, points);
    addTemplate(name, points.slice().reverse());
    addTemplate(name, mirrored);
    addTemplate(name, mirrored.slice().reverse());
  }

  // Returns { best: {name, score}, scores: {name: 0..1} } or null if the stroke is too small.
  function recognize(points) {
    if (!points || points.length < 8 || pathLength(points) < 30) return null;
    const p = normalize(points);
    const scores = {};
    for (const t of templates) {
      const d = distanceAtBestAngle(p, t.points);
      const s = Math.max(0, 1 - d / HALF_DIAG);
      if (scores[t.name] === undefined || s > scores[t.name]) scores[t.name] = s;
    }
    let best = null;
    for (const name in scores) {
      if (!best || scores[name] > best.score) best = { name, score: scores[name] };
    }
    return { best, scores };
  }

  root.Recognizer = { addTemplate, addTemplateVariants, recognize, templates };
})(typeof window !== 'undefined' ? window : globalThis);
