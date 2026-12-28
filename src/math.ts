// Small vector helpers. Vec3 is a plain tuple, so it maps to a Rust `[f32; 3]` later.
// Three.js axes: at heading 0 the nose points along -z, right is +x, up is +y.

export type Vec3 = [number, number, number];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a: Vec3, b: Vec3, s: number): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a: Vec3): Vec3 => scale(a, 1 / (len(a) || 1));
export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => madd(scale(a, 1 - t), b, t);

export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
export const clamp01 = (x: number) => clamp(x, 0, 1);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Smoothstep. Works with a > b too (a falling edge). */
export const ss = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** How far to move this frame when easing at `rate` per second, whatever the frame rate. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const wrapAngle = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

export const UP: Vec3 = [0, 1, 0];
export interface Basis { right: Vec3; up: Vec3; fwd: Vec3 }

export const dirFromAngles = (heading: number, pitch: number): Vec3 =>
  [Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), -Math.cos(heading) * Math.cos(pitch)];
export const headingOf = (d: Vec3) => Math.atan2(d[0], -d[2]);

/** A frame around a direction. Positive bank puts the right wing down. */
export function basisFromDir(fwd: Vec3, bank: number): Basis {
  const r = norm(cross(fwd, UP)), u = cross(r, fwd), c = Math.cos(bank), s = Math.sin(bank);
  return { fwd, right: madd(scale(r, c), u, -s), up: madd(scale(u, c), r, s) };
}

/** Turn unit vector `from` toward unit vector `to` by at most `most` radians. */
export function rotateToward(from: Vec3, to: Vec3, most: number): Vec3 {
  const c = clamp(dot(from, to), -1, 1), ang = Math.acos(c);
  if (ang <= most) return to;
  let side = sub(to, scale(from, c));
  if (len(side) < 1e-4) side = cross(from, Math.abs(from[1]) < 0.9 ? UP : [1, 0, 0]);
  return norm(madd(scale(from, Math.cos(most)), norm(side), Math.sin(most)));
}

export function segmentSphere(a: Vec3, b: Vec3, c: Vec3, r: number) {
  const ab = sub(b, a), l2 = dot(ab, ab), t = l2 > 0 ? clamp01(dot(sub(c, a), ab) / l2) : 0;
  return dist(madd(a, ab, t), c) < r;
}

/** Seeded random numbers, 0..1. */
export function rng(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
/** Layered noise centred on 0, roughly -0.5..0.5. */
export function fbm(x: number, y: number, oct = 4) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise(x, y); n += a; a *= 0.5;
    [x, y] = [1.6 * x + 1.2 * y + 5.1, -1.2 * x + 1.6 * y + 17.3];
  }
  return s / n - 0.5;
}
