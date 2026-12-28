// Sparks, smoke, shots, lightning, and the ribbons off the wing tips.
import * as T from 'three';
import type { Shot } from './game.js';
import { type Vec3, clamp01, dist, norm, ss, sub } from './math.js';
import { U } from './shade.js';
import { jag } from './shapes.js';

const { min, max, random } = Math;
/** 0 star, 1 smoke, 2 ring, 3 flash, 4 soft glow, 5 feather */
type Shape = 0 | 1 | 2 | 3 | 4 | 5;
interface Bit { p: Vec3; v: Vec3; g: number; drag: number; size: number; grow: number; age: number; life: number; turn: number; spin: number; shape: Shape; c: T.Color }
const MOST = 700, rr = (a: number, b: number) => a + (b - a) * random();
const away = (s: number): Vec3 => { const v = norm([rr(-1, 1), rr(-1, 1), rr(-1, 1)]); return [v[0] * s, v[1] * s, v[2] * s]; };
const X = new T.Vector3(0, 0, 1);

/** Long glowing slugs, all drawn at once: a hot core in a colored edge. */
class Slugs {
  readonly mesh: T.InstancedMesh; private n = 0; private m = new T.Matrix4(); private q = new T.Quaternion(); private d = new T.Vector3(); private c = new T.Color();
  constructor(g: T.BufferGeometry, private most: number, core: number) {
    this.mesh = new T.InstancedMesh(g, new T.ShaderMaterial({ uniforms: { core: { value: core } }, vertexShader: 'varying vec3 n,v,c;void main(){c=instanceColor;vec4 m=modelViewMatrix*instanceMatrix*vec4(position,1.);n=normalMatrix*(mat3(instanceMatrix)*normal);v=-m.xyz;gl_Position=projectionMatrix*m;}', fragmentShader: `uniform float core;varying vec3 n,v,c;void main(){float f=max(0.,dot(normalize(n),normalize(v)));gl_FragColor=vec4(mix(c,vec3(2.6),smoothstep(core,core+.12,f)),1.);
#include <colorspace_fragment>
}` }), most);
    this.mesh.setColorAt(0, this.c); this.mesh.frustumCulled = false; this.mesh.count = 0;
  }
  clear() { this.n = 0; }
  add(p: Vec3, dir: Vec3, wide: number, long: number, color: T.Color) {
    if (this.n >= this.most) return;
    this.q.setFromUnitVectors(X, this.d.set(...dir)); this.m.makeRotationFromQuaternion(this.q).scale(this.d.set(wide, wide, long)).setPosition(...p);
    this.mesh.setMatrixAt(this.n, this.m); this.mesh.setColorAt(this.n++, color);
  }
  done() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true; }
}

export class Ribbon {
  readonly mesh: T.Mesh; private pts: Vec3[] = []; private g = new T.BufferGeometry(); private u;
  constructor(color: string, width: number, private n = 34) {
    const N = n * 2, I: number[] = [], side = new Float32Array(N), k = new Float32Array(N); this.u = { ...U, c: { value: new T.Color(color) }, w: { value: width }, a: { value: 1 } };
    for (let i = 0; i < n; i++) { side[i * 2] = -1; side[i * 2 + 1] = 1; k[i * 2] = k[i * 2 + 1] = i / (n - 1); if (i) { const q = i * 2; I.push(q - 2, q - 1, q, q, q - 1, q + 1); } }
    this.g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3), 3)); this.g.setAttribute('next', new T.BufferAttribute(new Float32Array(N * 3), 3)); this.g.setAttribute('side', new T.BufferAttribute(side, 1)); this.g.setAttribute('k', new T.BufferAttribute(k, 1)); this.g.setIndex(I);
    this.mesh = new T.Mesh(this.g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: this.u, vertexShader: 'uniform float w;attribute vec3 next;attribute float side,k;varying float vk,e;void main(){vec3 d=next-position,v=cameraPosition-position,s=cross(d,v);float l=length(s);s=l>1e-5?s/l:vec3(0.,1.,0.);vk=k;e=side;gl_Position=projectionMatrix*viewMatrix*vec4(position+s*side*w*(1.-k*.7),1.);}', fragmentShader: `uniform vec3 c;uniform float a;varying float vk,e;void main(){gl_FragColor=vec4(c,a*(1.-smoothstep(.5,1.,abs(e)))*(1.-vk)*smoothstep(0.,.06,vk)*.8);
#include <colorspace_fragment>
}` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }
  clear() { this.pts = []; }
  tick(p: Vec3, a: number) {
    if (this.pts[0] && dist(this.pts[0], p) > 60) this.pts = [];
    this.pts.unshift(p); if (this.pts.length > this.n) this.pts.pop(); this.u.a.value = a;
    const P = this.g.attributes.position as T.BufferAttribute, Q = this.g.attributes.next as T.BufferAttribute, L = this.pts, z = L.length - 1;
    for (let i = 0; i < this.n; i++) { const b = L[min(i, z)], c = i >= z ? L[max(0, z - 1)] : L[i + 1], s = i >= z ? -1 : 1; for (const k of [0, 1]) { P.setXYZ(i * 2 + k, ...b); Q.setXYZ(i * 2 + k, b[0] + (c[0] - b[0]) * s, b[1] + (c[1] - b[1]) * s, b[2] + (c[2] - b[2]) * s); } }
    P.needsUpdate = Q.needsUpdate = true;
  }
}

