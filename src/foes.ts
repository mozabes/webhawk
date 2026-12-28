// Who you fight and how they think. The rules that keep it fair are all here:
// - only a few may attack at once, the rest circle
// - they show a glow before they shoot, their shots are slow, and they aim a little wrong
// - one seeker in the air at a time, only after a long lock that you can see, and you can shake it off
import { SKY, steerClear } from './isles.js';
import { type Hawk, dodging } from './hawk.js';
import { type Basis, type Vec3, basisFromDir, clamp, damp, dist, dot, lerp, len, madd, norm, rotateToward, scale, sub } from './math.js';

export type FoeKind = 'shade' | 'lancer' | 'galleon' | 'wyrm';
export interface FoeType { hp: number; speed: number; turn: number; r: number; score: number; name: string }
export const FOES: Record<FoeKind, FoeType> = {
  shade: { hp: 26, speed: 108, turn: 0.75, r: 10, score: 100, name: 'Shade' },
  lancer: { hp: 40, speed: 138, turn: 0.85, r: 9, score: 150, name: 'Lancer' },
  galleon: { hp: 300, speed: 24, turn: 0.18, r: 17, score: 600, name: 'Galleon' },
  wyrm: { hp: 720, speed: 98, turn: 0.72, r: 12, score: 2000, name: 'Storm Wyrm' },
};
/** How far apart the wyrm's joints are, and how many it has. */
export const WYRM = { step: 13, parts: 20 } as const;

export interface Foe {
  id: number; kind: FoeKind; p: Vec3; dir: Vec3; v: Vec3; bank: number; basis: Basis;
  hp: number; most: number; alive: boolean; hurt: number; age: number;
  mood: 'roam' | 'strike' | 'break'; t: number; goal: Vec3;
  /** Glow before a shot, 0..1; shots left in this burst; time to the next. */
  tell: number; burst: number; wait: number;
  /** Lock on you, 0..1. */
  lock: number;
  /** Where the wyrm has been, newest first, one point per joint. */
  trail: Vec3[]; blind: number;
}

export type Fierce = 0 | 1 | 2;
const LIMIT = [[1, 2, 2], [2, 3, 4], [3, 4, 5]];
const AIM = [{ miss: 0.05, lead: 0.55, rest: 1.3, lock: 3, hurt: 0.7 }, { miss: 0.028, lead: 0.85, rest: 0.9, lock: 2.5, hurt: 1 }, { miss: 0.018, lead: 1, rest: 0.65, lock: 2, hurt: 1.35 }];
export const rules = (f: Fierce) => AIM[f];
/** How many may attack at once. */
export const attackers = (f: Fierce, wave: number) => LIMIT[f][wave < 3 ? 0 : wave < 7 ? 1 : 2];
export const SEEKER = { speed: 188, turn: 1.05, life: 6.5, damage: 22, gap: 11, fromWave: 3 } as const;
export const ORB = { speed: 255, damage: 8, r: 5.5 } as const;

let ids = 1;
export function newFoe(kind: FoeKind, p: Vec3, to: Vec3, tough: number): Foe {
  const dir = norm(sub(to, p)), hp = FOES[kind].hp * tough;
  return {
    id: ids++, kind, p, dir, v: scale(dir, FOES[kind].speed), bank: 0, basis: basisFromDir(dir, 0), hp, most: hp, alive: true, hurt: 0, age: 0,
    mood: 'roam', t: 2 + Math.random() * 3, goal: to, tell: 0, burst: 0, wait: 2 + Math.random() * 2, lock: 0, blind: 0,
    trail: kind === 'wyrm' ? Array.from({ length: WYRM.parts }, (_, i) => madd(p, dir, -i * WYRM.step)) : [],
  };
}

/** What a foe may ask the game to do. */
export interface FoeWorld {
  hawk: Hawk; fierce: Fierce; wave: number;
  /** May this one start an attack, and may anyone start a lock? */
  mayStrike(f: Foe): boolean; mayLock(f: Foe): boolean;
  orb(f: Foe, from: Vec3, dir: Vec3, speed: number): void;
  seeker(f: Foe): void;
}

const roamGoal = (near: Vec3): Vec3 => {
  const a = Math.random() * Math.PI * 2, d = 320 + Math.random() * 480;
  return [near[0] + Math.sin(a) * d, clamp(near[1] + (Math.random() - 0.4) * 240, 110, SKY.ceiling - 80), near[2] + Math.cos(a) * d];
};
/** A direction with some error in it. */
const rough = (d: Vec3, e: number): Vec3 => norm([d[0] + (Math.random() - 0.5) * 2 * e, d[1] + (Math.random() - 0.5) * 2 * e, d[2] + (Math.random() - 0.5) * 2 * e]);

