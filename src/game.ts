// One flight: the hawk, the foes, every shot, relics, rings, and waves. No drawing and no sound, so a bot can play it.
import { type Fierce, type Foe, type FoeKind, FOES, ORB, SEEKER, attackers, hitSpots, newFoe, rules, stepFoe } from './foes.js';
import { type FlyInput, type Hawk, MAX, fly, newHawk } from './hawk.js';
import { ISLES, SKY, solid } from './isles.js';
import { type Vec3, clamp, dirFromAngles, dist, dot, headingOf, len, madd, norm, rotateToward, scale, segmentSphere, sub } from './math.js';
import { POWERS, POWER_IDS, type PowerId } from './powers.js';

export const GUN = { rate: 9, speed: 640, life: 1.5, damage: 6, spread: 0.004 } as const;
export const FEATHER = { speed: 330, turn: 2.8, life: 5, damage: 46, refill: 6, lock: 0.45, cone: 0.24, range: 950 } as const;
export const NOVA = { r: 330, damage: 120 } as const;
export const LIVES = 3;

export interface Shot { kind: 'bolt' | 'feather' | 'orb' | 'seeker'; p: Vec3; was: Vec3; v: Vec3; life: number; damage: number; target: Foe | null; lost: boolean; alive: boolean; id: number }
export interface Relic { id: number; power: PowerId; p: Vec3; v: Vec3; life: number; age: number }
export interface Ring { p: Vec3; n: Vec3; r: number; rest: number }

/** Things that just happened, for sound, sparks, and lettering. Read once a frame. */
export type Happening =
  | { t: 'shot'; p: Vec3 } | { t: 'feather' | 'orb' | 'seeker' | 'relicOut' | 'ringAll'; p: Vec3 }
  | { t: 'hit'; p: Vec3; foe: Foe } | { t: 'burst'; p: Vec3 } | { t: 'zap'; a: Vec3; b: Vec3 }
  | { t: 'kill'; p: Vec3; foe: Foe; score: number; combo: number }
  | { t: 'ouch'; amount: number; ward: boolean; bump: boolean } | { t: 'down' | 'back' | 'over' | 'locked' | 'shaken' }
  | { t: 'relic'; power: PowerId; p: Vec3 } | { t: 'ring'; p: Vec3; row: number } | { t: 'nova'; p: Vec3 }
  | { t: 'wave'; n: number; boss: boolean; galleon: boolean } | { t: 'clear'; n: number };

const RINGS: Ring[] = [];
for (const [deg, far, y, turn, up] of [[48, 480, 330, 0.34, 14], [165, 500, 260, -0.36, 10], [280, 520, 380, 0.36, -16], [22, 1220, 340, 0.2, 12], [205, 1290, 420, -0.2, -14]]) {
  for (let k = 0; k < 6; k++) {
    const a = deg * Math.PI / 180 + (k - 2.5) * turn * (520 / far) * 0.62, p: Vec3 = [Math.sin(a) * far, y + (k - 2.5) * up + Math.sin(k * 1.3) * 10, -Math.cos(a) * far];
    if (!solid(p, 40)) RINGS.push({ p, n: norm([Math.cos(a) * Math.sign(turn), up / 90 * Math.sign(turn), Math.sin(a) * Math.sign(turn)]), r: 17, rest: 0 });
  }
}

export class Game {
  hawk!: Hawk;
  foes: Foe[] = []; shots: Shot[] = []; relics: Relic[] = []; rings = RINGS;
  /** Seconds left of each timed relic. */
  on: Partial<Record<PowerId, number>> = {};
  wave = 0; nextWave = 3; lives = LIVES; score = 0; kills = 0; combo = 0; comboLeft = 0; downFor = 0; over = false; time = 0;
  /** Your lock, for feathers. */
  target: Foe | null = null; lock = 0;
  happened: Happening[] = [];
  private seekerGap = 6; private dry = 0; private ids = 1; private row = 0; private rowLeft = 0;

  constructor(public fierce: Fierce = 1, public assist: 0 | 1 | 2 = 1) { this.restart(); }

