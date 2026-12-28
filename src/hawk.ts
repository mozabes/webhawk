// The player's hawk and how it flies. One way of flying: gas to go, brake to hover, boost to race.
import { SKY, groundBelow, solid } from './isles.js';
import { type Basis, type Vec3, basisFromDir, clamp, clamp01, damp, dirFromAngles, dot, headingOf, len, lerp, lerp3, madd, ss, wrapAngle } from './math.js';

/** Speeds in units a second. The hawk is 16 units across. */
export const FLIGHT = { coast: 48, top: 165, boost: 265, gale: 300, turnSlow: 1.75, turnFast: 1.15, turnBoost: 0.85, pitch: 1.35, most: 1.3 } as const;
export const MAX = { health: 100, ward: 60, seekers: 4, seekersFull: 12, nova: 3 } as const;

export interface FlyInput {
  /** Right, and nose up: -1..1. */
  x: number; y: number;
  gas: number; brake: number; boost: boolean;
  fire: boolean; seek: boolean; nova: boolean;
  /** Dodge roll: -1 left, 1 right, 0 none. */
  roll: -1 | 0 | 1;
  /** Backflip: a tight loop up and over. */
  flip: boolean;
}
export const noInput = (): FlyInput => ({ x: 0, y: 0, gas: 0, brake: 0, boost: false, fire: false, seek: false, nova: false, roll: 0, flip: false });

export interface Hawk {
  p: Vec3; v: Vec3; heading: number; pitch: number; bank: number; speed: number; basis: Basis;
  turn: number; lift: number;
  /** Boost left, 0..1. Once it runs dry it needs a moment before it works again. */
  fuel: number; dry: boolean; boosting: boolean;
  /** Seconds left of a dodge roll, and which way. */
  roll: number; rollDir: number;
  /** Seconds left of a backflip. */
  flip: number;
  health: number; ward: number; alive: boolean;
  /** Seconds since the last hit; you mend slowly after a while. */
  calm: number; safe: number; bump: number;
  seekers: number; seekerIn: number; novas: number;
  gun: number; side: number;
  /** For drawing: how far the wings are swept back, 0..1, and how hard they beat. */
  sweep: number; beat: number;
}

export const newHawk = (p: Vec3, heading: number): Hawk => ({
  p, v: [0, 0, 0], heading, pitch: 0, bank: 0, speed: 60, basis: basisFromDir(dirFromAngles(heading, 0), 0), turn: 0, lift: 0,
  fuel: 1, dry: false, boosting: false, roll: 0, rollDir: 1, flip: 0, health: MAX.health, ward: 0, alive: true, calm: 9, safe: 3, bump: 0,
  seekers: MAX.seekers, seekerIn: 0, novas: 1, gun: 0, side: 1, sweep: 0.3, beat: 0,
});

export const ROLL = 0.62, FLIP = 1.05;
/** Mid roll or mid flip: nothing can stay locked on. */
export const dodging = (h: Hawk) => h.roll > 0 || h.flip > 0;

