// Flies the game without drawing it and checks that it stays fair. A lazy pilot must live a good while; a keen one must win.
import { hitSpots } from '../src/foes.ts';
import { Game } from '../src/game.ts';
import { noInput } from '../src/hawk.ts';
import { SKY, solid } from '../src/isles.ts';
import { type Vec3, clamp, dist, headingOf, madd, norm, sub, wrapAngle } from '../src/math.ts';

let bad = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? '  ok ' : ' BAD '} ${what}`); if (!ok) bad++; };
const DT = 1 / 60, mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

type Pilot = 'gentle' | 'weave' | 'keen';
function flight(pilot: Pilot, wave: number, secs: number, fierce: 0 | 1 | 2 = 1) {
  const g = new Game(fierce, 1); let t = 0, hits = 0, locks = 0, seekers = 0, bumps = 0, most = 0, relics = 0, firstDown = 0, nan = false;
  if (wave) { g.step(noInput(), DT); g.startWave(wave); }
  for (; t < secs && !g.over; t += DT) {
    const h = g.hawk, i = noInput(), far = Math.hypot(h.p[0], h.p[2]); let goal: Vec3 | null = null;
    if (pilot === 'keen') {
      const f = [...g.foes].sort((a, b) => dist(a.p, h.p) - dist(b.p, h.p))[0], r = g.relics.find((r) => dist(r.p, h.p) < 500);
      if (r && (!f || dist(f.p, h.p) > 250)) goal = r.p;
      else if (f) { const q = hitSpots(f)[0], d = dist(q, h.p); goal = madd(q, madd(f.v, h.v, -0.6), d / 640); i.gas = d > 220 ? 1 : 0.35; i.brake = d < 120 ? 0.5 : 0; i.fire = true; i.boost = d > 600; }
      if (g.lock >= 1 && Math.random() < DT * 0.7) i.seek = true;
      if (g.chased && dist(g.chased.p, h.p) < 120 && Math.random() < 0.1) { if (Math.random() < 0.5) i.roll = 1; else i.flip = true; }
    } else { i.gas = pilot === 'gentle' ? 0.35 : 0.8; goal = pilot === 'weave' ? madd(h.p, [Math.sin(t * 0.25 + Math.sin(t * 1.1) * 0.9), Math.sin(t * 0.7) * 0.3, Math.cos(t * 0.25 + Math.sin(t * 1.1) * 0.9)], 300) : null; i.x = 0.3; i.y = clamp((560 - h.p[1]) * 0.01 - h.pitch * 2, -1, 1); if (far > 1500) goal = [0, 560, 0]; }
    if (goal) { let d = norm(sub(goal, h.p)); if (solid(madd(h.p, h.basis.fwd, h.speed * 0.8), 12) || solid(madd(h.p, h.basis.fwd, h.speed * 0.4), 12)) d = norm(madd(d, [0, 1, 0], 2)); i.x = clamp(wrapAngle(headingOf(d) - h.heading) * 4, -1, 1); i.y = clamp((Math.asin(d[1]) - h.pitch) * 4, -1, 1); }
    if (pilot !== 'keen') g.hawk.novas = 0;
    g.step(i, DT);
    for (const e of g.happened.splice(0)) { if (e.t === 'ouch') { if (e.bump) bumps++; else hits++; } if (e.t === 'seeker') seekers++; if (e.t === 'relic') relics++; if (e.t === 'down' && !firstDown) firstDown = t; }
    most = Math.max(most, g.foes.filter((f) => f.mood === 'strike').length); if (g.threat > 0) locks += DT;
    nan ||= !h.p.every(Number.isFinite) || g.foes.some((f) => !f.p.every(Number.isFinite)) || h.p[1] < SKY.floor - 1;
  }
  return { first: firstDown || t, t, wave: g.wave, hits, seekers, bumps, most, relics, score: g.score, kills: g.kills, nan, locks };
}
const run = (n: number, f: () => ReturnType<typeof flight>) => { const L = Array.from({ length: n }, f); return { L, m: (k: 'first' | 't' | 'wave' | 'hits' | 'seekers' | 'kills' | 'bumps' | 'relics' | 'most') => mean(L.map((l) => l[k])) }; };

// Each part runs in its own process; scripts/test.mjs starts them side by side.
const [part, a, b] = process.argv.slice(2);
if (part === 'survive') {
  const wave = +a, p = b as Pilot, [least, most] = ({ gentle: { 1: [100, 181], 3: [50, 170], 6: [35, 140] }, weave: { 1: [120, 181], 3: [70, 181], 6: [50, 181] } } as Record<string, Record<number, number[]>>)[p][wave];
  const r = run(10, () => flight(p, wave, 180)), f = r.m('first');
  check(f >= least && f <= most, `wave ${wave}, ${p}, never shooting back: first life lasts ${f.toFixed(0)} s (wants ${least} to ${Math.min(180, most)}), hits a minute ${mean(r.L.map((l) => l.hits / l.t * 60)).toFixed(1)}, seekers ${r.m('seekers').toFixed(1)}, attackers ${r.m('most').toFixed(1)}`);
  check(!r.L.some((l) => l.nan), '  positions stay sane');
} else if (part === 'keen') {
  const f = +a as 0 | 1 | 2, r = run(4, () => flight('keen', 0, 420, f));
  check(f === 2 || r.m('wave') >= 5, `keen pilot, ${['Gentle', 'Fair', 'Fierce'][f]}: wave ${r.m('wave').toFixed(1)}, kills ${r.m('kills').toFixed(0)}, relics ${r.m('relics').toFixed(0)}, hits ${r.m('hits').toFixed(0)}, flew ${r.m('t').toFixed(0)} s, first life ${r.m('first').toFixed(0)} s, bumps ${r.m('bumps').toFixed(0)}`);
} else{ // a seeker must be beatable more than one way
  const chase = (how: 'nothing' | 'boost' | 'roll' | 'flip') => { const g = new Game(); g.step(noInput(), DT); g.hawk.p = [0, 760, 1200]; g.hawk.safe = 0; g.hawk.speed = 160; (g as unknown as { shoot: (k: string, p: Vec3, v: Vec3, l: number, d: number) => void }).shoot('seeker', madd(g.hawk.p, g.hawk.basis.fwd, -220), madd([0, 0, 0], g.hawk.basis.fwd, 170), 6.5, 16); let hit = false, t = 0; g.nextWave = 98; while (t < 7) { const i = noInput(); i.gas = how === 'nothing' ? 0.3 : 1; i.boost = how === 'boost'; const c = g.chased; if (c && dist(c.p, g.hawk.p) < 150) { if (how === 'roll') i.roll = 1; if (how === 'flip') i.flip = true; } g.step(i, DT); hit ||= g.happened.splice(0).some((e) => e.t === 'ouch'); t += DT; } return hit; };
  check(chase('nothing'), 'a seeker hits someone who ignores it'); check(!chase('boost'), 'boost outruns a seeker'); check(!chase('roll'), 'a roll shakes a seeker off'); check(!chase('flip'), 'a backflip shakes a seeker off');
  for (const speed of [0, 50, 165, 265]) {
    const g = new Game(); g.step(noInput(), DT); g.nextWave = 98; const h = g.hawk; h.p = [0, 760, 1200]; h.speed = speed; h.heading = h.pitch = 0; const p = [...h.p] as Vec3; let top = 0, t = 0;
    do { const i = noInput(); i.flip = !t; i.gas = speed > 50 ? 1 : 0; i.boost = speed > 200; i.brake = speed ? 0 : 1; g.step(i, DT); t += DT; top = Math.max(top, h.p[1] - p[1]); } while (h.flip > 0);
    check(top > 20 && top < 90 && dist(h.p, p) < 45 && h.basis.up[1] > 0.95, `a flip at ${speed}: ${top.toFixed(0)} up, ends ${dist(h.p, p).toFixed(0)} from the start, right way up`);
  }
}
process.exit(bad ? 1 : 0);
