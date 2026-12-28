// How everything is drawn: Ygg Golf's flat, stepped light and ink lines, with softer steps, thinner colored ink,
// and a sheen on metal, so it reads as a painted fantasy world and not a cartoon.
import * as T from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/** Shared by every shader. */
export const U = {
  t: { value: 0 }, res: { value: new T.Vector2(1280, 720) }, sun: { value: new T.Vector3(-0.5, 0.62, -0.6).normalize() },
  sky0: { value: new T.Color('#3d58d6') }, sky1: { value: new T.Color('#6fc9ee') }, sky2: { value: new T.Color('#ffdcc4') }, fog: { value: new T.Color('#b9cdf2') },
};
export const HDR = (hex: string, k: number) => new T.Color(hex).multiplyScalar(k);

const swap = (chunk: 'lights_lambert_pars_fragment' | 'lights_fragment_begin', from: string, to: string) => {
  if (!T.ShaderChunk[chunk].includes(from)) console.warn(`three changed ${chunk}; the light will look different`);
  T.ShaderChunk[chunk] = T.ShaderChunk[chunk].replace(from, to);
};
swap('lights_lambert_pars_fragment', 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `float nl = dot( geometryNormal, directLight.direction );
	float dotNL = .06 + .26 * smoothstep( -.05, .05, nl ) + .27 * smoothstep( .28, .38, nl ) + .19 * smoothstep( .60, .70, nl ) + .18 * saturate( nl );`);
// Two suns that share the work: a sharp shadow map near you, and one map of the whole sky for the rest.
swap('lights_fragment_begin', 'vDirectionalShadowCoord[ i ] ) : 1.0;\n\t\t#endif', `vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif
		#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2
		{ vec2 nc = abs( vDirectionalShadowCoord[ 0 ].xy - .5 ); float nk = 1. - smoothstep( .41, .48, max( nc.x, nc.y ) ); directLight.color *= UNROLLED_LOOP_INDEX == 0 ? nk : 1. - nk; }
		#endif`);

/** The ink line: the same shape a little bigger, seen from inside. It melts into the haze with distance. */
export function inkMat(most: number, color = '#2a2350', least = 0.02) {
  const m = new T.MeshBasicMaterial({ color, side: T.BackSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `vec4 mvPosition=vec4(transformed,1.);vec3 on=normal;
#ifdef USE_INSTANCING
mvPosition=instanceMatrix*mvPosition;on=mat3(instanceMatrix)*on;
#endif
on=normalize(normalMatrix*on);mvPosition=modelViewMatrix*mvPosition;float far=length(mvPosition.xyz);
mvPosition.xyz+=on*clamp(far*.00125,${least.toFixed(4)},${most.toFixed(4)});gl_Position=projectionMatrix*mvPosition;`);
  };
  m.customProgramCacheKey = () => `ink${most},${least}`;
  return m;
}
export const INKS = { craft: inkMat(0.5), foe: inkMat(0.7, '#1d1240'), land: inkMat(1.1, '#3a3170'), stone: inkMat(0.7, '#3a3170') };

/** A copy of a shape with one normal per corner, so its ink has no gaps at sharp edges. */
export function rounded(g: T.BufferGeometry) {
  const c = new T.BufferGeometry();
  c.setAttribute('position', g.attributes.position.clone());
  if (g.index) c.setIndex(g.index.clone());
  const m = mergeVertices(c, 0.001); m.computeVertexNormals(); return m;
}
/** Add ink to every mesh in a group. */
export function ink<O extends T.Object3D>(o: O, m: T.Material = INKS.craft): O {
  const L: T.Mesh[] = [];
  o.traverse((k) => { const q = k as T.Mesh; if (q.isMesh && !q.userData.plain) L.push(q); });
  for (const q of L) { const e = new T.Mesh(rounded(q.geometry), m); e.userData.plain = e.userData.noShadow = true; q.add(e); }
  return o;
}

export const NOISE = `float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
`;

export interface Coat {
  color: string;
  /** Second color toward the end of a blade (uv.x near 1), and the thin band before it. */
  tip?: string; band?: string;
  /** 0 cloth, 1 polished metal. */
  metal?: number;
  rim?: string; glow?: string; side?: T.Side;
}
export type CoatMat = T.MeshLambertMaterial & { userData: { hurt: { value: number } } };
/** Paint for craft and stone: stepped light, a rim of sky, and for metal a hard reflected horizon. */
export function coat(c: Coat): CoatMat {
  const m = new T.MeshLambertMaterial({ color: c.color, side: c.side ?? T.FrontSide, emissive: c.glow ?? '#000' }) as CoatMat, hurt = { value: 0 };
  m.userData = { hurt };
  const un = { tip: { value: new T.Color(c.tip ?? c.color) }, band: { value: new T.Color(c.band ?? c.tip ?? c.color) }, metal: { value: c.metal ?? 0 }, rim: { value: new T.Color(c.rim ?? '#bfe4ff') }, hurt };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, un);
    s.vertexShader = 'varying float vK;varying vec3 vWN,vWP;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
vK=uv.x;vWN=mat3(modelMatrix)*normal;vWP=(modelMatrix*vec4(position,1.)).xyz;`);
    s.fragmentShader = 'varying float vK;varying vec3 vWN,vWP;uniform vec3 tip,band,rim;uniform float metal,hurt;\n' + s.fragmentShader
      .replace('#include <color_fragment>', 'diffuseColor.rgb=mix(diffuseColor.rgb,band,step(.52,vK));diffuseColor.rgb=mix(diffuseColor.rgb,tip,step(.60,vK));')
      .replace('#include <opaque_fragment>', `vec3 wn=normalize(vWN)*(gl_FrontFacing?1.:-1.),wv=normalize(cameraPosition-vWP);float fr=1.-max(dot(wn,wv),0.);
vec3 rf=reflect(-wv,wn);float hz=smoothstep(-.03,.05,rf.y)*(1.-.55*smoothstep(.30,.42,rf.y))+.35*smoothstep(.72,.78,rf.y);
outgoingLight=mix(outgoingLight,outgoingLight*(.42+1.05*hz)+diffuseColor.rgb*.12,metal);
outgoingLight+=rim*smoothstep(.62,.82,fr)*(.09+.24*metal)*(.6+.4*wn.y);outgoingLight=mix(outgoingLight,vec3(1.7,1.4,1.2),hurt);
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'coat';
  return m;
}
/** Something that shines; over 1 it blooms. */
export const shine = (hex: string, k = 2) => { const m = new T.MeshBasicMaterial({ fog: false }); m.color.copy(HDR(hex, k)); return m; };
