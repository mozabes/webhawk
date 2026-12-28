// The hawk, the foes, and the relics. Noses point along -z.
import * as T from 'three';
import type { Foe, FoeKind } from './foes.js';
import { WYRM } from './foes.js';
import type { Hawk } from './hawk.js';
import { type Basis, type Vec3, clamp01, lerp, norm, sub, basisFromDir } from './math.js';
import { POWERS, type PowerId } from './powers.js';
import { type CoatMat, INKS, coat, ink, shine } from './shade.js';
import { ball, blade, faceted, hull, merge, mirrored, moved, spike, tube } from './shapes.js';

const { sin, cos, PI } = Math;
const mtx = new T.Matrix4();
/** Put an object somewhere, facing the way of a basis. */
export function place(o: T.Object3D, p: Vec3, b: Basis) {
  mtx.set(b.right[0], b.up[0], -b.fwd[0], 0, b.right[1], b.up[1], -b.fwd[1], 0, b.right[2], b.up[2], -b.fwd[2], 0, 0, 0, 0, 1);
  o.quaternion.setFromRotationMatrix(mtx); o.position.set(...p);
}
const mesh = (g: T.BufferGeometry, m: T.Material, plain = false) => { const o = new T.Mesh(g, m); o.castShadow = true; o.userData.plain = plain; if (plain) o.castShadow = false; return o; };