export function stepFoe(f: Foe, w: FoeWorld, dt: number) {
  const T = FOES[f.kind], h = w.hawk, A = AIM[w.fierce], to = sub(h.p, f.p), d = len(to), aim = scale(to, 1 / (d || 1)), facing = dot(f.dir, aim);
  f.age += dt; f.hurt = Math.max(0, f.hurt - dt * 5); f.t -= dt; f.wait -= dt; f.blind = Math.max(0, f.blind - dt);
  let want: Vec3, speed = T.speed;

  if (f.kind === 'galleon') {
    // sails round the middle of the sky and lobs slow volleys when you come close
    const r = Math.hypot(f.p[0], f.p[2]) || 1, out = clamp((r - 560) / 300, -1, 1);
    want = norm([-f.p[2] / r - f.p[0] / r * out, clamp((430 - f.p[1]) / 400, -0.2, 0.2), f.p[0] / r - f.p[2] / r * out]);
    if (h.alive && d < 620 && f.wait < 0.8) f.tell = Math.min(1, f.tell + dt / 0.8);
    if (f.tell >= 1) {
      const lead = norm(sub(madd(h.p, h.v, d / 150 * A.lead), f.p)), n = 3 + w.fierce;
      for (let k = 0; k < n; k++) w.orb(f, madd(f.p, UPISH, 6), rough(lead, 0.13), 150);
      f.tell = 0; f.wait = 3.4 * A.rest;
    }
  } else if (f.kind === 'wyrm') {
    if (f.t <= 0 || dist(f.p, f.goal) < 90) {
      // now and then it sweeps right past you
      const near = Math.random() < 0.45 && h.alive;
      f.goal = near ? madd(h.p, h.v, 1.2) : roamGoal(h.p); f.t = near ? 5 : 7;
    }
    want = norm(madd(sub(f.goal, f.p), [0, 1, 0], Math.sin(f.age * 1.1) * 120));
    if (h.alive && d < 560 && f.wait < 0.9) f.tell = Math.min(1, f.tell + dt / 0.9);
    if (f.tell >= 1) {
      const b = basisFromDir(aim, 0), n = 7;
      for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; w.orb(f, f.p, norm(madd(madd(aim, b.right, Math.cos(a) * 0.13), b.up, Math.sin(a) * 0.13)), 135); }
      f.tell = 0; f.wait = 3.8 * A.rest;
    }
  } else {
    if (f.mood === 'roam') {
      if (f.t <= -8 || dist(f.p, f.goal) < 80) { f.goal = roamGoal(h.p); f.t = Math.max(f.t, 0); }
      if (f.t <= 0 && h.alive && d < 1100 && w.mayStrike(f)) { f.mood = 'strike'; f.t = 9; f.wait = Math.max(f.wait, 0.5); }
    } else if (f.mood === 'strike') {
      if (!h.alive || f.t <= 0 || d < 75) { f.mood = 'break'; f.t = 2.6; f.tell = f.burst = 0; f.goal = roamGoal(h.p); }
    } else if (f.t <= 0) { f.mood = 'roam'; f.t = 1.5 + Math.random() * 3; }

    want = norm(sub(f.mood === 'strike' ? madd(h.p, h.v, clamp(d / 400, 0, 1) * A.lead) : f.goal, f.p));
    // hurt or chased, they jink, but not so hard that you can't follow
    if (f.mood !== 'strike' && d < 260 && dot(h.basis.fwd, aim) < -0.9) want = norm(madd(want, f.basis.right, Math.sin(f.age * 1.7 + f.id) * 0.8));
    speed *= f.mood === 'break' ? 1.15 : f.mood === 'strike' && d < 200 ? 0.8 : 1;

    // guns: glow first, then a short burst, then a rest
    const canSee = f.mood === 'strike' && f.blind <= 0 && facing > 0.94 && d > 80 && d < 560;
    if (f.burst > 0) {
      if (f.wait <= 0) {
        const lead = norm(sub(madd(h.p, h.v, d / ORB.speed * A.lead), f.p));
        w.orb(f, madd(f.p, f.dir, 7), rough(lead, A.miss), ORB.speed);
        f.wait = --f.burst ? 0.2 : (1.9 + Math.random()) * A.rest;
      }
    } else if (canSee && f.wait <= 0) {
      f.tell += dt / 0.55;
      if (f.tell >= 1) { f.tell = 0; f.burst = f.kind === 'lancer' ? 2 : 3; }
    } else f.tell = Math.max(0, f.tell - dt * 3);

    // a lancer's lock fills slowly and drains fast when you leave its sight, roll, or flip
    if (f.kind === 'lancer') {
      const sees = f.mood === 'strike' && f.blind <= 0 && facing > 0.93 && d > 160 && d < 620 && !dodging(h) && w.mayLock(f);
      f.lock = sees ? f.lock + dt / A.lock : Math.max(0, f.lock - dt * 1.4);
      if (f.lock >= 1) { f.lock = 0; w.seeker(f); f.mood = 'break'; f.t = 3; }
    }
  }

  const clear = steerClear(f.p, f.dir, speed * (f.kind === 'galleon' ? 5 : 2.2));
  if (len(clear) > 0) want = norm(madd(want, clear, 1.2));
  if (f.p[1] < 70) want = norm([want[0], Math.max(want[1], 0.4), want[2]]);
  if (f.kind !== 'wyrm') want = norm([want[0], clamp(want[1], -0.7, 0.7), want[2]]);
  const was = f.dir;
  f.dir = rotateToward(f.dir, want, T.turn * (len(clear) > 0.5 ? 1.7 : 1) * dt);
  const side = dot(sub(f.dir, was), f.basis.right) / Math.max(dt, 1e-4);
  f.bank = lerp(f.bank, f.kind === 'galleon' ? side * 0.6 : clamp(side * 1.5, -1.2, 1.2), damp(3, dt));
  f.v = scale(f.dir, speed);
  f.p = madd(f.p, f.v, dt);
  f.basis = basisFromDir(f.dir, f.bank);
  if (f.trail.length) {
    f.trail[0] = f.p;
    for (let i = 1; i < f.trail.length; i++) { const v = sub(f.trail[i], f.trail[i - 1]); f.trail[i] = madd(f.trail[i - 1], v, WYRM.step / (len(v) || 1)); }
  }
}
const UPISH: Vec3 = [0, 1, 0];

/** The balls that count as a hit. */
export function hitSpots(f: Foe): Vec3[] {
  if (f.kind === 'wyrm') return f.trail;
  if (f.kind === 'galleon') return [-24, -8, 8, 24].map((k) => madd(f.p, f.dir, k));
  return [f.p];
}
