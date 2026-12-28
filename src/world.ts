// The sky, the sea of clouds, the isles, and everything that grows or stands on them.
import * as T from 'three';
import { ARCHES, ISLES, LAKE, TOWERS, bottomAt, outflow, rim, topAt } from './isles.js';
import { type Vec3, fbm, lerp, rng, ss } from './math.js';
import { INKS, NOISE, U, coat, ink, shine } from './shade.js';
import { ball, faceted, hull, merge, moved, spike, tube, turned } from './shapes.js';

const { sin, cos, PI, min, max, hypot, sqrt } = Math;
const V = (x: number, y: number, z: number) => new T.Vector3(x, y, z);

interface Look { a: string; b: string; dry: string; rock: string; rock2: string; leaf: string[]; roof: string }
/** Four kinds of isle: spring green, teal and rose, violet heath, and amber. */
const LOOKS: Look[] = [
  { a: '#5cb653', b: '#2f8f5c', dry: '#cddb62', rock: '#c9a7b8', rock2: '#8b6f9f', leaf: ['#ffc53d', '#ffdf70', '#f0902f'], roof: '#1f8f9e' },
  { a: '#45bd98', b: '#22898a', dry: '#a6e58c', rock: '#cdb0a8', rock2: '#8d739a', leaf: ['#ff86b4', '#ffb2cf', '#e4558f'], roof: '#d6455f' },
  { a: '#9c84e6', b: '#6a55c2', dry: '#e39fe0', rock: '#a9a3cf', rock2: '#6c65a6', leaf: ['#35c4ad', '#8be0a2', '#1f94a0'], roof: '#f0902f' },
  { a: '#e9b04c', b: '#c97b3d', dry: '#f9dc80', rock: '#d99a86', rock2: '#9c5f78', leaf: ['#ec4f3c', '#ff8d4d', '#c42d5c'], roof: '#5a4fc0' },
];
const srgb = (h: string) => new T.Color(h);