// ── the hawk ──
export class HawkModel {
  readonly root = new T.Group();
  private wings: { arm: T.Group; hand: T.Group; side: number }[] = []; private tail = new T.Group(); private coats: CoatMat[] = [];
  private core: T.Mesh; private flames: T.Mesh[] = []; readonly ward: T.Mesh; private wardU = { a: { value: 0 }, t: { value: 0 } };
  constructor() {
    const paint = (c: Parameters<typeof coat>[0]) => { const m = coat(c); this.coats.push(m); return m; };
    const ivory = paint({ color: '#eadec6' }), teal = paint({ color: '#1f8f9e', rim: '#d8fbff' }), gold = paint({ color: '#f2b53a', metal: 1, rim: '#fff2c0' }), navy = paint({ color: '#23376f' });
    const long = paint({ color: '#e9dcc4', band: '#f2b53a', tip: '#e8483a' }), short = paint({ color: '#eadfca', band: '#1f8f9e', tip: '#167283' });
    const body = new T.Group(); this.root.add(body);
    body.add(mesh(hull([{ z: -6.1, w: 0.02, h: 0.02, y: 0.1 }, { z: -5.2, w: 0.62, h: 0.52, y: 0.22 }, { z: -4, w: 0.98, h: 0.85, y: 0.32 }, { z: -2.2, w: 1.28, h: 1.12, y: 0.2 }, { z: 0, w: 1.42, h: 1.12, y: 0.05 }, { z: 2.4, w: 1.05, h: 0.85, y: 0.08 }, { z: 4.6, w: 0.55, h: 0.5, y: 0.2 }, { z: 5.4, w: 0.3, h: 0.3, y: 0.25 }]), ivory));
    // a dark back with a gold keel line, so it reads from behind
    body.add(mesh(hull([{ z: -4.7, w: 0.05, h: 0.05, y: 0.95 }, { z: -3.4, w: 0.72, h: 0.42, y: 0.98 }, { z: -1, w: 1, h: 0.5, y: 0.92 }, { z: 2, w: 0.72, h: 0.42, y: 0.72 }, { z: 4.8, w: 0.2, h: 0.2, y: 0.55 }]), teal));
    body.add(mesh(merge([tube([[0, 1.42, -3.3], [0, 1.62, -1], [0, 1.35, 1.8], [0, 0.85, 4.6]], [0.06, 0.17, 0.15, 0.05], 14, 6), ...[-1, 1].map((s) => tube([[s * 0.4, 0.3, -5.6], [s * 1.12, 0.45, -3.2], [s * 1.5, 0.2, -0.4], [s * 1, 0.2, 2.8]], [0.05, 0.13, 0.16, 0.05], 14, 6))]), gold));
    // beak and eyes
    body.add(mesh(hull([{ z: -7.7, w: 0.03, h: 0.05, y: -0.52 }, { z: -7.2, w: 0.17, h: 0.24, y: -0.14 }, { z: -6.3, w: 0.36, h: 0.36, y: 0.12 }, { z: -5.1, w: 0.68, h: 0.56, y: 0.24 }, { z: -4.8, w: 0.6, h: 0.5, y: 0.24 }], 14), gold));
    body.add(mesh(merge([-1, 1].map((s) => ball(0.24, [s * 0.78, 0.55, -4.75], [0.6, 0.7, 1.3], 10))), shine('#7ff3ff', 2.2), true));
    for (const s of [-1, 1]) body.add(mesh(moved(blade(2.6, 0.8, 0.2), [s * 0.75, 0.9, -4.3], [0, -PI / 2 + s * 0.12, 0.25]), navy)); // brow feathers
    // the crystal that drives it, held in a gold ring
    body.add(mesh(moved(new T.TorusGeometry(0.62, 0.17, 8, 20), [0, 0.22, 5.35]), gold));
    this.core = mesh(moved(new T.OctahedronGeometry(0.5), [0, 0.22, 5.5], [0, 0, 0], [1, 1, 1.7]), shine('#59f0ff', 1.25), true); body.add(this.core);
    for (const [w, l, k] of [[0.4, 3.4, 0.9], [0.18, 2.4, 2]]) { const f = mesh(moved(new T.ConeGeometry(w, l, 12, 1, true), [0, 0, l / 2], [PI / 2, 0, 0]), new T.MeshBasicMaterial({ color: new T.Color('#4fe6ff').multiplyScalar(k), transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false, fog: false }), true); f.position.set(0, 0.22, 5.8); body.add(f); this.flames.push(f); }

    // a wing: an arm with short feathers, and a hand with long ones that folds back on its own
    const armG = tube([[0, 0, 0], [2.2, 0.3, -0.7], [4.1, 0.3, -0.9]], [0.55, 0.44, 0.32], 10, 10), handG = tube([[0, 0, 0], [1.6, 0.05, 0.1], [3, 0, 0.7]], [0.32, 0.22, 0.06], 8, 8);
    const armF = merge([...[0, 1, 2, 3, 4, 5].map((k) => moved(blade(3.7 - k * 0.08, 1.25, 0.16), [0.35 + k * 0.72, 0.02 + k * 0.045, 0.1 - k * 0.16], [0, -PI / 2 + 0.05 + k * 0.045, -0.02])), ...[0, 1, 2, 3, 4].map((k) => moved(blade(2, 1.1, 0.14), [0.6 + k * 0.78, 0.3 + k * 0.02, -0.1 - k * 0.14], [0, -PI / 2 + 0.08 + k * 0.05, -0.03]))]);
    const handF = merge([0, 1, 2, 3, 4, 5].map((k) => moved(blade(4.2 + sin(k / 5 * PI * 0.8) * 1.5, 1.05, 0.15, 0.05), [0.1 + k * 0.52, -k * 0.03, 0.05 + k * 0.07], [0, -PI / 2 + 0.24 + k * 0.19, 0])));
    const plate = hull([{ z: -1, w: 0.05, h: 0.04 }, { z: -0.6, w: 0.42, h: 0.2 }, { z: 0.6, w: 0.5, h: 0.22 }, { z: 1.4, w: 0.05, h: 0.05 }], 12), armGold = merge([moved(plate, [0.75, 0.42, -0.25], [0, 0.2, 0.1], 1.25), ball(0.42, [4.1, 0.3, -0.9], [1, 0.8, 1.1], 12)]);
    for (const side of [1, -1]) {
      const f = side > 0 ? (g: T.BufferGeometry) => g : mirrored, arm = new T.Group(), hand = new T.Group();
      arm.position.set(side * 1.15, 0.45, -0.7); hand.position.set(side * 4.1, 0.3, -0.9);
      arm.add(mesh(f(armG), teal), mesh(f(armF), short), mesh(f(armGold), gold), hand); hand.add(mesh(f(handG), teal), mesh(f(handF), long));
      this.root.add(arm); this.wings.push({ arm, hand, side });
    }
    this.tail.position.set(0, 0.35, 3.9);
    this.tail.add(mesh(merge([-2, -1, 0, 1, 2].map((k) => moved(blade(3.9 - Math.abs(k) * 0.35, 1.05, 0.15), [k * 0.16, -Math.abs(k) * 0.05, 0], [0, -PI / 2 + k * 0.2, 0]))), long)); this.root.add(this.tail);
    ink(this.root);

    this.ward = new T.Mesh(new T.IcosahedronGeometry(9.5, 5), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: this.wardU,
      vertexShader: 'varying vec3 n,v,o;void main(){o=position;n=normalMatrix*normal;vec4 m=modelViewMatrix*vec4(position,1.);v=-m.xyz;gl_Position=projectionMatrix*m;}',
      fragmentShader: `uniform float a,t;varying vec3 n,v,o;void main(){float f=1.-abs(dot(normalize(n),normalize(v)));vec3 q=abs(fract(o*.28+vec3(0.,t*.12,0.))-.5);float l=smoothstep(.45,.49,max(q.x,max(q.y,q.z)));gl_FragColor=vec4(vec3(.42,.34,.95)*(pow(f,4.)*.75+l*.12*f+.01)*a,1.);
#include <colorspace_fragment>
}` }));
    this.ward.visible = false; this.root.add(this.ward);
  }
  pose(h: Hawk, t: number, flash: number) {
    place(this.root, h.p, h.basis); this.root.scale.setScalar(0.78);
    const beat = sin(t * (5 + 3 * h.beat)) * (0.05 + 0.42 * h.beat), s = h.sweep, hurt = clamp01(flash);
    for (const w of this.wings) {
      // folds like a real one: the arm goes back a bit, the hand goes back a lot
      const roll = h.turn * w.side;
      w.arm.rotation.set(0.1 * h.beat, -w.side * (0.04 + 0.42 * s + Math.max(0, roll) * 0.1), w.side * (0.16 - 0.2 * s + beat - roll * 0.1));
      w.hand.rotation.set(0, -w.side * (0.02 + 0.72 * s), w.side * (-0.2 + 0.12 * s + sin(t * (5 + 3 * h.beat) - 0.9) * 0.34 * h.beat - h.lift * 0.12));
    }
    this.tail.rotation.set(-h.lift * 0.28 - 0.25 * h.beat, 0, -h.turn * 0.3); this.tail.scale.set(1 - 0.35 * s + 0.35 * h.beat, 1, 1);
    const k = 0.25 + h.speed / 165 * 0.75 + (h.boosting ? 1.5 : 0) + sin(t * 40) * 0.06;
    this.core.rotation.z = t * 2; this.flames.forEach((f, i) => f.scale.set(0.6 + k * 0.22, 0.6 + k * 0.22, k * (i ? 0.75 : 0.6)));
    for (const c of this.coats) c.userData.hurt.value = hurt * 0.75;
    this.ward.visible = h.ward > 0; this.wardU.a.value = 0.5 + 0.5 * h.ward / 60 + hurt; this.wardU.t.value = t;
  }
  tips(out: [T.Vector3, T.Vector3]) { this.wings.forEach((w, i) => w.hand.localToWorld(out[i].set(w.side * 3.6, 0, 3.4))); }
}