  restart() {
    this.foes = []; this.shots = []; this.relics = []; this.on = {}; this.wave = 0; this.nextWave = 4; this.lives = LIVES; this.score = this.kills = this.combo = this.dry = 0;
    this.over = false; this.time = 0; this.downFor = 0; this.seekerGap = 6; for (const r of this.rings) r.rest = 0;
    this.launch();
  }
  /** You start in line with the first row of rings. */
  private launch() { const a = -0.02; this.hawk = newHawk([Math.sin(a) * 480, 292, -Math.cos(a) * 480], Math.atan2(Math.cos(a), -Math.sin(a))); this.target = null; this.lock = 0; }

  /** The strongest lock on you, 0..1, and whether a seeker is after you. */
  get threat() { return this.foes.reduce((m, f) => Math.max(m, f.lock), 0); }
  get chased() { return this.shots.find((s) => s.kind === 'seeker' && !s.lost); }

  step(i: FlyInput, dt: number) {
    if (this.over) return;
    this.time += dt;
    const slow = this.on.hourglass ? 0.35 : 1;
    if (this.hawk.alive) this.player(i, dt);
    else if ((this.downFor -= dt) <= 0) { this.launch(); this.happened.push({ t: 'back' }); }

    this.seekerGap -= dt * slow;
    let busy = this.foes.filter((f) => f.mood === 'strike').length;
    const w = {
      hawk: this.hawk, fierce: this.fierce, wave: this.wave,
      mayStrike: () => busy < attackers(this.fierce, this.wave) && ++busy > 0,
      mayLock: (f: Foe) => this.wave >= SEEKER.fromWave && this.seekerGap <= 0 && !this.chased && !this.foes.some((o) => o !== f && o.lock > 0),
      orb: (_: Foe, p: Vec3, dir: Vec3, speed: number) => { this.shoot('orb', p, scale(dir, speed), 4.5, ORB.damage); this.happened.push({ t: 'orb', p }); },
      seeker: (f: Foe) => { this.seekerGap = SEEKER.gap * rules(this.fierce).rest; this.shoot('seeker', madd(f.p, f.dir, 8), scale(f.dir, 110), SEEKER.life, SEEKER.damage); this.happened.push({ t: 'seeker', p: f.p }); },
    };
    for (const f of this.foes) stepFoe(f, w, dt * slow);
    this.moveShots(dt, slow);
    this.moveRelics(dt);
    this.foes = this.foes.filter((f) => f.alive); this.shots = this.shots.filter((s) => s.alive);
    if (this.target && !this.target.alive) this.target = null;

    if ((this.comboLeft -= dt) <= 0) this.combo = 0;
    if (!this.foes.length && this.hawk.alive) {
      if (this.wave && this.nextWave > 90) { this.nextWave = 5; this.happened.push({ t: 'clear', n: this.wave }); }
      if ((this.nextWave -= dt) <= 0) this.startWave();
    }
  }

  // ── you ──
  private player(i: FlyInput, dt: number) {
    const h = this.hawk;
    const into = fly(h, i, !!this.on.gale, dt);
    if (into) this.hurt(clamp(into * 0.09, 2, 14), true);
    if (i.roll || i.flip) for (const s of this.shots) if (s.kind === 'seeker' && !s.lost && dist(s.p, h.p) < 230) { s.lost = true; this.happened.push({ t: 'shaken' }); }
    h.safe = Math.max(0, h.safe - dt);
    // after a calm spell you mend, up to half
    if ((h.calm += dt) > 7 && h.health < 50) h.health = Math.min(50, h.health + 4 * dt);
    for (const k of POWER_IDS) if (this.on[k] && (this.on[k]! -= dt) <= 0) delete this.on[k];
    if (h.seekers < MAX.seekers && (h.seekerIn += dt) >= FEATHER.refill) { h.seekers++; h.seekerIn = 0; }

    h.gun -= dt;
    if (i.fire && h.gun <= 0) {
      h.gun = 1 / GUN.rate; h.side = -h.side;
      const aim = this.aim(), from = madd(madd(h.p, h.basis.right, h.side * 2.7), h.basis.fwd, 6);
      for (const a of this.on.trident ? [-0.07, 0, 0.07] : [0]) {
        const d = norm(madd(madd(aim, h.basis.right, a + (Math.random() - 0.5) * GUN.spread), h.basis.up, (Math.random() - 0.5) * GUN.spread));
        this.shoot('bolt', from, madd(scale(d, GUN.speed), h.v, 0.6), GUN.life, GUN.damage);
      }
      this.happened.push({ t: 'shot', p: from });
    }

    let best: Foe | null = null, least: number = FEATHER.cone;
    for (const f of this.foes) for (const q of hitSpots(f)) {
      const v = sub(q, h.p), d = len(v), a = Math.acos(clamp(dot(h.basis.fwd, v) / (d || 1), -1, 1)) * (f === this.target ? 0.7 : 1);
      if (d < FEATHER.range && a < least) { least = a; best = f; }
    }
    if (best !== this.target) { this.target = best; this.lock = 0; }
    if (best) { const was = this.lock; this.lock = Math.min(1, was + dt / FEATHER.lock); if (was < 1 && this.lock >= 1) this.happened.push({ t: 'locked' }); }
    if (i.seek && h.seekers > 0) {
      h.seekers--;
      this.shoot('feather', madd(h.p, h.basis.right, h.side * 4), madd(scale(h.basis.fwd, 90), h.v, 1), FEATHER.life, FEATHER.damage, this.lock >= 1 ? this.target : null);
      this.happened.push({ t: 'feather', p: h.p });
    }
    if (i.nova && h.novas > 0) {
      h.novas--; this.happened.push({ t: 'nova', p: h.p });
      for (const s of this.shots) if (s.kind === 'orb' || s.kind === 'seeker') s.alive = false;
      for (const f of [...this.foes]) if (hitSpots(f).some((q) => dist(q, h.p) < NOVA.r)) this.damage(f, NOVA.damage, f.p);
    }
  }

