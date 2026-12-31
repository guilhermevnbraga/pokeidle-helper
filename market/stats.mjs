// Estatística básica sem dependências.
export function median(values) {
  const s = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Quantil ponderado (q em 0..1) sobre [{v, w}], interpolando no ponto de corte. */
export function weightedQuantile(points, q) {
  const p = points.filter((x) => Number.isFinite(x.v) && x.w > 0).sort((a, b) => a.v - b.v);
  if (!p.length) return null;
  const total = p.reduce((s, x) => s + x.w, 0);
  const target = total * q;
  let acc = 0;
  for (const x of p) {
    acc += x.w;
    if (acc >= target) return x.v;
  }
  return p[p.length - 1].v;
}

export const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