// ── foes ──
const dark = { shade: ['#4a2f86', '#ff4fa3', '#2c1a5e'], lancer: ['#8d2342', '#ffb03a', '#4c1236'], galleon: ['#6b3f4f', '#e0453f', '#35234f'], wyrm: ['#2f5f86', '#6ff7d0', '#1d2f66'] } as const;
const made = new Map<FoeKind, () => T.Group>();
/** Everything that holds still inside one foe is built once and shared. */
function foeParts(kind: FoeKind): T.Group {
  let build = made.get(kind);
  if (!build) {
    const [main, hot, deep] = dark[kind], P: [T.BufferGeometry, Parameters<typeof coat>[0] | 'glow' | 'eye', string?][] = [];
    if (kind === 'shade') {
      // half bat, half manta: a hooded body between two scalloped wings
      P.push([hull([{ z: -6.5, w: 0.05, h: 0.05, y: -0.3 }, { z: -5, w: 1.1, h: 0.75 }, { z: -2.5, w: 1.9, h: 1.25, y: 0.2 }, { z: 1, w: 1.5, h: 1, y: 0.2 }, { z: 5, w: 0.5, h: 0.4, y: 0.1 }, { z: 9.5, w: 0.05, h: 0.05, y: 0.4 }]), { color: main, rim: '#d9a6ff' }]);
      P.push([merge([-1, 1].flatMap((s) => [tube([[s * 1, 0.8, -4], [s * 1.9, 1.7, -4.9], [s * 1.7, 2.2, -6.9]], [0.42, 0.3, 0.03], 8, 7)])), { color: '#f0c7a0', metal: 0.7 }]);
      P.push([merge([-1, 1].map((s) => ball(0.42, [s * 0.95, 0.5, -4.7], [0.7, 0.6, 1.2], 8))), 'glow']);
      const w = merge([tube([[0, 0, 0], [4.2, 0.9, -1.8], [9.6, 0, 1.2]], [0.7, 0.45, 0.06], 12, 8), ...[0, 1, 2, 3].map((k) => moved(blade(7.8 - k * 1.1, 3.4 - k * 0.35, 0.2, 0.06), [0.8 + k * 1.9, 0.25 + 0.12 * k, -0.6 - k * 0.1], [0, -PI / 2 + 0.12 + k * 0.2, 0]))]);
      P.push([w, { color: deep, band: hot, tip: '#7a3fc0', rim: '#d9a6ff' }, 'wing']);
    } else if (kind === 'lancer') {
      // a hornet of a thing: long gold sting, swept red blades
      P.push([hull([{ z: -5, w: 0.3, h: 0.3 }, { z: -3.4, w: 1, h: 0.9 }, { z: -1, w: 1.25, h: 1.15, y: 0.15 }, { z: 1.6, w: 0.75, h: 0.7, y: 0.1 }, { z: 3.4, w: 1.05, h: 0.95 }, { z: 6.2, w: 0.45, h: 0.45, y: -0.3 }, { z: 7.6, w: 0.04, h: 0.04, y: -0.6 }]), { color: main, rim: '#ffc6a0' }]);
      P.push([merge([tube([[0, 0, -4.6], [0, 0, -10.6]], [0.3, 0.03], 4, 8), ...[2.9, 4.2, 5.4].map((z, k) => moved(new T.TorusGeometry(1 - k * 0.17, 0.13, 6, 18), [0, -k * 0.12, z]))]), { color: '#f2b53a', metal: 1 }]);
      P.push([merge([-1, 1].map((s) => ball(0.5, [s * 0.75, 0.4, -3.6], [0.8, 0.8, 1.2], 8))), 'glow']);
      P.push([merge([moved(blade(8.8, 2, 0.24, 0.12), [0.5, 0.5, -0.8], [0, -0.55, 0.12]), moved(blade(6.4, 1.6, 0.2, 0.1), [0.5, 0, 0.9], [0, -0.8, -0.18]), moved(blade(3, 1, 0.2), [0.2, 0.8, 1.4], [0, -1.2, 0.9])]), { color: deep, band: '#f2b53a', tip: '#ff5a3a', rim: '#ffc6a0' }, 'wing']);
    } else if (kind === 'galleon') {
      P.push([hull([{ z: -36, w: 0.4, h: 1, y: 5 }, { z: -28, w: 5, h: 6, y: 1.5, box: 0.8 }, { z: -12, w: 9, h: 8.4, box: 0.72 }, { z: 8, w: 9.6, h: 8.6, box: 0.7 }, { z: 22, w: 9, h: 8, y: 2, box: 0.6 }, { z: 32, w: 8, h: 6.4, y: 6, box: 0.45 }], 28), { color: main, rim: '#ffc0a8' }]);
      P.push([merge([moved(new T.BoxGeometry(14.5, 11.5, 0.8), [0, 6, 32]), moved(new T.BoxGeometry(13, 7, 13), [0, 14, 25.5]), moved(new T.BoxGeometry(11, 5, 9), [0, 9, -21]), ...[-8, 12].map((z, k) => tube([[0, 6, z], [0, 44 - k * 6, z]], [1, 0.35], 6, 8)), tube([[0, 6, -30], [0, 12, -52]], [0.8, 0.2], 5, 8)]), { color: '#4a2c45', rim: '#ffc0a8' }]);
      P.push([merge([...[-1, 1].flatMap((s) => [tube([[s * 0.5, 6.2, -35], [s * 6, 7.4, -26], [s * 9.4, 7.6, -8], [s * 9.8, 7.8, 10], [s * 7.6, 10, 26]], [0.4, 0.6, 0.6, 0.6, 0.5], 24, 6)]), ...[19, 25.5, 32].map((z) => moved(new T.BoxGeometry(14.2, 0.9, 0.9), [0, 17.8, z])), ...[1, 10.4].map((y) => moved(new T.BoxGeometry(15.4, 0.8, 1.2), [0, y, 32.3])), ball(2, [0, 13, -53], [0.8, 1.2, 1], 10)]), { color: '#f2b53a', metal: 1 }]);
      const sail = (w: number, h: number, y: number, z: number) => { const g = new T.PlaneGeometry(w, h, 12, 8), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / w * 2, v = p.getY(i) / h * 2; p.setZ(i, -(1 - u * u * 0.8) * (1 - v * v * 0.6) * w * 0.2); p.setX(i, p.getX(i) * (1 - (v + 1) * 0.09)); } g.computeVertexNormals(); return moved(g, [0, y, z]); };
      P.push([merge([sail(27, 17, 20, -9), sail(20, 12, 36, -9), sail(24, 15, 18, 11), sail(17, 10, 32, 11)]), { color: hot, side: T.DoubleSide, rim: '#ffd0b0' }]);
      P.push([merge([...[-1, 1].flatMap((s) => [ball(1.3, [s * 6.6, 20.5, 31.5], [1, 1.3, 1], 8), ...[2.4, 5.4].map((a) => moved(new T.BoxGeometry(1.8, 3.4, 0.3), [s * a, 5.8, 32.5])), moved(new T.BoxGeometry(1.6, 2.4, 0.3), [s * 3.2, 14, 32.1]), ...[-18, -8, 2, 12].map((z) => ball(0.9, [s * 9.2, 1, z], [0.5, 1, 1], 8))]), ...[-14, 2, 16].map((z, k) => moved(spike(1.3, 8 + k), [0, -7, z], [PI, 0, 0]))]), 'glow']);
    }
    const [mats, glow] = [P.map(([, c]) => (typeof c === 'string' ? null : c)), kind === 'galleon' ? '#ffb347' : hot];
    const geos = P.map(([g]) => g), inks = new Map<T.BufferGeometry, T.Mesh>();
    build = () => {
      const root = new T.Group(), coats: CoatMat[] = [], wings: T.Object3D[] = [];
      P.forEach(([, , tag], i) => {
        const c = mats[i], m = c ? coat(c) : shine(glow, 2.4); if (c) coats.push(m as CoatMat); else root.userData.glow = m;
        const put = (g: T.BufferGeometry, into: T.Object3D) => { const o = mesh(g, m, !c); if (c) { if (!inks.has(g)) inks.set(g, ink(new T.Group().add(new T.Mesh(g)), INKS.foe).children[0].children[0] as T.Mesh); const e = inks.get(g)!; const k = new T.Mesh(e.geometry, INKS.foe); k.userData.noShadow = true; o.add(k); } into.add(o); };
        if (tag === 'wing') for (const s of [1, -1]) { const w = new T.Group(); w.userData.side = s; put(s > 0 ? geos[i] : (both.get(geos[i]) ?? both.set(geos[i], mirrored(geos[i])).get(geos[i])!), w); w.position.set(s * 0.9, 0.3, 0); wings.push(w); root.add(w); }
        else put(geos[i], root);
      });
      Object.assign(root.userData, { coats, wings }); return root;
    };
    made.set(kind, build);
  }
  return build();
}
const both = new Map<T.BufferGeometry, T.BufferGeometry>();

