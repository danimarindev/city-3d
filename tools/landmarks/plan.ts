/** Helpers for models that start from outlines on the ground. */
import { rect, type Model, type P2 } from "./model";

const turnOf = (r: P2[]) => r.reduce((s, [x, z], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * z; }, 0);
export const middle = (r: P2[]): P2 => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
/** The walls of an outline, each one with the outside on its left. */
export const sides = (r: P2[]) => { const o = turnOf(r) < 0 ? r : [...r].reverse(); return o.map((a, i): [P2, P2] => [a, o[(i + 1) % o.length]]); };

/** Draws on a wall from `a` to `b`: x along it from its middle, z outwards. */
export function on(m: Model, [a, b]: [P2, P2], y: number, make: (length: number) => void) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  m.at((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, () => make(Math.hypot(dx, dz)), Math.atan2(dz, dx));
}
/** The rectangle around an outline, turned like its longest wall. */
export function box(r: P2[]) {
  const [a, b] = sides(r).reduce((p, q) => (Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) > Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) ? q : p));
  const turn = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(turn), s = Math.sin(turn);
  const u = r.map(([x, z]) => x * c + z * s), v = r.map(([x, z]) => z * c - x * s);
  const u0 = Math.min(...u), u1 = Math.max(...u), v0 = Math.min(...v), v1 = Math.max(...v), p = (u0 + u1) / 2, q = (v0 + v1) / 2;
  return { x: p * c - q * s, z: p * s + q * c, w: u1 - u0, d: v1 - v0, turn };
}
/** Moves every wall of an outline inwards. */
export function inset(r: P2[], by: number): P2[] {
  const all = sides(r).filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.3);
  const moved = all.map(([a, b]) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n: P2 = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; return { p: [a[0] + n[0] * by, a[1] + n[1] * by], d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }; });
  return moved.map(({ p, d }, i): P2 => {
    const { p: q, d: e } = moved[(i + moved.length - 1) % moved.length], cross = e[0] * d[1] - e[1] * d[0];
    // Two walls in a line have no corner.
    if (Math.abs(cross) < 0.1) return [p[0], p[1]];
    const t = ((p[0] - q[0]) * d[1] - (p[1] - q[1]) * d[0]) / cross;
    return [q[0] + e[0] * t, q[1] + e[1] * t];
  });
}

/** The four corners around an outline that has more points than it needs. */
export function square(r: P2[]): P2[] {
  const { x, z, w, d, turn } = box(r), c = Math.cos(turn), s = Math.sin(turn);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]): P2 => [x + u * c - v * s, z + u * s + v * c]);
}
/** A block without its hidden base. */
export const block = (m: Model, x: number, y: number, z: number, w: number, h: number, d: number) =>
  m.at(x, y, z, () => m.prism(rect(w, d), 0, h));
/** Whether a point is inside an outline or closer to it than `reach`. */
export const near = ([x, z]: P2, r: P2[], reach: number) => {
  let within = false;
  for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
    const [ax, az] = r[k], [bx, bz] = r[i], l = (bx - ax) ** 2 + (bz - az) ** 2;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (l || 1)));
    if (Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z) < reach) return true;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) within = !within;
  }
  return within;
};
