// The floating isles as plain numbers: where they are, how high the ground is, and what is solid. No drawing.
import { type Vec3, clamp01, dot, fbm, len, madd, norm, rng, scale, ss, sub } from './math.js';

const { sin, cos, atan2, hypot, PI, min, max, pow } = Math;

export type IsleKind = 'tree' | 'temple' | 'crystal' | 'crag' | 'lake' | 'towers' | 'forest' | 'rock';
export interface Isle {
  kind: IsleKind; x: number; y: number; z: number;
  /** Radius, how far it hangs down, and how hilly it is. */
  R: number; depth: number; hill: number; seed: number;
  /** Which set of colors it wears; see LOOKS in world.ts. */
  look: number;
}

/** Where the cloud sea lies, how high you can fly, and how far out. */
export const SKY = { floor: 16, ceiling: 820, radius: 2300 } as const;

const at = (kind: IsleKind, deg: number, far: number, y: number, R: number, look: number, hill = 0.3): Isle => ({
  kind, x: sin(deg * PI / 180) * far, z: -cos(deg * PI / 180) * far, y, R, depth: R * 1.05, hill, look, seed: deg * 0.37 + far * 0.01 + 3,
});

export const ISLES: Isle[] = [
  at('tree', 0, 0, 210, 300, 0, 0.16),
  at('lake', 24, 780, 260, 190, 1),
  at('towers', 72, 860, 330, 150, 2, 0.12),
  at('crystal', 118, 820, 170, 170, 3),
  at('temple', 165, 880, 300, 165, 1, 0.1),
  at('crag', 212, 900, 190, 210, 0),
  at('forest', 262, 790, 340, 170, 2),
  at('lake', 312, 900, 200, 180, 3),
  at('crag', 48, 1560, 260, 260, 2),
  at('temple', 96, 1640, 220, 190, 0, 0.1),
  at('forest', 140, 1500, 420, 200, 3),
  at('towers', 190, 1650, 380, 180, 1, 0.12),
  at('crystal', 236, 1540, 330, 220, 2),
  at('lake', 286, 1580, 420, 240, 0),
  at('forest', 340, 1600, 300, 230, 1),
];
{
  // loose rocks between the big ones
  const r = rng(12);
  for (let k = 0; k < 400 && ISLES.length < 52; k++) {
    const a = r() * 360, far = 380 + r() * 1700, R = 14 + r() * r() * 46, i = at('rock', a, far, 90 + r() * 520, R, (r() * 4) | 0, 0.3);
    i.depth = R * (1.2 + r());
    if (ISLES.every((o) => hypot(o.x - i.x, o.z - i.z) > (o.R + i.R) * 1.25 + 25)) ISLES.push(i);
  }
}

/** How far the rim is in this direction. */
export const rim = (i: Isle, a: number) =>
  i.R * (1 + 0.42 * fbm(cos(a) * 1.5 + i.seed, sin(a) * 1.5 - i.seed, 3) + 0.12 * fbm(cos(a) * 6 + i.seed, sin(a) * 6 + 9, 2));
/** The way the stream leaves a lake isle. */
export const outflow = (i: Isle) => i.seed * 2.4;
export const LAKE = 0.36;

/** Height of the ground, given how far out q is (0 middle, 1 rim). */
export function topAt(i: Isle, dx: number, dz: number, q: number) {
  const n = fbm(dx / i.R * 2.1 + i.seed, dz / i.R * 2.1, 4), clear = i.kind === 'rock' ? 1 : ss(0.12, 0.45, q);
  let y = i.hill * i.R * max(0, n + 0.16) * (1 - q * q) * clear;
  if (i.kind === 'crag') y += i.R * 1.15 * pow(ss(0.72, 0, q), 1.35) * (0.8 + 0.9 * fbm(dx / i.R * 4 + 7, dz / i.R * 4 + i.seed, 4));
  if (i.kind === 'lake') {
    const a = outflow(i), along = (dx * cos(a) + dz * sin(a)) / i.R, side = Math.abs(-dx * sin(a) + dz * cos(a)) / i.R;
    const wet = max(ss(LAKE + 0.07, LAKE - 0.05, q), along > 0 ? ss(0.11, 0.05, side) : 0);
    y = y * (1 - wet) - i.R * 0.035 * wet;
  }
  return i.y + y - i.R * 0.05 * pow(q, 9);
}
/** Height of the underside. */
export function bottomAt(i: Isle, dx: number, dz: number, q: number) {
  const n = fbm(dx / i.R * 3.2 - i.seed, dz / i.R * 3.2 + 4, 4);
  return i.y - i.R * 0.05 - i.depth * (0.2 * ss(1, 0.9, q) + 0.8 * pow(max(0, 1 - q), 1.15) * (0.8 + 1.1 * n));
}