/** The wyrm: a head and a string of joints that follow it. */
function wyrmParts(): T.Group {
  const [main, hot, deep] = dark.wyrm, root = new T.Group(), coats: CoatMat[] = [], joints: T.Object3D[] = [], paint = (c: Parameters<typeof coat>[0]) => { const m = coat(c); coats.push(m); return m; };
  const skin = paint({ color: main, rim: '#c6fff0' }), belly = paint({ color: '#cfe9d2' }), fin = paint({ color: deep, band: '#6ff7d0', tip: '#38b8a8', rim: '#c6fff0' }), gold = paint({ color: '#f2b53a', metal: 1 }), glow = shine(hot, 2.6);
  const head = new T.Group();
  head.add(mesh(hull([{ z: -17, w: 1.2, h: 0.8, y: -0.4 }, { z: -14, w: 2.8, h: 1.8, y: 0.2 }, { z: -8, w: 4.2, h: 3, y: 1.2 }, { z: -2, w: 6, h: 4.8, y: 1.4 }, { z: 4, w: 5.6, h: 5 }, { z: 8, w: 4.6, h: 4.4 }]), skin));
  head.add(mesh(hull([{ z: -15.5, w: 0.9, h: 0.5, y: -4 }, { z: -9, w: 3, h: 1.1, y: -4 }, { z: -1, w: 4.4, h: 1.8, y: -3 }, { z: 4, w: 3, h: 1.4, y: -2.4 }]), belly));
  head.add(mesh(merge([-1, 1].flatMap((s) => [tube([[s * 3, 4.6, -1], [s * 6, 8.5, 5], [s * 5.6, 10, 14], [s * 8, 13.5, 20]], [1.2, 0.9, 0.6, 0.05], 14, 8), tube([[s * 2, 0.4, -15], [s * 6, 1.5, -13], [s * 9, -1, -4], [s * 13, 1, 5]], [0.35, 0.28, 0.2, 0.03], 14, 6)])), gold));
  head.add(mesh(merge([-1, 1].flatMap((s) => [0, 1, 2].map((k) => moved(blade(11 - k * 2, 3.6, 0.4), [s * 3.6, 2.4 - k * 2.2, 3], [0, -PI / 2 + s * (0.75 - k * 0.1), 0.2 - k * 0.2])))), fin));
  head.add(mesh(merge([-1, 1].map((s) => ball(1, [s * 3.9, 2.7, -8], [0.6, 0.7, 1.2], 10))), glow, true));
  ink(head, INKS.foe); joints.push(head);
  const seg = hull([{ z: -8, w: 4, h: 3.8 }, { z: -4, w: 4.9, h: 4.6 }, { z: 3, w: 4.6, h: 4.3 }, { z: 8, w: 3.8, h: 3.5 }], 18), under = hull([{ z: -7, w: 2.6, h: 1.2, y: -3.4 }, { z: 0, w: 3.2, h: 1.5, y: -3.6 }, { z: 7, w: 2.6, h: 1.2, y: -3.1 }], 14);
  const back = merge([moved(blade(9, 5, 0.4), [0, 3.4, -2], [0, -PI / 2, 0.75]), ...[-1, 1].map((s) => moved(blade(6.5, 3, 0.3), [s * 4, 0.4, -1], [0, -PI / 2 + s * 0.9, 0.1]))]), gem = merge([-1, 1].map((s) => ball(0.8, [s * 4.6, 1.4, -3], [0.5, 1, 1.4], 8)));
  for (let i = 1; i < WYRM.parts; i++) {
    const g = new T.Group(), k = 0.75 + 0.35 * sin(Math.min(1, i / 5) * PI / 2) - Math.pow(i / WYRM.parts, 2) * 0.72;
    g.add(mesh(seg, skin), mesh(under, belly), mesh(back, fin), mesh(gem, glow, true)); g.scale.set(k, k, 1); ink(g, INKS.foe); joints.push(g);
  }
  const end = new T.Group(); end.add(mesh(merge([-1, 0, 1].map((s) => moved(blade(20 - Math.abs(s) * 5, 6, 0.5), [0, 0, 0], [0, -PI / 2 + s * 0.4, 0]))), fin)); ink(end, INKS.foe); joints[WYRM.parts - 1].add(end); end.position.z = 5;
  root.add(...joints); Object.assign(root.userData, { coats, joints, glow, wings: [] }); return root;
}