  /** Where the bolts go. With assist on, a shot that is nearly right is made right; your nose is never moved. */
  aim(cone = [0, 0.03, 0.055][this.assist]): Vec3 {
    const h = this.hawk;
    let out = h.basis.fwd, least = cone;
    for (const f of this.foes) for (const q of hitSpots(f)) {
      const d = dist(q, h.p); if (d > 800) continue;
      const v = norm(sub(madd(q, madd(f.v, h.v, -0.6), d / GUN.speed), h.p)), a = Math.acos(clamp(dot(v, h.basis.fwd), -1, 1));
      if (a < least) { least = a; out = v; }
    }
    return out;
  }

  private shoot(kind: Shot['kind'], p: Vec3, v: Vec3, life: number, damage: number, target: Foe | null = null) {
    this.shots.push({ kind, p: [...p], was: [...p], v, life, damage, target, lost: false, alive: true, id: this.ids++ });
  }

  private hurt(amount: number, bump = false) {
    const h = this.hawk; if (!h.alive || h.safe > 0 && !bump) return;
    amount *= bump ? 1 : rules(this.fierce).hurt; h.calm = 0;
    const soak = Math.min(h.ward, amount); h.ward -= soak; h.health -= amount - soak;
    this.happened.push({ t: 'ouch', amount, ward: soak >= amount, bump });
    if (h.health > 0) return;
    h.health = 0; h.alive = false; this.on = {}; this.combo = 0; this.lives--; this.target = null; this.downFor = 2.8;
    for (const s of this.shots) if (s.kind === 'orb' || s.kind === 'seeker') s.alive = false;
    this.happened.push({ t: 'down' });
    if (this.lives <= 0) { this.over = true; this.happened.push({ t: 'over' }); }
  }

  private damage(f: Foe, amount: number, p: Vec3) {
    if (!f.alive) return;
    f.hp -= amount; f.hurt = 1;
    if (f.hp > 0) return;
    f.alive = false; this.kills++; this.combo = Math.min(5, this.combo + 1); this.comboLeft = 7;
    const score = FOES[f.kind].score * this.combo; this.score += score;
    this.happened.push({ t: 'kill', p: f.p, foe: f, score, combo: this.combo });
    if (f.kind === 'galleon') { this.drop(p); this.drop(madd(f.p, [0, 1, 0], 22), 'heart'); }
    else if (f.kind === 'wyrm') { for (const k of [0, 5, 10]) this.drop(f.trail[k]); this.lives++; }
    else if (Math.random() < 0.3 || ++this.dry > 2) { this.dry = 0; this.drop(f.p); }
  }