/** Moves the hawk. Returns how hard it hit something, 0 for a clear flight. */
export function fly(h: Hawk, i: FlyInput, gale: boolean, dt: number): number {
  if (h.dry && h.fuel > 0.25) h.dry = false;
  h.boosting = i.boost && (gale || (!h.dry && h.fuel > 0));
  if (h.boosting && !gale) { h.fuel = Math.max(0, h.fuel - dt * 0.27); if (h.fuel === 0) h.dry = true; }
  else h.fuel = Math.min(1, h.fuel + dt * (gale ? 0.5 : 0.17));

  const brake = clamp01(i.brake), want = h.boosting ? (gale ? FLIGHT.gale : FLIGHT.boost) : lerp(FLIGHT.coast, FLIGHT.top, clamp01(i.gas)) * (1 - brake);
  h.speed += (want - h.speed) * damp(h.boosting ? 3 : want < h.speed ? 1.1 + brake * 1.6 : 1.7, dt);

  // the stick answers at once; the last bit of smoothing only takes the jitter out
  h.turn = lerp(h.turn, clamp(i.x, -1, 1), damp(11, dt));
  h.lift = lerp(h.lift, clamp(i.y, -1, 1), damp(11, dt));
  const k = ss(60, FLIGHT.top, h.speed), rate = lerp(lerp(FLIGHT.turnSlow, FLIGHT.turnFast, k), FLIGHT.turnBoost, ss(FLIGHT.top, FLIGHT.boost, h.speed));
  h.heading += h.turn * rate * dt;
  h.pitch = clamp(h.pitch + h.lift * FLIGHT.pitch * (rate / FLIGHT.turnFast) ** 0.5 * dt, -FLIGHT.most, FLIGHT.most);
  if (Math.abs(i.y) < 0.05) h.pitch *= 1 - damp(0.9, dt); // levels out by itself
  h.bank = lerp(h.bank, h.turn * 1.05, damp(7, dt));

  if (i.flip && !dodging(h)) h.flip = FLIP;
  h.flip = Math.max(0, h.flip - dt);
  if (i.roll && !dodging(h)) { h.roll = ROLL; h.rollDir = i.roll; }
  h.roll = Math.max(0, h.roll - dt);
  const spin = h.roll > 0 ? 1 - h.roll / ROLL : 0;

  // the edges of the sky turn you round gently instead of hurting you
  const far = Math.hypot(h.p[0], h.p[2]);
  if (far > SKY.radius) h.heading += clamp(wrapAngle(headingOf([-h.p[0], 0, -h.p[2]]) - h.heading), -1, 1) * 2 * ss(SKY.radius, SKY.radius + 250, far) * dt;
  if (h.p[1] > SKY.ceiling && h.pitch > 0) h.pitch *= 1 - damp(4, dt);
  if (h.p[1] < SKY.floor + 30 && h.pitch < 0) h.pitch *= 1 - damp(6 * ss(SKY.floor + 30, SKY.floor, h.p[1]), dt);

  const fwd = dirFromAngles(h.heading, h.pitch), flat = basisFromDir(fwd, 0);
  // a flip flies one full loop and comes out where it went in, so whoever was behind you is now in front
  const over = h.flip > 0 ? (1 - h.flip / FLIP) * Math.PI * 2 : 0, c = Math.cos(over), s = Math.sin(over);
  const nose = madd([fwd[0] * c, fwd[1] * c, fwd[2] * c], flat.up, s), pace = over ? clamp(h.speed, 90, 190) : h.speed;
  const push = madd([nose[0] * pace, nose[1] * pace, nose[2] * pace], flat.right, h.roll > 0 ? h.rollDir * 95 * Math.sin(spin * Math.PI) : 0);
  h.v = lerp3(h.v, push, damp(over ? 16 : 6.5, dt));
  h.p = madd(h.p, h.v, dt);
  if (h.p[1] < SKY.floor) { h.p[1] = SKY.floor; h.v[1] = Math.max(0, h.v[1]); }

  if (over) h.basis = { fwd: nose, right: flat.right, up: madd([flat.up[0] * c, flat.up[1] * c, flat.up[2] * c], fwd, -s) };
  else h.basis = basisFromDir(fwd, h.bank + h.rollDir * (spin * spin * (3 - 2 * spin)) * Math.PI * 2);
  const hover = 1 - ss(20, 70, h.speed);
  h.sweep = lerp(h.sweep, h.boosting ? 1 : 0.75 * ss(60, FLIGHT.top, h.speed), damp(5, dt));
  h.beat = lerp(h.beat, Math.max(hover, brake * 0.8, ss(0.2, 0.9, h.pitch) * 0.5), damp(5, dt));

  h.bump = Math.max(0, h.bump - dt);
  const b = solid(h.p, 5);
  if (!b) return 0;
  // slide off: a graze costs little, flying straight in costs more, nothing kills outright
  const into = Math.max(0, -dot(h.v, b.n));
  h.p = madd(h.p, b.n, b.depth);
  h.v = madd(h.v, b.n, into * 1.35);
  const out = lerp3(fwd, b.n, clamp01(0.12 + into / 260)), l = len(out) || 1;
  h.heading = headingOf(out); h.pitch = clamp(Math.asin(clamp(out[1] / l, -1, 1)), -FLIGHT.most, FLIGHT.most);
  h.speed *= 1 - 0.5 * clamp01(into / 160);
  if (h.bump > 0 || into < 8) return 0;
  h.bump = 0.7;
  return into;
}

export const heightAbove = (h: Hawk) => h.p[1] - groundBelow(h.p[0], h.p[1], h.p[2]);