/** There is never more than one wyrm, so its model is built once and kept. */
let wyrm: T.Group | null = null;
export const foeModel = (kind: FoeKind) => (kind === 'wyrm' ? (wyrm ??= wyrmParts()) : foeParts(kind));
export function dropFoe(o: T.Group) { if (o !== wyrm) for (const m of [...(o.userData.coats as T.Material[]), o.userData.glow as T.Material]) m.dispose(); }
const GLOW: Record<FoeKind, T.Color> = { shade: new T.Color('#ff4fa3'), lancer: new T.Color('#ffb03a'), galleon: new T.Color('#ffb347'), wyrm: new T.Color('#6ff7d0') };
export function poseFoe(o: T.Group, f: Foe, t: number) {
  const { coats, wings, joints, glow } = o.userData as { coats: CoatMat[]; wings: T.Object3D[]; joints?: T.Object3D[]; glow: T.MeshBasicMaterial };
  for (const c of coats) c.userData.hurt.value = f.hurt * 0.8;
  // the glow swells before a shot: that is your warning
  const tell = Math.max(f.tell, f.lock); glow.color.copy(GLOW[f.kind]).multiplyScalar(2 + tell * 9); if (tell > 0.05) glow.color.lerp(new T.Color(9, 6, 6), tell * 0.6);
  if (joints) {
    joints.forEach((j, i) => { const a = f.trail[Math.max(0, i - 1)], b = f.trail[Math.min(f.trail.length - 1, i + 1)]; place(j, f.trail[i], basisFromDir(i ? norm(sub(a, b)) : f.dir, sin(t * 2 - i * 0.4) * 0.25)); });
    return;
  }
  place(o, f.p, f.basis);
  if (f.kind === 'galleon') { o.position.y += sin(t * 0.8 + f.id) * 2; o.rotateZ(sin(t * 0.6 + f.id) * 0.04); return; }
  const rate = f.kind === 'shade' ? 5.5 : 16, wide = f.kind === 'shade' ? 0.42 : 0.12, bias = f.kind === 'shade' ? 0.1 : 0.05;
  for (const w of wings) { const s = w.userData.side as number; w.rotation.z = s * (bias + sin(t * rate + f.id * 2) * wide); w.rotation.y = -s * (f.mood === 'break' ? 0.22 : 0); }
}