  // ── shots ──
  private moveShots(dt: number, slow: number) {
    const h = this.hawk;
    for (const s of this.shots) {
      if (!s.alive) continue;
      const theirs = s.kind === 'orb' || s.kind === 'seeker', k = theirs ? dt * slow : dt;
      if ((s.life -= k) <= 0) { s.alive = false; if (s.kind === 'seeker' || s.kind === 'feather') this.happened.push({ t: 'burst', p: s.p }); continue; }
      if (s.kind === 'feather') {
        // no lock yet: it takes the first foe it sees
        if (!s.target?.alive) s.target = this.foes.find((f) => { const v = sub(f.p, s.p); return dot(norm(v), norm(s.v)) > 0.8 && len(v) < 500; }) ?? null;
        const speed = Math.min(FEATHER.speed, len(s.v) + 320 * k); let d = norm(s.v);
        if (s.target) { const q = hitSpots(s.target).reduce((a, b) => dist(a, s.p) < dist(b, s.p) ? a : b), t = dist(q, s.p) / speed; d = rotateToward(d, norm(sub(madd(q, s.target.v, t * 0.9), s.p)), FEATHER.turn * k); }
        s.v = scale(d, speed);
      } else if (s.kind === 'seeker') {
        const speed = Math.min(SEEKER.speed, len(s.v) + 90 * k); let d = norm(s.v); const to = norm(sub(h.p, s.p));
        if (!h.alive || dot(d, to) < 0) s.lost = true; // once you are past it, it can't turn back
        if (!s.lost) d = rotateToward(d, to, SEEKER.turn * k);
        s.v = scale(d, speed);
      }
      s.was = s.p; s.p = madd(s.p, s.v, k);
      if (s.p[1] < 0 || solid(s.p, 0)) { s.alive = false; this.happened.push({ t: 'burst', p: s.was }); if (s.kind === 'feather' || (s.kind === 'bolt' && this.on.ember)) this.splash(s.was, null, 8); continue; }
      if (theirs) {
        if (h.alive && segmentSphere(s.was, s.p, h.p, (s.kind === 'orb' ? ORB.r : 7))) {
          s.alive = false;
          if (h.roll > 0) this.happened.push({ t: 'shaken' }); // a roll turns shots aside
          else this.hurt(s.damage);
        }
        continue;
      }
      for (const f of this.foes) {
        if (!f.alive || !hitSpots(f).some((q) => segmentSphere(s.was, s.p, q, FOES[f.kind].r + (s.kind === 'feather' ? 4 : 0)))) continue;
        s.alive = false; this.happened.push({ t: 'hit', p: s.p, foe: f });
        this.damage(f, s.damage, s.p);
        if (s.kind === 'feather') this.splash(s.p, f, 20);
        else { if (this.on.ember) this.splash(s.p, f, 7); if (this.on.storm) this.chain(s.p, f); }
        break;
      }
    }
  }
  private splash(p: Vec3, not: Foe | null, amount: number) {
    this.happened.push({ t: 'burst', p });
    for (const f of [...this.foes]) if (f !== not && hitSpots(f).some((q) => dist(q, p) < 45)) this.damage(f, amount, p);
  }
  private chain(p: Vec3, from: Foe) {
    const done = new Set([from]);
    for (let k = 0; k < 3; k++) {
      let next: Foe | null = null, near = 260;
      for (const f of this.foes) if (f.alive && !done.has(f) && dist(f.p, p) < near) { near = dist(f.p, p); next = f; }
      if (!next) return;
      this.happened.push({ t: 'zap', a: p, b: next.p }); done.add(next); p = next.p; this.damage(next, 4, p);
    }
  }

