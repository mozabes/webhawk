// Shapes that craft, towers, and trees are built from. Every one carries position, normal, and uv, so they can be merged.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Vec3 } from './math.js';

const { sin, cos, PI, min, abs, sign, pow } = Math;
const V = (p: Vec3) => new T.Vector3(...p);

export const merge = (list: T.BufferGeometry[]) => mergeGeometries(list.map((g) => {
  const c = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k);
  return c;
}));
export const moved = (g: T.BufferGeometry, p: Vec3, r: Vec3 = [0, 0, 0], s: number | Vec3 = 1) =>
  g.clone().applyMatrix4(new T.Matrix4().compose(V(p), new T.Quaternion().setFromEuler(new T.Euler(...r)), typeof s === 'number' ? new T.Vector3(s, s, s) : V(s)));

/** One slice of a hull: where along z, half width, half height, and how far up. Lower `box` than 1 squares it off. */
export interface Slice { z: number; w: number; h: number; y?: number; box?: number }
export function hull(slices: Slice[], m = 20): T.BufferGeometry {
  // close blunt ends
  const a = slices[0], z = slices[slices.length - 1], shut = (s: Slice, d: number): Slice[] => (Math.min(s.w, s.h) > 0.15 ? [{ ...s, z: s.z + d * Math.min(s.w, s.h) * 0.3, w: 0.01, h: 0.01 }] : []);
  const L = [...shut(a, -1), ...slices, ...shut(z, 1)];
  const P: number[] = [], K: number[] = [], I: number[] = [], n = L.length;
  L.forEach((s, j) => {
    for (let q = 0; q <= m; q++) {
      const a = q / m * 2 * PI, e = s.box ?? 1, c = cos(a), d = sin(a);
      P.push(sign(c) * pow(abs(c), e) * s.w, (s.y ?? 0) + sign(d) * pow(abs(d), e) * s.h, s.z); K.push(0, j / (n - 1));
      if (j && q) { const w = j * (m + 1) + q, z = w - m - 1; I.push(z - 1, z, w - 1, z, w, w - 1); }
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(K, 2)); g.setIndex(I);
  g.computeVertexNormals(); smoothSeam(g, m, n); return g;
}
function smoothSeam(g: T.BufferGeometry, m: number, n: number) {
  const N = g.attributes.normal;
  for (let j = 0; j < n; j++) {
    const a = j * (m + 1), b = a + m, v = new T.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
    N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z);
  }
}

/** A smooth tube through points, with a radius at each. */
export function tube(pts: Vec3[], rad: number[], n = 12, m = 8): T.BufferGeometry {
  const c = new T.CatmullRomCurve3(pts.map(V), false, 'centripetal'), P: number[] = [], N: number[] = [], K: number[] = [], I: number[] = [];
  const L = V(pts[pts.length - 1]).sub(V(pts[0])), ref = abs(L.z) > 0.8 * L.length() ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 0, 1);
  for (let j = 0; j <= n; j++) {
    const t = j / n, u = t * (rad.length - 1), i = min(rad.length - 2, u | 0), k = u - i, r = rad[i] + (rad[i + 1] - rad[i]) * k * k * (3 - 2 * k);
    const p = c.getPoint(t), d = c.getTangent(t), A = ref.clone().addScaledVector(d, -ref.dot(d)).normalize(), B = d.clone().cross(A);
    for (let q = 0; q <= m; q++) {
      const a = q / m * 2 * PI, v = A.clone().multiplyScalar(cos(a)).addScaledVector(B, sin(a));
      P.push(p.x + v.x * r, p.y + v.y * r, p.z + v.z * r); N.push(v.x, v.y, v.z); K.push(0, t);
      if (j && q) { const w = j * (m + 1) + q, z = w - m - 1; I.push(z - 1, z, w - 1, z, w, w - 1); }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(K, 2)); g.setIndex(I);
  return g;
}

/** A feather or blade lying flat, root at the middle, pointing along +x. uv.x runs from root to tip. `hook` bends the tip toward +z. */
export function blade(length: number, width: number, thick = 0.12, hook = 0): T.BufferGeometry {
  const st = [[0, 0.32], [0.12, 0.46], [0.35, 0.5], [0.52, 0.5], [0.6, 0.48], [0.8, 0.38], [0.93, 0.2], [1, 0.02]], P: number[] = [], K: number[] = [];
  const at = (i: number, side: -1 | 0 | 1, up: number): Vec3 => { const [k, w] = st[i]; return [k * length, side ? 0 : up * thick * (1 - k * 0.7), side * w * width + hook * k * k * length]; };
  const tri = (i: number, A: Vec3, j: number, B: Vec3, k: number, C: Vec3) => { P.push(...A, ...B, ...C); K.push(st[i][0], 0, st[j][0], 0, st[k][0], 0); };
  for (let i = 0; i < st.length - 1; i++) for (const up of [1, -1]) for (const s of [1, -1] as const) {
    const a = at(i, 0, up), b = at(i + 1, 0, up), c = at(i, s, 0), d = at(i + 1, s, 0);
    if (up * s > 0) { tri(i, a, i, c, i + 1, b); tri(i + 1, b, i, c, i + 1, d); } else { tri(i, a, i + 1, b, i, c); tri(i + 1, b, i + 1, d, i, c); }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(K, 2)); g.computeVertexNormals(); return g;
}
/** The mirror image across x, with its faces turned the right way out. */
export function mirrored(g: T.BufferGeometry) {
  const c = g.index ? g.toNonIndexed() : g.clone();
  for (const k of ['position', 'normal', 'uv']) {
    const a = c.attributes[k] as T.BufferAttribute, z = a.itemSize, d = a.array;
    for (let i = 0; i < a.count; i++) if (k !== 'uv') d[i * z] *= -1;
    for (let i = 0; i < a.count; i += 3) for (let e = 0; e < z; e++) { const t = d[(i + 1) * z + e]; d[(i + 1) * z + e] = d[(i + 2) * z + e]; d[(i + 2) * z + e] = t; }
  }
  return c;
}
export const ball = (r: number, p: Vec3 = [0, 0, 0], s: Vec3 = [1, 1, 1], n = 16) => moved(new T.SphereGeometry(r, n, Math.ceil(n * 0.7)), p, [0, 0, 0], s);
/** Turned on a lathe: pairs of radius and height. */
export const turned = (pts: [number, number][], n = 20) => new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), n);
/** A crystal: a six-sided spike with a point. */
export const spike = (r: number, h: number) => turned([[r * 0.72, 0], [r, h * 0.16], [r * 0.86, h * 0.74], [0, h]], 6).toNonIndexed() as T.BufferGeometry;
/** Hard facets: every face gets its own normal. */
export const faceted = (g: T.BufferGeometry) => { const c = g.index ? g.toNonIndexed() : g; c.computeVertexNormals(); return c; };
/** Points along a jagged path between two points, for lightning. */
export function jag(a: Vec3, b: Vec3, n: number, wild: number): Vec3[] {
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, w = sin(t * PI) * wild; return a.map((x, k) => x + (b[k] - x) * t + (Math.random() - 0.5) * 2 * w) as Vec3; });
}