// ── relics ──
/** A gem with its sign inside, two gold rings turning round it, and a beam so you can find it. */
export function relicModel(k: PowerId) {
  const P = POWERS[k], root = new T.Group(), col = new T.Color(P.color), cv = document.createElement('canvas'); cv.width = cv.height = 192; const x = cv.getContext('2d')!;
  x.scale(4, 4); x.lineJoin = 'round'; const path = new Path2D(P.icon); x.translate(4, 4); x.scale(5 / 6, 5 / 6); x.lineWidth = 6; x.strokeStyle = '#2a2350'; x.stroke(path); x.fillStyle = '#fff'; x.fill(path);
  const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
  const icon = new T.Sprite(new T.SpriteMaterial({ map: tex, fog: false, depthWrite: false })); icon.scale.setScalar(8.5); icon.renderOrder = 4;
  const gem = new T.Mesh(faceted(new T.IcosahedronGeometry(6.6, 1)), new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: col } }, vertexShader: 'varying vec3 n,v;void main(){n=normalMatrix*normal;vec4 m=modelViewMatrix*vec4(position,1.);v=-m.xyz;gl_Position=projectionMatrix*m;}', fragmentShader: `uniform vec3 c;varying vec3 n,v;void main(){vec3 q=normalize(n);float f=1.-max(0.,dot(q,normalize(v))),s=step(.55,q.y*.7+q.x*.4);gl_FragColor=vec4(c*(.75+1.5*smoothstep(.45,.9,f))+s*.35,.42+.5*f);
#include <colorspace_fragment>
}` })); gem.renderOrder = 3;
  const gold = coat({ color: '#f2b53a', metal: 1 }), rings = [8.6, 9.8].map((r) => new T.Mesh(new T.TorusGeometry(r, 0.34, 8, 48), gold));
  const beam = new T.Mesh(new T.CylinderGeometry(1.1, 1.1, 260, 10, 1, true), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { c: { value: col } }, vertexShader: 'varying float k;void main(){k=position.y/130.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 c;varying float k;void main(){gl_FragColor=vec4(c*.20*pow(1.-abs(k),2.),1.);}' }));
  root.add(gem, icon, ...rings, beam); root.userData = { gem, rings, tex }; return root;
}
export function poseRelic(o: T.Group, t: number, age: number, life: number) {
  const { gem, rings } = o.userData as { gem: T.Mesh; rings: T.Mesh[] };
  gem.rotation.set(t * 0.4, t * 0.7, 0); rings[0].rotation.set(t * 0.9, t * 0.5, 0); rings[1].rotation.set(-t * 0.6, 0.6, t * 0.8);
  const grow = clamp01(age * 2.5); o.scale.setScalar(grow * (1 + 0.25 * sin(grow * PI)) * (life < 6 ? lerp(0.8, 1, 0.5 + 0.5 * sin(t * 12)) : 1));
}