/** Round things that stand on the isles: a post from y0 to y1, or a standing ring of stone. */
export interface Post { x: number; z: number; y0: number; y1: number; r: number }
export interface Arch { c: Vec3; n: Vec3; R: number; r: number }
export const TRUNK: Post = { x: 0, z: 0, y0: 200, y1: 470, r: 25 };
export const POSTS: Post[] = [TRUNK];
export const ARCHES: Arch[] = [];
export interface Tower { x: number; z: number; y: number; h: number; r: number }
export const TOWERS: Tower[] = [];
for (const i of ISLES) {
  if (i.kind === 'towers') {
    for (const [a, f, h, r] of [[0.4, 0, 0.95, 0.085], [2.3, 0.3, 0.6, 0.06], [4.4, 0.34, 0.72, 0.065], [5.6, 0.52, 0.4, 0.05]]) {
      const dx = cos(a) * f * i.R, dz = sin(a) * f * i.R, y = topAt(i, dx, dz, f) - 3;
      TOWERS.push({ x: i.x + dx, z: i.z + dz, y, h: h * i.R, r: r * i.R });
      POSTS.push({ x: i.x + dx, z: i.z + dz, y0: y, y1: y + h * i.R * 1.3, r: r * i.R + 1 });
    }
  }
  if (i.kind === 'temple') {
    POSTS.push({ x: i.x, z: i.z, y0: i.y - 5, y1: i.y + i.R * 0.3, r: i.R * 0.19 });
    const a = i.seed, n: Vec3 = [cos(a), 0, sin(a)];
    ARCHES.push({ c: [i.x, i.y + i.R * 0.42, i.z], n, R: i.R * 0.46, r: i.R * 0.05 });
  }
}

export interface Bump { n: Vec3; depth: number }
/** Is a ball at p touching anything? Gives the way out and how deep it is. */
export function solid(p: Vec3, r: number): Bump | null {
  for (const i of ISLES) {
    const dx = p[0] - i.x, dz = p[2] - i.z, far = i.R * 1.4 + r;
    if (dx > far || dx < -far || dz > far || dz < -far) continue;
    const d = hypot(dx, dz);
    if (d > far || p[1] < i.y - i.depth * 1.5 - r || p[1] > i.y + i.R * 1.8 + r) continue;
    const e = rim(i, atan2(dz, dx)), q = d / e;
    if (q >= 1) continue;
    const top = topAt(i, dx, dz, q) - p[1] + r, under = p[1] + r - bottomAt(i, dx, dz, q), out = e - d;
    if (top <= 0 || under <= 0) continue;
    if (top <= under && top < out * 2 + r) {
      // lean the way out with the slope, so a mountainside turns you aside
      const s = 6, h = (x: number, z: number) => topAt(i, x, z, min(1, hypot(x, z) / e));
      return { n: norm([h(dx - s, dz) - h(dx + s, dz), 2 * s, h(dx, dz - s) - h(dx, dz + s)]), depth: top };
    }
    const o: Vec3 = [dx / (d || 1), 0, dz / (d || 1)];
    return out < under * 1.5 ? { n: norm([o[0], -0.25, o[2]]), depth: out + r * 0.5 } : { n: norm([o[0] * 0.6, -1, o[2] * 0.6]), depth: under };
  }
  for (const t of POSTS) {
    const dx = p[0] - t.x, dz = p[2] - t.z, d = hypot(dx, dz) || 1;
    if (d < t.r + r && p[1] > t.y0 && p[1] < t.y1) return { n: [dx / d, 0, dz / d], depth: t.r + r - d };
  }
  for (const a of ARCHES) {
    const v = sub(p, a.c), k = dot(v, a.n), flat = madd(v, a.n, -k), m = len(flat) || 1, near = madd(a.c, flat, a.R / m), w = sub(p, near), d = len(w) || 1;
    if (d < a.r + r) return { n: scale(w, 1 / d), depth: a.r + r - d };
  }
  return null;
}

/** Ground straight below, or the cloud sea. */
export function groundBelow(x: number, y: number, z: number) {
  let g: number = 0;
  for (const i of ISLES) {
    const dx = x - i.x, dz = z - i.z, d = hypot(dx, dz);
    if (d > i.R * 1.4) continue;
    const q = d / rim(i, atan2(dz, dx));
    if (q < 1) { const t = topAt(i, dx, dz, q); if (t < y + 20) g = max(g, t); }
  }
  return g;
}

/** Which way to lean so a flyer at p going along dir keeps clear of the isles. Zero when the way is open. */
export function steerClear(p: Vec3, dir: Vec3, look: number): Vec3 {
  let out: Vec3 = [0, 0, 0];
  for (const i of ISLES) {
    const reach = i.R * 1.12 + 25 + look, ax = p[0] - i.x, az = p[2] - i.z;
    if (ax * ax + az * az > reach * reach) continue; // too far to matter
    const tall = i.kind === 'crag' ? i.R * 0.8 : i.kind === 'tree' ? 330 : i.kind === 'rock' ? i.R * 0.3 : i.R * 0.55;
    const c: Vec3 = [i.x, i.y + (tall - i.depth) / 2, i.z], a = i.R * 1.12 + 25, b = (tall + i.depth) / 2 + 25;
    for (const t of [0.25, 0.6, 1]) {
      const v = sub(madd(p, dir, look * t), c), k = hypot(v[0] / a, v[1] / b, v[2] / a);
      if (k < 1) out = madd(out, norm([v[0] / a, v[1] / b * 1.4 + 0.15, v[2] / a]), (1 - k) * 2.5 + 0.3);
    }
  }
  return len(out) > 0 ? scale(norm(out), clamp01(len(out)) * 1.6) : out;
}