/** A tree crown: leaf cards scattered over rounded blobs (middle, radius, half height), lit as one soft shape. From Ygg Golf. */
type Blob = [number, number, number, number, number];
function crown(blobs: Blob[], n: number, size: number, seed: number) {
  const r = rng(seed), rr = (a: number, b: number) => a + (b - a) * r(), P: number[] = [], N: number[] = [], K: number[] = [], C: number[] = [], M: number[] = [], I: number[] = [], q = new T.Quaternion();
  const lo = min(...blobs.map((b) => b[1] - b[4])), hi = max(...blobs.map((b) => b[1] + b[4])), vol = blobs.reduce((s, b) => s + b[3] * b[4], 0);
  for (const b of blobs) for (let i = 0; i < n * b[3] * b[4] / vol; i++) {
    const d = V(rr(-1, 1), rr(-1, 1), rr(-1, 1)).normalize(), k = rr(0.74, 1.02), c = V(b[0] + d.x * b[3] * k, b[1] + d.y * b[4] * k, b[2] + d.z * b[3] * k);
    if (blobs.some((o) => o !== b && ((c.x - o[0]) / o[3]) ** 2 + ((c.y - o[1]) / o[4]) ** 2 + ((c.z - o[2]) / o[3]) ** 2 < 0.45)) continue;
    q.setFromEuler(new T.Euler(rr(0, 6), rr(0, 6), rr(0, 6)));
    const s = size * rr(0.75, 1.25), nn = V(d.x, d.y * 0.9 + 0.35, d.z).normalize(), h = (c.y - lo) / (hi - lo), v = 0.6 + 0.55 * h * (0.6 + 0.4 * k) + rr(-0.05, 0.05), o = P.length / 3;
    for (const [a, e] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const w = V(a * s, e * s, 0).applyQuaternion(q).add(c); P.push(w.x, w.y, w.z); N.push(nn.x, nn.y, nn.z); K.push((a + 1) / 2, (e + 1) / 2); C.push(v * 1.04, v, v * 0.94); M.push(c.x, c.y, c.z); }
    I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new T.BufferGeometry();
  for (const [k, a, z] of [['position', P, 3], ['normal', N, 3], ['uv', K, 2], ['color', C, 3], ['mid', M, 3]] as const) g.setAttribute(k, new T.Float32BufferAttribute(a, z));
  g.setIndex(I); return g;
}
function leafTexture() {
  const c = document.createElement('canvas'), r = rng(9), rr = (a: number, b: number) => a + (b - a) * r(); c.width = c.height = 256; const x = c.getContext('2d')!;
  for (let i = 0; i < 46; i++) { const a = r() * 2 * PI, q = sqrt(r()) * 92, g = rr(185, 255) | 0; x.save(); x.translate(128 + cos(a) * q, 128 + sin(a) * q); x.rotate(a + rr(-0.9, 0.9)); x.fillStyle = `rgb(${g},${g},${g})`; x.beginPath(); x.ellipse(0, 0, rr(17, 27), rr(7, 11), 0, 0, 7); x.fill(); x.restore(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
const FACING = 'gl_FrontFacing ? 1.0 : - 1.0';
const oneSided = (f: string) => f.replace('#include <normal_fragment_begin>', T.ShaderChunk.normal_fragment_begin.replace(FACING, '1.0'));
const SWAY = 'float ph=instanceMatrix[3].x*.7+position.x*.3+position.z*.3;transformed.xz+=.012*sin(t*1.5+ph)*max(position.y,0.);';

const CLOUD = `float cloudH(vec2 p,float t){p=p*.0013+t*vec2(.004,.002);p+=.35*vec2(vn(p*1.7),vn(p*1.7+9.));float a=fbm(p),b=1.-abs(2.*fbm(p*2.6+7.)-1.);return a*.8+b*b*.42;}`;

export class World {
  readonly scene = new T.Scene();
  readonly sun = new T.DirectionalLight('#fff0d0', 0.92 * PI);
  private far = new T.DirectionalLight('#fff0d0', 0.92 * PI);
  private clouds!: T.Mesh; private sky!: T.Mesh; private leaf = leafTexture(); private motes!: T.Points; private streaks!: T.LineSegments;
  private wind = { vel: { value: V(0, 0, 0) }, on: { value: 0 }, cam: { value: V(0, 0, 0) } };

  constructor() {
    const S = this.scene; S.fog = new T.Fog(U.fog.value, 500, 3600); S.fog.color = U.fog.value;
    S.add(new T.HemisphereLight('#cfe4ff', '#b795dc', 0.56 * PI), this.sun, this.sun.target, this.far, this.far.target);
    const near = this.sun.shadow, all = this.far.shadow; this.sun.castShadow = this.far.castShadow = true;
    near.mapSize.set(2048, 2048); near.bias = -0.0004; near.normalBias = 0.3; Object.assign(near.camera, { left: -170, right: 170, top: 170, bottom: -170, near: 1, far: 1200 });
    all.mapSize.set(4096, 4096); all.bias = -0.0008; all.normalBias = 2.2; all.autoUpdate = false; Object.assign(all.camera, { left: -2100, right: 2100, top: 2100, bottom: -2100, near: 1, far: 6200 });
    this.far.position.copy(U.sun.value).multiplyScalar(3000);
    this.makeSky(); this.makeClouds(); this.makeIsles(); this.makeTrees(); this.makeTree(); this.makeLandmarks(); this.makeWater(); this.makeAir();
    all.needsUpdate = true;
  }
  private solid<M extends T.Object3D>(o: M) { o.traverse((m) => { m.castShadow = !m.userData.noShadow && !m.userData.plain; m.receiveShadow = true; }); this.scene.add(o); return o; }

  private makeSky() {
    this.sky = new T.Mesh(new T.SphereGeometry(5200, 48, 32), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: U,
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform vec3 sky0,sky1,sky2,sun;uniform float t;varying vec3 d;${NOISE}
// a round world hung in the sky: lit from the sun's side, with bands across it
vec4 world(vec3 r,vec3 at,float size,vec3 lit,vec3 dim,float bands){vec3 x=normalize(cross(at,vec3(.2,1.,.1))),y=cross(x,at);vec2 q=vec2(dot(r,x),dot(r,y))/size;float m=length(q);if(dot(r,at)<0.||m>1.02)return vec4(0.);
 vec3 n=normalize(x*q.x+y*q.y-at*sqrt(max(0.,1.-m*m)));float l=dot(n,sun),w=q.y*bands+fbm(q*vec2(2.,9.))*1.5;vec3 c=mix(lit,dim,.35*smoothstep(.45,.55,fract(w)));c=mix(dim*.8,c,smoothstep(-.10,.10,l)*.6+smoothstep(.32,.42,l)*.4);return vec4(c,(1.-smoothstep(.992,1.004,m))*mix(.35,1.,smoothstep(-.35,.15,l)));}
void main(){vec3 r=normalize(d);float y=r.y;
 vec3 c=mix(sky2,sky1,smoothstep(-.02,.24,y));c=mix(c,sky0,smoothstep(.12,.78,y));float s=max(dot(r,sun),0.);c+=vec3(1.,.72,.45)*(.30*pow(s,6.)+.5*pow(s,60.))*(1.-.6*y);
 // brushed bands of color high up
 float au=fbm(normalize(r.xz+1e-4)*1.9+vec2(t*.008,y*4.));c+=vec3(.25,.95,.8)*smoothstep(.50,.72,au)*smoothstep(.18,.45,y)*smoothstep(.95,.5,y)*.16;
 vec3 q=r*120.,i=floor(q);float h=hs(i.xy+i.z*7.3);c+=step(.982,h)*(1.-smoothstep(0.,.32,length(fract(q)-.5)))*smoothstep(.32,.7,y)*(.6+.4*sin(t*(1.+h*3.)+h*60.))*vec3(1.,.95,.85);
 vec3 P=normalize(vec3(.42,.34,-.86));vec4 w=world(r,P,.235,vec3(1.,.80,.78),vec3(.62,.46,.86),3.);c=mix(c,w.rgb,w.a*.86);
 {vec3 x=normalize(cross(P,vec3(.35,1.,.0))),u=cross(x,P);vec2 k=vec2(dot(r,x),dot(r,u))/.235;float e=length(k*vec2(1.,4.6)),b=smoothstep(1.32,1.35,e)*(1.-smoothstep(2.02,2.05,e))*(1.-.75*smoothstep(1.62,1.64,e)*smoothstep(1.71,1.69,e));float front=step(0.,k.y);float hid=(1.-front)*step(length(k),1.);if(dot(r,P)>0.)c=mix(c,mix(vec3(1.,.92,.80),vec3(.95,.70,.82),smoothstep(1.4,2.,e)),b*(1.-hid)*.72);}
 vec4 m=world(r,normalize(vec3(-.75,.42,.35)),.07,vec3(.92,1.,.96),vec3(.45,.68,.85),1.);c=mix(c,m.rgb,m.a*.9);
 // clouds in flat tones, brushed at the edges
 vec2 u=r.xz/(max(y,0.)+.20)*1.05+t*.003;float n=fbm(u*1.4+4.),n2=fbm(u*1.4+4.+sun.xz*.12),k=smoothstep(.56,.585,n)*smoothstep(.03,.13,y),e=n-n2;
 vec3 cl=mix(vec3(.80,.74,.95),vec3(1.,.88,.84),smoothstep(-.04,-.02,e));cl=mix(cl,vec3(1.,.98,.95),smoothstep(.015,.035,e));c=mix(c,cl,k*.93);
 gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}` }));
    this.sky.frustumCulled = false; this.sky.renderOrder = -1; this.scene.add(this.sky);
  }

  private makeClouds() {
    // a round grid, fine near you and coarse far away
    const g = new T.RingGeometry(1, 5000, 220, 130).rotateX(-PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = hypot(x, z), k = Math.pow(r / 5000, 2.1) * 5000 / (r || 1); p.setX(i, x * k); p.setZ(i, z * k); }
    this.clouds = new T.Mesh(g, new T.ShaderMaterial({ uniforms: U, vertexShader: `uniform float t;varying vec3 w;varying float dd;${NOISE}${CLOUD}
void main(){vec4 m=modelMatrix*vec4(position,1.);m.y+=-125.+cloudH(m.xz,t)*150.;w=m.xyz;vec4 v=viewMatrix*m;dd=length(v.xyz);gl_Position=projectionMatrix*v;}`, fragmentShader: `uniform vec3 sun,fog,sky2,sky1;uniform float t;varying vec3 w;varying float dd;${NOISE}${CLOUD}
void main(){float e=max(9.,dd*.012),h=cloudH(w.xz,t);vec3 n=normalize(vec3(h-cloudH(w.xz+vec2(e,0.),t),e/150.,h-cloudH(w.xz+vec2(0.,e),t)));
 float l=dot(n,sun)+(fbm(w.xz*.011+t*.02)-.47)*.13;vec3 c=mix(vec3(.60,.50,.90),vec3(.80,.70,.96),smoothstep(.16,.22,l));c=mix(c,vec3(.98,.84,.90),smoothstep(.38,.44,l));c=mix(c,vec3(.97,.93,.92),smoothstep(.60,.66,l));
 c=mix(c*.86+vec3(.03,.02,.10),c,smoothstep(.45,.75,h));c=mix(c,mix(fog,sky2,.8),smoothstep(900.,4300.,dd));gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}` }));
    this.clouds.frustumCulled = false; this.scene.add(this.clouds);
  }

  private makeIsles() {
    const P: number[] = [], A: number[] = [], I: number[] = [];
    for (const i of ISLES) {
      const rock = i.kind === 'rock', S = rock ? 30 : 132, nt = rock ? 8 : 38, nb = rock ? 9 : 26, o = P.length / 3, rows = nt + nb;
      for (let k = 0; k <= rows; k++) for (let s = 0; s < S; s++) {
        const a = s / S * 2 * PI, e = rim(i, a), top = k <= nt, u = top ? k / nt : (k - nt) / nb, q = top ? Math.pow(u, 0.85) : 1 - u * u;
        // cliffs get ledges and buttresses, so they are not a smooth cone
        const j = top ? 1 : 1 + ss(0, 0.12, u) * (0.10 * fbm(a * 5 + i.seed, u * 3, 3) + 0.05 * Math.abs(fbm(a * 14, u * 1.2 + i.seed, 2))), dx = cos(a) * e * q, dz = sin(a) * e * q, y = top ? topAt(i, dx, dz, q) : bottomAt(i, dx, dz, q);
        P.push(i.x + dx * j, y, i.z + dz * j); A.push(i.look, i.y - i.R * 0.05 - y, top ? 0 : 1, i.R);
        if (k) { const n = (s + 1) % S, c = o + k * S, b = c - S; I.push(b + s, b + n, c + s, b + n, c + n, c + s); }
      }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('info', new T.Float32BufferAttribute(A, 4)); g.setIndex(I); g.computeVertexNormals();
    const pal = LOOKS.flatMap((l) => [l.a, l.b, l.dry, l.rock, l.rock2].map(srgb)), m = new T.MeshLambertMaterial();
    m.onBeforeCompile = (s) => {
      s.uniforms.pal = { value: pal }; s.uniforms.t = U.t;
      s.vertexShader = 'attribute vec4 info;varying vec4 vI;varying vec3 vW,vG;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;vG=normal;vI=info;');
      s.fragmentShader = `varying vec4 vI;varying vec3 vW,vG;uniform vec3 pal[20];uniform float t;vec3 glowing;\n${NOISE}
float dab(vec2 p,float s,float L,float W,float px){vec2 g=p/s,i=floor(g),q=g-i-.5-(vec2(hs(i),hs(i+7.3))-.5)*.5;float a=(hs(i+3.1)-.5)*1.5;q=mat2(cos(a),sin(a),-sin(a),cos(a))*q;float d=abs(q.x)-W*(1.-q.y*q.y/(L*L)),f=max(px/s,.004);return smoothstep(f,-f,d)*step(abs(q.y),L)*(1.-smoothstep(W*1.2,W*4.,f));}
` + s.fragmentShader.replace('#include <color_fragment>', `{int L=int(vI.x+.5)*5;vec3 ga=pal[L],gb=pal[L+1],dry=pal[L+2],ra=pal[L+3],rb=pal[L+4];vec2 p=vW.xz;float up=normalize(vG).y,px=max(length(dFdx(vW)),length(dFdy(vW)));glowing=vec3(0.);
 // grass: flat patches with brushed edges
 float k=(fbm(p*.35)-.47)*.12;vec3 g=mix(gb,ga,smoothstep(.43,.45,fbm(p*.028)+k));g=mix(g,dry,.8*smoothstep(.575,.595,fbm(p*.021+31.)+k));g*=1.-.14*smoothstep(.54,.56,fbm(p*.085+9.)+k);
 g=mix(g,g*1.25+.03,.6*dab(p,3.1,.42,.10,px));g=mix(g,g*.80,.6*dab(p+11.,3.7,.42,.09,px));
 {vec2 q=p/2.3,i=floor(q);float h=hs(i+5.1),f=(1.-smoothstep(.20,.26+px,length(fract(q)-.5)))*step(.86,h)*smoothstep(.58,.64,fbm(p*.03+70.))*(1.-smoothstep(.5,1.6,px));g=mix(g,h>.93?vec3(1.,.92,.75):h>.87?vec3(1.,.35,.5):vec3(1.,.75,.2),f);}
 // rock: bent layers with a dark seam between them, and cracks running down
 float around=atan(p.y,p.x),bend=fbm(p*.018)*26.+fbm(p*.07+vW.y*.05)*7.,ly=(vW.y+bend)*.085,b=fract(ly),id=floor(ly);vec3 r=mix(rb,ra,.25+.75*hs(vec2(id,3.)));r=mix(r,ra*1.12,.5*smoothstep(.68,.74,b));float w=max(px*.085,.012);r*=1.-.45*(1.-smoothstep(.05,.05+w,b))*(1.-smoothstep(.2,.9,w));
 r*=1.-.28*smoothstep(.565,.58,fbm(vec2(dot(p,vec2(.09,.07)),vW.y*.018)+k));r=mix(r,vec3(1.,.93,.88),.22*smoothstep(.60,.62,fbm(p*.05+vW.y*.09)));
 float low=vI.y/vI.w;r=mix(r,r*vec3(.62,.52,.95),smoothstep(.15,.7,low)*.8);
 // veins of light in the roots of the isle
 float v=abs(fbm(vec2(dot(p,vec2(.03,-.022)),vW.y*.02)+3.)-.5),vn1=(1.-smoothstep(.0,.008+px*.002,v))*smoothstep(.16,.34,low)*(1.-smoothstep(2.,7.,px));glowing=mix(vec3(.2,1.1,1.5),vec3(1.4,.35,1.2),step(.5,fract(vI.x*.5)))*vn1*(1.3+.5*sin(t*1.5+vW.y*.05));
 float mossy=vI.z>.02?step(vI.y,3.+26.*pow(fbm(vec2(around*18.,1.)+p*.09),2.)):smoothstep(.60,.66,up+(fbm(p*.10)-.47)*.35);
 vec3 c=mix(r,g,mossy);if(vI.z<.5&&vI.w>205.&&vI.w<270.){float sn=smoothstep(.0,.05,(-vI.y)/vI.w-.52+(fbm(p*.05)-.47)*.35)*step(.25,up);c=mix(c,vec3(1.,.97,1.),sn);}
 diffuseColor.rgb=c;}`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=glowing;');
    };
    const o = new T.Mesh(g, m); this.solid(o); const e = new T.Mesh(g, INKS.land); e.userData.noShadow = true; this.scene.add(e);
  }

  /** Leaves and the ink behind them. Colors come from each tree. */
  private leaves(g: T.BufferGeometry, at: T.Matrix4[], colors: T.Color[], reach = 1300, line = 1) {
    const m = new T.MeshLambertMaterial({ map: this.leaf, alphaTest: 0.42, side: T.DoubleSide, vertexColors: true, color: new T.Color(1.5, 1.5, 1.5) });
    m.onBeforeCompile = (s) => {
      s.uniforms.t = U.t; s.vertexShader = 'uniform float t;varying float vD;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${SWAY}`).replace('#include <project_vertex>', '#include <project_vertex>\nvD=length(mvPosition.xyz);');
      s.fragmentShader = 'varying float vD;\n' + oneSided(s.fragmentShader).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*.17;').replace('#include <opaque_fragment>', 'outgoingLight*=min(1.,.97/max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b)));\n#include <opaque_fragment>').replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\nif(vD<26.&&fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.0671,.00584))))>smoothstep(9.,26.,vD))discard;');
    };
    const k = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { ...U, map: { value: this.leaf } }, vertexShader: `uniform float t;attribute vec3 mid;varying vec2 vU;varying float vD;void main(){vU=uv;vec3 transformed=position;${SWAY}vec4 c=modelViewMatrix*instanceMatrix*vec4(mid+transformed-position,1.),p=modelViewMatrix*instanceMatrix*vec4(transformed,1.);vD=length(p.xyz);vec3 d=p.xyz-c.xyz;p.xyz+=normalize(d)*clamp(vD*.0011,.03,.5)*${line.toFixed(2)};p.xyz*=1.+(1.2+vD*.006)*${line.toFixed(2)}/vD;gl_Position=vD>${reach.toFixed(1)}?vec4(2.,2.,2.,1.):projectionMatrix*p;}`, fragmentShader: `uniform sampler2D map;uniform vec3 fog;varying vec2 vU;varying float vD;void main(){if(texture2D(map,vU).a<.42)discard;if(vD<26.&&fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.0671,.00584))))>smoothstep(9.,26.,vD))discard;gl_FragColor=vec4(mix(vec3(.042,.026,.13),fog,smoothstep(${(reach * 0.25).toFixed(1)},${reach.toFixed(1)},vD)),1.);
#include <colorspace_fragment>
}` });
    for (const [mat, shade] of [[m, true], [k, false]] as const) {
      const o = new T.InstancedMesh(g, mat, at.length); at.forEach((a, i) => { o.setMatrixAt(i, a); if (shade) o.setColorAt(i, colors[i]); });
      o.frustumCulled = false; o.castShadow = o.receiveShadow = shade; this.scene.add(o);
    }
  }
  private makeTrees() {
    const kinds: { blobs: Blob[]; n: number; size: number; trunk: T.BufferGeometry }[] = [
      { blobs: [[0, 5.4, 0, 2.9, 2.2], [2, 4.7, 0.7, 1.9, 1.5], [-1.9, 4.8, 0.6, 2, 1.6], [0.2, 4.6, -2, 2, 1.6], [0.3, 7, 0.2, 1.9, 1.4]], n: 150, size: 0.95, trunk: tube([[0, -1, 0], [0.15, 1.6, 0], [0, 4.6, 0]], [0.65, 0.4, 0.25], 6, 6) },
      { blobs: [[0, 8.9, 0, 3.9, 1.15], [2.4, 8.3, 1, 2.3, 0.95], [-2.3, 8.5, -1.1, 2.4, 1], [0.4, 9.7, -0.5, 2.5, 0.8]], n: 130, size: 1.05, trunk: tube([[0, -1, 0], [0.45, 2.6, 0.1], [0.1, 5.4, 0], [0, 8.4, 0]], [0.6, 0.38, 0.3, 0.22], 8, 6) },
      { blobs: [[0, 2.8, 0, 1.2, 2.2], [0, 5.6, 0, 1.05, 2.6], [0, 8.8, 0, 0.65, 2.1]], n: 95, size: 0.75, trunk: tube([[0, -1, 0], [0, 1.5, 0]], [0.3, 0.24], 3, 6) },
    ];
    const r = rng(5), at: T.Matrix4[][] = [[], [], []], col: T.Color[][] = [[], [], []], q = new T.Quaternion(), Y = V(0, 1, 0);
    for (const i of ISLES) {
      const dense = i.kind === 'forest' ? 0.0021 : i.kind === 'tree' ? 0.0009 : i.kind === 'temple' || i.kind === 'towers' ? 0.0010 : i.kind === 'rock' ? 0.0022 : 0.0011, inner = { tree: 0.2, temple: 0.34, towers: 0.12, crystal: 0.24, lake: LAKE + 0.08, crag: 0.3, forest: 0, rock: 0 }[i.kind];
      for (let n = Math.ceil(i.R * i.R * PI * dense); n > 0; n--) {
        const a = r() * 2 * PI, u = lerp(inner, 0.93, sqrt(r())), e = rim(i, a), dx = cos(a) * e * u, dz = sin(a) * e * u; if (fbm(dx * 0.012 + i.seed, dz * 0.012, 3) < (i.kind === 'forest' ? -0.14 : -0.02)) continue;
        const y = topAt(i, dx, dz, u), s = 4, tilt = hypot(topAt(i, dx + s, dz, u) - y, topAt(i, dx, dz + s, u) - y) / s; if (tilt > 0.75) continue;
        if (i.kind === 'lake' && Math.abs(Math.sin(a - outflow(i))) * u < 0.14 && cos(a - outflow(i)) > 0) continue;
        if (i.kind === 'towers' && TOWERS.some((t) => hypot(t.x - i.x - dx, t.z - i.z - dz) < t.r * 2)) continue;
        const k = r() < 0.5 ? 0 : r() < 0.6 ? 1 : 2, size = (i.kind === 'rock' ? 1.5 : 2.5) * (0.7 + r() * 0.7), L = LOOKS[i.look].leaf;
        at[k].push(new T.Matrix4().compose(V(i.x + dx, y - 0.6, i.z + dz), q.setFromAxisAngle(Y, r() * 6), V(size, size * (0.85 + r() * 0.3), size)));
        col[k].push(srgb(k === 2 ? LOOKS[i.look].b : L[(r() * r() * 3) | 0]).multiplyScalar(0.85 + r() * 0.25));
      }
    }
    const bark = coat({ color: '#7d5a68' });
    kinds.forEach((k, i) => { this.leaves(crown(k.blobs, k.n, k.size, i + 3), at[i], col[i]); const t = new T.InstancedMesh(k.trunk, bark, at[i].length); at[i].forEach((m, n) => t.setMatrixAt(n, m)); t.frustumCulled = false; t.castShadow = t.receiveShadow = true; this.scene.add(t); });
  }

  /** The world tree at the middle of everything. */
  private makeTree() {
    const i = ISLES[0], y = i.y - 4, parts: T.BufferGeometry[] = [tube([[0, -10, 0], [3, 50, 2], [-4, 130, -3], [2, 210, 0], [0, 262, 0]], [34, 23, 19, 17, 10], 30, 18)], blobs: Blob[] = [[0, 300, 0, 78, 46]], r = rng(31);
    for (let k = 0; k < 9; k++) { const a = k / 9 * 2 * PI + r() * 0.4, d = 50 + r() * 34; parts.push(tube([[cos(a) * 12, 34 - r() * 10, sin(a) * 12], [cos(a) * 32, 13, sin(a) * 32], [cos(a + 0.2) * d, 5, sin(a + 0.2) * d], [cos(a + 0.35) * (d + 22), -7, sin(a + 0.35) * (d + 22)]], [12, 9, 5.5, 2], 16, 9)); }
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * 2 * PI + r() * 0.5, d = 84 + r() * 48, h = 236 + r() * 54, s = 130 + r() * 60;
      parts.push(tube([[0, s, 0], [cos(a) * d * 0.35, s + 34, sin(a) * d * 0.35], [cos(a) * d * 0.7, h - 24, sin(a) * d * 0.7], [cos(a) * d, h, sin(a) * d]], [11, 8, 5, 2], 14, 9));
      const b = 40 + r() * 15; blobs.push([cos(a) * d, h + 8, sin(a) * d, b, b * 0.6]);
    }
    for (let k = 0; k < 4; k++) { const a = k * 1.7; blobs.push([cos(a) * 45, 338 + r() * 12, sin(a) * 45, 42, 26]); }
    // roots that come out under the isle
    for (let k = 0; k < 7; k++) { const a = k / 7 * 2 * PI + r(), d = 60 + r() * 90; parts.push(tube([[cos(a) * d * 0.6, -120, sin(a) * d * 0.6], [cos(a) * d, -210, sin(a) * d], [cos(a + 0.4) * d * 0.8, -300, sin(a + 0.4) * d * 0.8], [cos(a + 0.9) * d * 0.9, -390 - r() * 60, sin(a + 0.9) * d * 0.9]], [13, 9, 5, 0.6], 18, 8)); }
    const g = new T.Group(); g.add(new T.Mesh(merge(parts), coat({ color: '#a5788a', rim: '#ffe2b8' }))); ink(g, INKS.stone); g.position.y = y; this.solid(g);
    this.leaves(crown(blobs, 7600, 9.5, 77), [new T.Matrix4().makeTranslation(0, y, 0)], [srgb('#ffcb45').multiplyScalar(1.25)], 3000, 2.2);
    // lanterns hung in it
    const lamps = blobs.slice(1, 9).flatMap((b) => [0, 1].map(() => ball(2.6, [b[0] + (r() - 0.5) * 50, b[1] - b[4] - 4 - r() * 14, b[2] + (r() - 0.5) * 50], [1, 1.35, 1], 10))), l = new T.Mesh(merge(lamps), shine('#7dffe0', 2.2)); l.position.y = y; this.scene.add(l);
  }

  private makeLandmarks() {
    const stone = coat({ color: '#f3e8e4', rim: '#ffe0f0' }), dim = coat({ color: '#c9b5cf' }), gold = coat({ color: '#f2b53a', metal: 1, rim: '#fff2c0' }), rune = shine('#59f0ff', 2.2), lit = shine('#ffcf6b', 1.9), g = new T.Group(), roofs = LOOKS.map((l) => coat({ color: l.roof, rim: '#d8f4ff' }));
    const put = (geo: T.BufferGeometry, m: T.Material, plain = false) => { const o = new T.Mesh(geo, m); o.userData.plain = plain; g.add(o); };
    const S: T.BufferGeometry[] = [], D: T.BufferGeometry[] = [], G: T.BufferGeometry[] = [], W: T.BufferGeometry[] = [], N: T.BufferGeometry[] = [], roof: T.BufferGeometry[][] = LOOKS.map(() => []);
    for (const t of TOWERS) {
      const i = ISLES.find((o) => o.kind === 'towers' && hypot(o.x - t.x, o.z - t.z) < o.R)!, { r, h } = t, at: Vec3 = [t.x, t.y, t.z];
      S.push(moved(turned([[r * 1.35, -6], [r * 1.3, h * 0.04], [r * 0.95, h * 0.1], [r * 0.8, h * 0.55], [r * 0.86, h * 0.8], [r * 1.28, h * 0.88], [r * 1.28, h * 0.96], [r * 1.1, h * 0.97], [r * 0.9, h * 1.0]], 24), at));
      G.push(...[[0.1, 0.99], [0.56, 0.84], [0.88, 1.32], [0.965, 1.32]].map(([k, w]) => moved(new T.TorusGeometry(r * w, r * 0.07, 8, 32), [t.x, t.y + h * k, t.z], [PI / 2, 0, 0])), moved(turned([[0.01, 0], [r * 0.16, r * 0.3], [r * 0.05, r * 0.7], [0.01, r * 1.4]], 10), [t.x, t.y + h * 0.985 + r * 3.3, t.z]));
      roof[i.look].push(moved(turned([[r * 1.45, 0], [r * 0.95, r * 0.75], [r * 0.42, r * 2.1], [0.05, r * 3.6]], 24), [t.x, t.y + h * 0.975, t.z]));
      for (let k = 0; k < 14; k++) { const a = k * 2.4, y = h * (0.16 + (k / 14) * 0.6), w = r * 0.86; W.push(moved(new T.CapsuleGeometry(r * 0.085, r * 0.26, 4, 8), [t.x + cos(a) * w, t.y + y, t.z + sin(a) * w])); }
    }
    for (const i of ISLES) {
      const R = i.R, r = rng(i.seed * 100 | 0);
      if (i.kind === 'temple') {
        const at: Vec3 = [i.x, i.y, i.z], c = R * 0.165;
        S.push(moved(turned([[0.01, R * 0.028], [R * 0.2, R * 0.028], [R * 0.2, R * 0.015], [R * 0.225, R * 0.015], [R * 0.225, 0], [R * 0.25, 0], [R * 0.25, -R * 0.03]], 40).toNonIndexed(), at), moved(turned([[c * 0.8, R * 0.175], [c * 1.13, R * 0.175], [c * 1.13, R * 0.2], [c * 1.03, R * 0.205], [c * 1.0, R * 0.215]], 40), at));
        for (let k = 0; k < 12; k++) { const a = k / 12 * 2 * PI; S.push(moved(turned([[R * 0.016, 0], [R * 0.0125, R * 0.01], [R * 0.011, R * 0.14], [R * 0.018, R * 0.15]], 10), [i.x + cos(a) * c, i.y + R * 0.028, i.z + sin(a) * c])); }
        G.push(moved(turned([[c * 1.0, R * 0.212], [c * 0.93, R * 0.25], [c * 0.7, R * 0.295], [c * 0.36, R * 0.325], [c * 0.06, R * 0.335], [c * 0.04, R * 0.38], [0.01, R * 0.39]], 40), at)); N.push(ball(R * 0.035, [i.x, i.y + R * 0.1, i.z], [1, 1.5, 1]));
      }
      if (i.kind === 'crystal') {
        const C: T.BufferGeometry[] = [], E: T.BufferGeometry[] = [];
        for (let k = 0; k < 26; k++) { const a = r() * 2 * PI, d = k < 9 ? r() * 0.17 : 0.2 + r() * 0.6, dx = cos(a) * d * R, dz = sin(a) * d * R, y = topAt(i, dx, dz, d), big = k < 9 ? lerp(0.95, 0.35, d / 0.17) * (0.7 + r() * 0.5) : 0.06 + r() * 0.16, tilt = min(0.55, d * (k < 9 ? 2.6 : 0.5) + r() * 0.12); (k % 3 ? C : E).push(moved(spike(R * big * 0.13 + 1, R * big), [i.x + dx, y - 5, i.z + dz], [sin(a) * tilt, 0, -cos(a) * tilt])); }
        put(faceted(merge(C)), coat({ color: '#4fc8ff', glow: '#0c4a9a', metal: 0.45, rim: '#ffffff' })); put(faceted(merge(E)), coat({ color: '#ff7ad9', glow: '#7a1a86', metal: 0.45, rim: '#ffffff' }));
      }
      if (i.kind === 'crag') { // an old beacon near the top
        const a = i.seed * 3, dx = cos(a) * R * 0.32, dz = sin(a) * R * 0.32, y = topAt(i, dx, dz, 0.32) - 3; S.push(moved(turned([[9, 0], [6.5, 6], [5.4, 34], [8.5, 40], [8.5, 44], [0.1, 44]], 14), [i.x + dx, y, i.z + dz])); for (let k = 0; k < 4; k++) S.push(moved(tube([[5.5, 44, 0], [6, 52, 0], [0.5, 60, 0]], [1, 0.8, 0.5], 8, 6), [i.x + dx, y, i.z + dz], [0, k * PI / 2, 0])); N.push(ball(3.6, [i.x + dx, y + 50, i.z + dz], [1, 1.3, 1]));
      }
      if (i.kind === 'forest' || i.kind === 'lake') for (let k = 0; k < 7; k++) { // fallen columns and standing stones
        const a = r() * 2 * PI, d = 0.55 + r() * 0.3, dx = cos(a) * d * R, dz = sin(a) * d * R, e = d * R / rim(i, a); if (e > 0.88 || (i.kind === 'lake' && Math.abs(sin(a - outflow(i))) < 0.3)) continue; const y = topAt(i, dx, dz, e); D.push(moved(turned([[2.6, -3], [2.1, 2], [2, 10 + r() * 14], [0.01, 10 + r() * 16]], 9).toNonIndexed(), [i.x + dx, y, i.z + dz], [(r() - 0.5) * 0.4, 0, (r() - 0.5) * 0.4], 1.3));
      }
    }
    for (const a of ARCHES) {
      const q = new T.Quaternion().setFromUnitVectors(V(0, 0, 1), V(...a.n)), m = new T.Matrix4().compose(V(...a.c), q, V(1, 1, 1));
      // built from blocks, with a worn gap here and there
      for (let k = 0; k < 28; k++) { const w = 2 * PI / 28, seg = hull([{ z: -a.R * w * 0.47, w: a.r * 0.86, h: a.r * 1.05, box: 0.5 }, { z: a.R * w * 0.47, w: a.r * 0.86, h: a.r * 1.05, box: 0.5 }], 16), t = k * w, s = 1 + 0.1 * sin(k * 7.3); S.push(moved(moved(seg, [0, 0, 0], [PI / 2, 0, 0], [s, 1, s]), [cos(t) * a.R, sin(t) * a.R, 0], [0, 0, t]).applyMatrix4(m)); if (k % 2) N.push(moved(new T.OctahedronGeometry(a.r * 0.3), [cos(t) * (a.R - a.r * 0.95), sin(t) * (a.R - a.r * 0.95), 0], [0, 0, t], [0.5, 1.6, 1]).applyMatrix4(m)); }
    }
    put(merge(S), stone); if (D.length) put(merge(D), dim); put(merge(G), gold); put(merge(W), lit, true); put(merge(N), rune, true); roof.forEach((l, k) => { if (l.length) put(merge(l), roofs[k]); });
    ink(g, INKS.stone); this.solid(g);
  }

  private makeWater() {
    const P: number[] = [], K: number[] = [], I: number[] = [];
    for (const i of ISLES) {
      if (i.kind !== 'lake') continue;
      const R = i.R, lvl = i.y - R * 0.016, o = P.length / 3, S = 56; P.push(i.x, lvl, i.z); K.push(0, 0, 0);
      for (let s = 0; s < S; s++) { const a = s / S * 2 * PI, e = rim(i, a) * (LAKE + 0.03); P.push(i.x + cos(a) * e, lvl, i.z + sin(a) * e); K.push(1, 0, 0); I.push(o, o + 1 + (s + 1) % S, o + 1 + s); }
      // the stream, and the long fall from the rim into the clouds
      const a = outflow(i), e = rim(i, a), n = 60, m = 6, c = P.length / 3, ca = cos(a), sa = sin(a);
      for (let k = 0; k <= n; k++) for (let j = 0; j <= m; j++) {
        const t = k / n, flat = min(1, t / 0.25), fall = max(0, (t - 0.25) / 0.75), d = lerp(LAKE * e * 0.95, e * 0.985, flat) + Math.pow(fall, 0.5) * R * 0.14, q = min(1, d / e), side = (j / m * 2 - 1) * R * (0.068 + 0.05 * fall), drop = fall * (i.y + 40);
        const y = fall ? topAt(i, ca * e * 0.985, sa * e * 0.985, 0.985) + R * 0.02 - drop : min(lvl, topAt(i, ca * d, sa * d, q) + R * 0.02); P.push(i.x + ca * d - sa * side, y, i.z + sa * d + ca * side); K.push(j / m * 2 - 1, fall ? drop + e * 0.6 : d - LAKE * e, fall ? 1 + fall : 1);
        if (k && j) { const w = c + k * (m + 1) + j, z = w - m - 1; I.push(z - 1, z, w - 1, z, w, w - 1); }
      }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('k', new T.Float32BufferAttribute(K, 3)); g.setIndex(I);
    const o = new T.Mesh(g, new T.ShaderMaterial({ side: T.DoubleSide, transparent: true, uniforms: U, vertexShader: 'attribute vec3 k;varying vec3 vk,w;varying float dd;void main(){vk=k;w=position;vec4 m=modelViewMatrix*vec4(position,1.);dd=length(m.xyz);gl_Position=projectionMatrix*m;}', fragmentShader: `uniform float t;uniform vec3 fog;varying vec3 vk,w;varying float dd;${NOISE}
void main(){vec3 c;float a=1.;if(vk.z<.5){float n=fbm(w.xz*.05+t*.12),s=fbm(w.xz*vec2(.12,.05)-t*.1);c=mix(vec3(.05,.42,.68),vec3(.12,.70,.82),smoothstep(.44,.47,n));c=mix(c,vec3(.85,1.,1.),smoothstep(.62,.64,s));c=mix(c,vec3(.9,1.,1.),smoothstep(.95,.97,vk.x+(n-.5)*.12));}
 else{float f=vk.z-1.,n=fbm(vec2(vk.x*3.2,vk.y*.022-t*1.5)),e=fbm(vec2(vk.x*7.,vk.y*.06-t*2.6));c=mix(vec3(.30,.74,.95),vec3(.72,.95,1.),smoothstep(.42,.45,n));c=mix(c,vec3(1.08),smoothstep(.55,.58,e+f*.12));a=smoothstep(1.02,.86,abs(vk.x)+(e-.45)*.6*min(1.,f*3.+.12))*(1.-smoothstep(.35,1.,f+(n-.5)*.4));}
 c=mix(c,fog,smoothstep(500.,3600.,dd));gl_FragColor=vec4(c,a);
#include <colorspace_fragment>
}` })); o.renderOrder = 1; this.scene.add(o);
  }

  /** Drifting motes, and streaks of wind when you race. Both live in a box that follows you. */
  private makeAir() {
    const r = rng(8), n = 420, P = new Float32Array(n * 3).map(() => r()), g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3));
    const wrap = 'vec3 box=vec3(BOX),p=(fract(position-cam/box+vec3(0.,t*.004,0.))-.5)*box+cam;';
    this.motes = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { ...U, ...this.wind }, vertexShader: `uniform vec3 cam;uniform vec2 res;uniform float t;varying float a;void main(){${wrap.replace('BOX', '260.')}p+=sin(t*vec3(.7,.5,.6)+position.zxy*40.)*4.;vec4 m=viewMatrix*vec4(p,1.);a=smoothstep(130.,70.,length(m.xyz))*smoothstep(6.,20.,length(m.xyz))*(.6+.4*sin(t*2.+position.x*90.));gl_PointSize=clamp(res.y*.75/-m.z*(.5+position.y),2.,14.);gl_Position=projectionMatrix*m;}`, fragmentShader: 'varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(1.3,1.05,.6)*a*pow(max(0.,1.-d),1.6),1.);}' }));
    const m = 150, Q = new Float32Array(m * 6), E = new Float32Array(m * 2); for (let i = 0; i < m; i++) { const a = [r(), r(), r()]; Q.set([...a, ...a], i * 6); E[i * 2 + 1] = 1; } const l = new T.BufferGeometry(); l.setAttribute('position', new T.BufferAttribute(Q, 3)); l.setAttribute('end', new T.BufferAttribute(E, 1));
    this.streaks = new T.LineSegments(l, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, ...this.wind }, vertexShader: `uniform vec3 cam,vel;uniform float t;attribute float end;varying float a;void main(){${wrap.replace('BOX', '180.')}p-=vel*end*.09;vec4 m=viewMatrix*vec4(p,1.);float d=length(m.xyz);a=(1.-end)*smoothstep(90.,45.,d)*smoothstep(8.,24.,d);gl_Position=projectionMatrix*m;}`, fragmentShader: 'uniform float on;varying float a;void main(){gl_FragColor=vec4(1.,1.,1.,a*on*.75);}' }));
    for (const o of [this.motes, this.streaks]) { o.frustumCulled = false; o.renderOrder = 5; this.scene.add(o); }
  }

  /** at: what the sharp shadows follow. */
  tick(t: number, cam: T.Vector3, at: Vec3, vel: Vec3, rush: number) {
    U.t.value = t; this.sky.position.copy(cam); this.clouds.position.set(cam.x, 0, cam.z); this.wind.cam.value.copy(cam); this.wind.vel.value.set(...vel); this.wind.on.value = rush; this.streaks.visible = rush > 0.01;
    const s = 340 / 2048, x = Math.round(at[0] / s) * s, z = Math.round(at[2] / s) * s; this.sun.target.position.set(x, at[1], z); this.sun.position.copy(this.sun.target.position).addScaledVector(U.sun.value, 600);
  }
}