/** A racing ring: gold with four gems. */
export function ringModel(r: number) {
  const root = new T.Group(), gold = mesh(merge([new T.TorusGeometry(r, 0.8, 10, 56), new T.TorusGeometry(r + 1.9, 0.3, 6, 56), ...[0, 1, 2, 3].map((k) => moved(hull([{ z: -1.4, w: 0.6, h: 0.6 }, { z: 0, w: 1.6, h: 1.6 }, { z: 1.4, w: 0.6, h: 0.6 }], 8), [cos(k * PI / 2) * (r + 1), sin(k * PI / 2) * (r + 1), 0]))]), coat({ color: '#f2b53a', metal: 1, rim: '#fff2c0' }));
  root.add(gold); ink(root);
  const gems = mesh(merge([0, 1, 2, 3].map((k) => ball(0.95, [cos(k * PI / 2) * (r + 1), sin(k * PI / 2) * (r + 1), 0], [1, 1, 1.8], 10))), shine('#54efb0', 2.4), true); root.add(gems);
  const film = new T.Mesh(new T.CircleGeometry(r, 48), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { a: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float a;varying vec2 u;void main(){float d=length(u);gl_FragColor=vec4(vec3(.35,1.,.7)*(pow(d,7.)*.22+.012)*a,1.);}' }));
  root.add(film); root.userData = { film }; return root;
}