  // ── relics and rings ──
  drop(p: Vec3, power?: PowerId) {
    if (!power) {
      const pool = POWER_IDS.filter((k) => !this.relics.some((r) => r.power === k)), odds = (k: PowerId) => POWERS[k].odds * (k === 'heart' && this.hawk.health < 45 ? 3 : 1);
      let r = Math.random() * pool.reduce((s, k) => s + odds(k), 0);
      power = pool.find((k) => (r -= odds(k)) <= 0) ?? 'ward';
    }
    this.relics.push({ id: this.ids++, power, p: [p[0], clamp(p[1], 60, SKY.ceiling - 40), p[2]], v: [0, 4, 0], life: 40, age: 0 });
    this.happened.push({ t: 'relicOut', p });
  }
  private moveRelics(dt: number) {
    const h = this.hawk;
    for (const r of this.relics) {
      r.age += dt; r.life -= dt;
      const d = dist(r.p, h.p);
      // they drift to you when you come near
      const pull = h.alive && d < 90 ? scale(norm(sub(h.p, r.p)), 60 + len(h.v) * 0.9 * (1 - d / 90)) : ([0, Math.sin(r.age * 1.6) * 3, 0] as Vec3);
      r.v = madd(scale(r.v, Math.exp(-5 * dt)), pull, 1 - Math.exp(-5 * dt)); r.p = madd(r.p, r.v, dt);
      if (h.alive && segmentSphere(madd(h.p, h.v, -dt), h.p, r.p, 15)) { r.life = 0; this.take(r.power); this.happened.push({ t: 'relic', power: r.power, p: r.p }); }
    }
    this.relics = this.relics.filter((r) => r.life > 0);
    if ((this.rowLeft -= dt) <= 0) this.row = 0;
    for (const g of this.rings) {
      if ((g.rest -= dt) > 0 || !h.alive) continue;
      const a = dot(sub(madd(h.p, h.v, -dt), g.p), g.n), b = dot(sub(h.p, g.p), g.n);
      if (a * b > 0 || dist(h.p, g.p) > g.r + 3) continue;
      g.rest = 25; this.row++; this.rowLeft = 6; this.score += 25 * this.row; h.fuel = Math.min(1, h.fuel + 0.34); h.dry = false;
      this.happened.push({ t: 'ring', p: g.p, row: this.row });
      if (this.row === 6) { this.row = 0; this.drop(madd(h.p, h.v, 1.1)); this.happened.push({ t: 'ringAll', p: g.p }); }
    }
  }
  private take(k: PowerId) {
    const h = this.hawk;
    if (POWERS[k].time) this.on[k] = POWERS[k].time;
    if (k === 'heart') h.health = Math.min(MAX.health, h.health + 50);
    if (k === 'ward') h.ward = MAX.ward;
    if (k === 'flock') h.seekers = Math.min(MAX.seekersFull, h.seekers + 6);
    if (k === 'nova') h.novas = Math.min(MAX.nova, h.novas + 1);
    if (k === 'gale') h.fuel = 1;
    this.score += 50;
  }

  // ── waves ──
  startWave(n = this.wave + 1) {
    this.wave = n; this.nextWave = 99;
    const boss = n % 5 === 0, galleon = n % 3 === 0 && !boss, list: FoeKind[] = [];
    if (boss) list.push('wyrm');
    if (galleon) list.push('galleon');
    for (let k = 0; k < (boss ? 2 : Math.min(7, 2 + Math.floor(n * 0.7))); k++) list.push('shade');
    for (let k = 0; k < (n < 2 ? 0 : boss ? 1 : Math.min(4, Math.ceil(n / 3))); k++) list.push('lancer');
    const h = this.hawk, face = headingOf(h.basis.fwd), tough = 1 + Math.max(0, n - 5) * 0.05;
    list.forEach((kind, k) => {
      // they come from ahead of you, far enough off to see them coming
      for (let tries = 0; tries < 30; tries++) {
        const a = face + (Math.random() - 0.5) * 1.6, far = kind === 'galleon' ? 750 : 780 + Math.random() * 300 + k * 25;
        const p = madd(h.p, dirFromAngles(a, 0), far); p[1] = clamp(260 + Math.random() * 280, 120, 640);
        if (tries < 29 && (solid(p, kind === 'galleon' ? 70 : 30) || Math.hypot(p[0], p[2]) > SKY.radius)) continue;
        this.foes.push(newFoe(kind, p, h.p, tough)); break;
      }
    });
    // two relics wait over nearby isles
    const near = ISLES.filter((i) => i.R > 120 && i.kind !== 'tree').sort((a, b) => dist([a.x, a.y, a.z], h.p) - dist([b.x, b.y, b.z], h.p)).slice(0, 4);
    for (let k = 0; k < 2 && this.relics.length < 5; k++) { const i = near.splice((Math.random() * near.length) | 0, 1)[0]; this.drop([i.x + i.R * 0.5, i.y + i.R * 0.55 + 20, i.z]); }
    this.happened.push({ t: 'wave', n, boss, galleon });
  }
}