export class Fx {
  private bits: Bit[] = []; private g = new T.InstancedBufferGeometry(); private slugs: Slugs; private orbs: Slugs; private zaps: { pts: Vec3[]; age: number }[] = []; private puff = new Map<number, number>();
  readonly tips = [new Ribbon('#ffffff', 0.13), new Ribbon('#ffffff', 0.13)];
  private col = { bolt: new T.Color('#ffb52e').multiplyScalar(2), ember: new T.Color('#ff5a1f').multiplyScalar(2.4), storm: new T.Color('#36c6ff').multiplyScalar(2.4), feather: new T.Color('#4ff0ff').multiplyScalar(2), orb: new T.Color('#ff2f86').multiplyScalar(1.7), seeker: new T.Color('#ff3a1f').multiplyScalar(2.4), zap: new T.Color('#7fdcff').multiplyScalar(2.6) };
  constructor(scene: T.Scene) {
    const g = this.g; g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [n, k] of [['at', 4], ['c', 4], ['s', 2]] as const) g.setAttribute(n, new T.InstancedBufferAttribute(new Float32Array(MOST * k), k)); g.instanceCount = 0;
    const m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 at,c;attribute vec2 s;varying vec2 u;varying vec4 vc;varying float k;void main(){u=position.xy;vc=c;k=s.x;vec4 m=viewMatrix*vec4(at.xyz,1.);float a=s.y;m.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*u*at.w;gl_Position=projectionMatrix*m;}',
      fragmentShader: `varying vec2 u;varying vec4 vc;varying float k;
#define SPIKE(n) (1.-abs(fract(a*n/6.28318+.25)*2.-1.))
void main(){float r=length(u),a=atan(u.y,u.x),d,add=1.;vec3 c=vc.rgb;
 if(k<.5)d=r-mix(.22,.98,pow(SPIKE(4.),2.6));
 else if(k<1.5){d=r-(.72+.10*abs(sin(a*2.5))+.05*sin(a*7.));add=0.;c*=u.x*.5+u.y*.8>-.10?1.:.72;}
 else if(k<2.5)d=abs(r-.86)-.10*vc.a;
 else if(k<3.5)d=r-mix(.40,.97,pow(SPIKE(11.),1.4));
 else if(k<4.5){float q=pow(max(0.,1.-r),2.2)*vc.a;gl_FragColor=vec4(c*q,0.);return;}
 else{d=abs(u.y)-.24*(1.-u.x*u.x*.96);add=0.;c*=abs(u.y)<.03?.6:1.;}
 float f=max(fwidth(r),.002),q=(1.-smoothstep(-f,f,d))*vc.a;if(q<.004)discard;gl_FragColor=vec4(c*q,q*(1.-add*.65));
#include <colorspace_fragment>
}` })); m.frustumCulled = false; m.renderOrder = 6;
    this.slugs = new Slugs(new T.SphereGeometry(1, 10, 8), 700, 0.55); this.orbs = new Slugs(new T.SphereGeometry(1, 18, 12), 200, 0.72);
    scene.add(m, this.slugs.mesh, this.orbs.mesh, ...this.tips.map((r) => r.mesh));
  }
  private add(b: Partial<Omit<Bit, 'c'>> & { p: Vec3; shape: Shape; size: number; life: number }, c: string, k = 1) {
    if (this.bits.length < MOST) this.bits.push({ v: [0, 0, 0], g: 0, drag: 0, grow: 0, age: 0, turn: rr(0, 6), spin: 0, ...b, p: [...b.p], c: new T.Color(c).multiplyScalar(k) });
  }
  hit(p: Vec3, c = '#ffd76b') {
    this.add({ p, shape: 3, size: 1.4, grow: 9, life: 0.12 }, '#fff4d0', 2);
    for (let i = 0; i < 4; i++) this.add({ p, v: away(rr(20, 50)), drag: 3, shape: 0, size: rr(0.8, 1.7), life: rr(0.2, 0.4), spin: rr(-9, 9) }, c, 2);
  }
  muzzle(p: Vec3) { this.add({ p, shape: 4, size: 1.4, life: 0.07 }, '#ffd76b', 1.6); }
  burst(p: Vec3, big = 1) {
    this.add({ p, shape: 3, size: 4 * big, grow: 38 * big, life: 0.2 }, '#fff0c0', 2.2); this.add({ p, shape: 2, size: 4 * big, grow: 80 * big, life: 0.35, turn: 0 }, '#ffb35a', 1.6); this.add({ p, shape: 4, size: 12 * big, life: 0.4 }, '#ff7a2e', 1.4);
    for (let i = 0; i < 7; i++) this.add({ p, v: away(rr(8, 34) * big), drag: 2.4, g: -4, shape: 1, size: rr(2, 4) * big, grow: 7 * big, life: rr(0.5, 1), spin: rr(-1, 1) }, i % 2 ? '#ff9a4d' : '#7d5fa8', 1);
  }
  /** A foe breaks up: flash, colored smoke, sparks, and a scatter of feathers. */
  kill(p: Vec3, c: string, dark: string, big: number) {
    this.burst(p, 1.7 * big); this.add({ p, shape: 2, size: 8, grow: 190 * big, life: 0.55, turn: 0 }, c, 1.6);
    for (let i = 0; i < 16; i++) this.add({ p, v: away(rr(14, 60) * big), drag: 1.8, g: -3, shape: 1, size: rr(3, 6.5) * big, grow: 9 * big, life: rr(0.7, 1.7), spin: rr(-1, 1) }, i % 3 ? dark : c, 1);
    for (let i = 0; i < 18; i++) this.add({ p, v: away(rr(40, 130) * big), drag: 1.5, g: 22, shape: 0, size: rr(1.4, 3.6), life: rr(0.5, 1.2), spin: rr(-9, 9) }, i % 2 ? c : '#fff0c0', 2.2);
    for (let i = 0; i < 12; i++) this.add({ p, v: away(rr(15, 55) * big), drag: 1.6, g: 7, shape: 5, size: rr(2, 3.6), life: rr(1.4, 2.8), spin: rr(-3, 3) }, dark, 1.25);
  }
  taken(p: Vec3, c: string) {
    this.add({ p, shape: 2, size: 5, grow: 90, life: 0.5, turn: 0 }, c, 2); this.add({ p, shape: 4, size: 18, life: 0.45 }, c, 1.6);
    for (let i = 0; i < 24; i++) this.add({ p, v: away(rr(20, 75)), drag: 2.2, shape: 0, size: rr(1, 2.6), life: rr(0.5, 1), spin: rr(-6, 6) }, i % 3 ? c : '#ffffff', 2);
  }
  nova(p: Vec3) {
    for (const [k, l] of [[900, 0.7], [620, 0.85], [380, 1]]) this.add({ p, shape: 2, size: 12, grow: k, life: l, turn: 0 }, k > 700 ? '#fff6d0' : '#7fe8ff', 2); this.add({ p, shape: 4, size: 100, life: 0.6 }, '#fff0c0', 1.6);
    for (let i = 0; i < 60; i++) this.add({ p, v: away(rr(120, 420)), drag: 1.4, shape: 0, size: rr(2, 6), life: rr(0.6, 1.3), spin: rr(-6, 6) }, i % 2 ? '#7fe8ff' : '#fff0c0', 2.2);
  }
  zap(a: Vec3, b: Vec3) { this.zaps.push({ pts: jag(a, b, 9, 9), age: 0 }); this.hit(b, '#7fdcff'); }
  smoke(p: Vec3, hurt: number) { if (random() < hurt) this.add({ p, v: away(3), drag: 1, g: -4, shape: 1, size: 1, grow: 4, life: rr(0.6, 1.1) }, random() < 0.3 ? '#ff8a4d' : '#6a5a90'); }
  flare(p: Vec3, c: string, size: number, k = 1.4) { this.add({ p, shape: 4, size, life: 0.05 }, c, k); }

  tick(dt: number, shots: Shot[], look: 'bolt' | 'ember' | 'storm') {
    const A = this.g.attributes, at = A.at as T.BufferAttribute, c = A.c as T.BufferAttribute, s = A.s as T.BufferAttribute; let n = 0;
    this.slugs.clear(); this.orbs.clear();
    for (const q of shots) {
      const d = norm(q.v);
      if (q.kind === 'bolt') this.slugs.add(q.p, d, 0.42, 5.2, this.col[look]);
      else if (q.kind === 'feather') this.slugs.add(q.p, d, 0.8, 4.2, this.col.feather);
      else if (q.kind === 'orb') this.orbs.add(q.p, d, 1.9, 2.5, this.col.orb);
      else this.orbs.add(q.p, d, 2, 4.4, this.col.seeker);
      if (dt && (q.kind === 'feather' || q.kind === 'seeker')) {
        const w = (this.puff.get(q.id) ?? 0) - dt; if (w <= 0) this.add({ p: q.p, v: away(2), shape: 1, size: 0.9, grow: q.kind === 'seeker' ? 5 : 3, life: 0.9 }, q.kind === 'seeker' ? '#ff9a7a' : '#d8fbff'); this.puff.set(q.id, w <= 0 ? 0.022 : w);
        this.add({ p: q.p, shape: 4, size: q.kind === 'seeker' ? 6 : 3.5, life: 0.03 }, q.kind === 'seeker' ? '#ff5a2e' : '#4ff0ff', 1.2);
      }
    }
    if (this.puff.size > 60) this.puff.clear();
    this.zaps = this.zaps.filter((z) => (z.age += dt) < 0.16);
    for (const z of this.zaps) for (let i = 1; i < z.pts.length; i++) { const a = z.pts[i - 1], b = z.pts[i]; this.slugs.add([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], norm(sub(b, a)), 0.5 * (1 - z.age / 0.16) + 0.1, dist(a, b) * 0.56, this.col.zap); }
    this.slugs.done(); this.orbs.done();

    this.bits = this.bits.filter((b) => (b.age += dt) < b.life);
    for (const b of this.bits) {
      const k = b.age / b.life, d = Math.exp(-b.drag * dt); b.v = [b.v[0] * d, b.v[1] * d - b.g * dt, b.v[2] * d]; b.p = [b.p[0] + b.v[0] * dt, b.p[1] + b.v[1] * dt, b.p[2] + b.v[2] * dt]; b.turn += b.spin * dt;
      const size = (b.size + b.grow * b.life * (1 - (1 - clamp01(k)) ** 3) / 3) * (b.shape === 0 || b.shape === 5 ? ss(1, 0.6, k) : b.shape === 1 ? ss(1, 0.35, k) * 0.7 + 0.3 : 1);
      at.setXYZW(n, ...b.p, size); c.setXYZW(n, b.c.r, b.c.g, b.c.b, b.shape === 1 ? 0.92 * ss(1, 0.55, k) : b.shape === 0 || b.shape === 5 ? 1 : min(1, 1.8 * (1 - k))); s.setXY(n++, b.shape, b.turn);
    }
    this.g.instanceCount = n; if (n) at.needsUpdate = c.needsUpdate = s.needsUpdate = true;
  }
  clear() { this.bits = []; this.zaps = []; for (const r of this.tips) r.clear(); }
}
