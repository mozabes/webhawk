// Ties it together: the loop, the screens, and what every happening looks, sounds, and feels like.
import '@fontsource-variable/grenze-gotisch';
import '@fontsource/alegreya-sans/500.css';
import '@fontsource/alegreya-sans/700.css';
import './style.css';
import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { exposeDebug, isHeadless } from 'ygg-engine/headless';
import { createDynamicResolution, scaleFromQuery } from 'ygg-engine/resolution';
import { sound } from './audio.js';
import { Chase } from './camera.js';
import { type Foe, FOES } from './foes.js';
import { Fx } from './fx.js';
import { Game } from './game.js';
import { dodging, noInput } from './hawk.js';
import { createInput } from './input.js';
import { type Vec3, clamp, clamp01, dist, len, lerp, madd } from './math.js';
import { HawkModel, dropFoe, foeModel, poseFoe, poseRelic, relicModel, ringModel } from './models.js';
import { POWERS } from './powers.js';
import { store } from './settings.js';
import { U } from './shade.js';
import { type Choice, hud, menu, say } from './ui.js';
import { World } from './world.js';

const S = store.value, canvas = document.getElementById('view') as HTMLCanvasElement, input = createInput(canvas), game = new Game(S.fierce, S.aimAssist);
const renderer = new T.WebGLRenderer({ canvas, powerPreference: 'high-performance', preserveDrawingBuffer: isHeadless() });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
const world = new World(), fx = new Fx(world.scene), hawk = new HawkModel(), chase = new Chase(); world.scene.add(hawk.root);
const target = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }), composer = new EffectComposer(renderer, target), bloom = new UnrealBloomPass(new T.Vector2(4, 4), 0.26, 0.35, 1.05);
composer.addPass(new RenderPass(world.scene, chase.cam)); composer.addPass(bloom); composer.addPass(new OutputPass());

const res = createDynamicResolution({ scale: 1, min: 0.55, max: 1 }), pinned = scaleFromQuery(0.2, 1, 1); if (pinned !== null || isHeadless()) res.pin(pinned ?? 1);
let size = '';
function fit() {
  const k = Math.min(devicePixelRatio, 1.5) * (Math.round(res.scale * 20) / 20), s = `${innerWidth} ${innerHeight} ${k}`; if (s === size) return; size = s;
  renderer.setPixelRatio(k); renderer.setSize(innerWidth, innerHeight, false); composer.setPixelRatio(k); composer.setSize(innerWidth, innerHeight); chase.cam.aspect = innerWidth / innerHeight; chase.cam.updateProjectionMatrix(); U.res.value.set(innerWidth * k, innerHeight * k);
}

// ── things in the sky and their models ──
const foes = new Map<number, { o: T.Group; f: Foe }>(), relics = new Map<number, T.Group>();
const rings = game.rings.map((r) => { const o = ringModel(r.r); o.position.set(...r.p); o.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3(...r.n)); world.scene.add(o); return o; });
const COLOR = { shade: ['#ff5fae', '#4a2f86'], lancer: ['#ffb03a', '#8d2342'], galleon: ['#ffb347', '#6b3f4f'], wyrm: ['#6ff7d0', '#2f5f86'] } as const;
function dispose(o: T.Object3D) { o.traverse((k) => { const m = k as T.Mesh; if (m.material && !Array.isArray(m.material)) m.material.dispose(); }); }
function sync(t: number, dt: number) {
  for (const f of game.foes) { let e = foes.get(f.id); if (!e) { e = { o: foeModel(f.kind), f }; foes.set(f.id, e); world.scene.add(e.o); } poseFoe(e.o, f, t); if (dt) fx.smoke(f.p, f.hp < f.most * 0.45 ? 0.35 : 0); }
  for (const [id, e] of foes) if (!e.f.alive || !game.foes.includes(e.f)) { world.scene.remove(e.o); dropFoe(e.o); foes.delete(id); }
  for (const r of game.relics) { let o = relics.get(r.id); if (!o) { o = relicModel(r.power); relics.set(r.id, o); world.scene.add(o); } o.position.set(...r.p); poseRelic(o, t, r.age, r.life); }
  for (const [id, o] of relics) if (!game.relics.some((r) => r.id === id)) { world.scene.remove(o); (o.userData.tex as T.Texture).dispose(); dispose(o); relics.delete(id); }
  game.rings.forEach((r, i) => { const k = lerp(rings[i].userData.k ?? 1, r.rest > 0 ? 0.0 : 1, 1 - Math.exp(-5 * dt)); rings[i].userData.k = k; rings[i].visible = k > 0.02; rings[i].scale.setScalar(k); rings[i].rotateZ(dt * 0.4); });
}

// ── what just happened ──
let flash = 0, red = 0, hold = 0;
const rumble = (a: number, b: number, ms: number) => input.raw.rumble(a, b, ms), look = () => (game.on.ember ? 'ember' : game.on.storm ? 'storm' : 'bolt');
function tell() {
  for (const e of game.happened.splice(0)) switch (e.t) {
    case 'shot': sound.shot(look()); fx.muzzle(e.p); rumble(0, 0.1, 40); break;
    case 'feather': sound.feather(); rumble(0.3, 0.3, 130); break;
    case 'orb': sound.orb(e.p); fx.flare(e.p, '#ff4fa3', 7); break;
    case 'seeker': sound.seeker(); rumble(0.5, 0.2, 260); break;
    case 'hit': fx.hit(e.p, COLOR[e.foe.kind][0]); sound.hit(FOES[e.foe.kind].hp > 100); rumble(0, 0.22, 40); break;
    case 'burst': fx.burst(e.p); sound.burst(e.p); break;
    case 'zap': fx.zap(e.a, e.b); sound.zap(); break;
    case 'kill': {
      const big = e.foe.kind === 'galleon' || e.foe.kind === 'wyrm', [a, b] = COLOR[e.foe.kind]; fx.kill(e.p, a, b, big ? 2.4 : 1);
      if (e.foe.kind === 'wyrm') e.foe.trail.forEach((p, i) => i % 2 || fx.kill(p, a, b, 1)); if (e.foe.kind === 'galleon') for (const k of [-24, 22]) fx.kill(madd(e.p, e.foe.dir, k), a, b, 1.5);
      sound.kill(e.foe.kind, e.combo, e.p); rumble(big ? 1 : 0.5, 0.7, big ? 700 : 220); chase.shake(big ? 0.9 : 0.35 * clamp01(1.2 - dist(e.p, game.hawk.p) / 400)); if (big) { hold = 0.09; say(`${FOES[e.foe.kind].name} down`, e.foe.kind === 'wyrm' ? 'You gain a life' : '', 2.4, 'small'); } break;
    }
    case 'ouch': flash = 1; if (!e.ward) red = Math.min(1, red + e.amount / 20); sound.ouch(e.ward, e.amount); chase.shake(0.25 + e.amount / 28); rumble(clamp(0.3 + e.amount / 25, 0, 1), 0.5, 180); break;
    case 'down': fx.kill(game.hawk.p, '#ffc93f', '#1f8f9e', 1.6); sound.down(); chase.shake(1.3); rumble(1, 1, 650); break;
    case 'back': fx.clear(); chase.snap(); say('Back in the air', '', 1.6, 'small'); break;
    case 'locked': sound.locked(); rumble(0, 0.2, 50); break;
    case 'shaken': sound.shaken(); say('Shaken off', '', 1, 'small'); break;
    case 'relicOut': break;
    case 'relic': { const P = POWERS[e.power]; fx.taken(e.p, P.color); sound.relic(); rumble(0.2, 0.5, 160); say(P.name, P.blurb, 1.8, 'small'); break; }
    case 'ring': fx.taken(e.p, '#54efb0'); sound.ring(e.row); rumble(0, 0.4, 90); break;
    case 'ringAll': say('All six rings', 'A relic is waiting ahead', 1.8, 'small'); break;
    case 'nova': fx.nova(e.p); sound.nova(); chase.shake(1); rumble(1, 1, 600); break;
    case 'wave': say(e.boss ? 'Storm Wyrm' : `Wave ${e.n}`, e.boss ? 'Aim for anywhere along its back' : e.galleon ? 'A galleon sails with them' : e.n === 1 ? 'Shades, straight ahead' : e.n === 2 ? 'Lancers have joined them' : '', 2.8); sound.wave(e.boss); break;
    case 'clear': say('Sky is clear', '', 1.8, 'small'); sound.clear(); break;
    case 'over': S.best = Math.max(S.best, game.score); S.bestWave = Math.max(S.bestWave, game.wave); store.save(); setTimeout(over, 1800); break;
  }
}

// ── screens ──
let flying = false, t = 0, lookBack = false;
const lock = () => { if (!input.pad) { const r = canvas.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => {}); } };
const mode = (v: boolean) => { flying = v; document.body.classList.toggle('flying', v); document.getElementById('hud')!.classList.toggle('show', v); if (v) { menu.close(); input.raw.flush(); lock(); } else if (document.pointerLockElement) document.exitPointerLock(); };
const start = () => { game.restart(); fx.clear(); chase.snap(); mode(true); say('Take wing', input.pad ? 'RT gas, RB boost, A fire' : 'W gas, Shift boost, Space or click to fire', 3.4); };
const best = () => (S.best ? `Best flight: ${S.best.toLocaleString('en-US')}, wave ${S.bestWave}` : '');
const title = () => { mode(false); menu.title([['Fly', start], ['Relics', () => menu.relics(title)], ['Controls', () => menu.controls(title)], ['Settings', () => settings(title)]], best()); };
const pause = () => { mode(false); const back = () => mode(true); menu.pause([['Fly on', back], ['Relics', () => menu.relics(pause)], ['Controls', () => menu.controls(pause)], ['Settings', () => settings(pause)], ['Start over', start], ['Leave', title]], back); };
const over = () => { if (!game.over) return; mode(false); menu.over([[game.score.toLocaleString('en-US'), S.best === game.score ? 'points, your best yet' : 'points'], [String(game.wave), 'waves'], [String(game.kills), 'foes']], [['Fly again', start], ['Title', title]]); };
function settings(back: () => void) {
  const flip = (label: string, k: 'diveUp' | 'autoFire' | 'vibration'): Choice => ({ label, options: ['Off', 'On'], at: +S[k], set: (i) => { S[k] = !!i; apply(); } }), ten = Array.from({ length: 11 }, (_, i) => (i ? String(i) : 'Off'));
  menu.settings([
    { label: 'Foes', options: ['Gentle', 'Fair', 'Fierce'], at: S.fierce, set: (i) => { S.fierce = i as 0; apply(); } },
    flip('Push up to dive', 'diveUp'),
    { label: 'Stick strength', options: ten.slice(1), at: S.stick - 1, set: (i) => { S.stick = i + 1; apply(); } },
    { label: 'Aim help', options: ['Off', 'Low', 'High'], at: S.aimAssist, set: (i) => { S.aimAssist = i as 0; apply(); } },
    flip('Fire by itself when lined up', 'autoFire'), flip('Rumble', 'vibration'),
    { label: 'Music', options: ten, at: S.music, set: (i) => { S.music = i; apply(); } }, { label: 'Sounds', options: ten, at: S.sfx, set: (i) => { S.sfx = i; apply(); } },
  ], back);
}
function apply() { game.fierce = S.fierce; game.assist = S.aimAssist; input.raw.vibration = S.vibration; sound.volume('music', S.music); sound.volume('sfx', S.sfx); store.save(); }
apply(); menu.onClick((k) => sound[k]());
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => sound.unlock());
input.raw.onDeviceChange(() => { if (input.pad) sound.unlock(); });
input.raw.onGamepad((on) => { if (!on && flying) pause(); });
let locked = false; document.addEventListener('pointerlockchange', () => { const v = !!document.pointerLockElement; if (locked && !v && flying) pause(); locked = v; });
canvas.addEventListener('click', () => { if (flying && !document.pointerLockElement) lock(); });
document.addEventListener('visibilitychange', () => { sound.sleep(document.hidden); if (document.hidden && flying) pause(); });

// ── the loop ──
const STEP = 1 / 120; let left = 0, last = 0, wasBoost = false, auto: ((g: Game) => ReturnType<typeof noInput>) | null = null; const tips: [T.Vector3, T.Vector3] = [new T.Vector3(), new T.Vector3()];
function frame(ms: number, fixed?: number) {
  const dt = fixed ?? Math.min(0.05, (ms - last) / 1000 || 0); last = ms; res.update(dt); fit(); t += dt; input.raw.update(dt); if (input.pad) sound.unlock();
  if (menu.open) { const d = input.raw.nav(); if (d) menu.nav(d); if (input.raw.buttonPressed(0) || input.raw.take('Enter', 'Space')) menu.press(); else if (input.raw.buttonPressed(1) || input.raw.buttonPressed(9) || input.raw.take('Escape', 'Backspace')) menu.back(); input.raw.clearPresses(); input.raw.takeMouseDelta(); }
  const h0 = game.hawk; let moved = 0;
  if (flying) {
    const c = input.poll(dt, { invert: S.diveUp, stick: S.stick }); if (auto) c.fly = auto(game); lookBack = c.lookBack;
    if (S.autoFire && !c.fly.fire && game.aim(0.05) !== h0.basis.fwd) c.fly.fire = true;
    if ((c.fly.roll || c.fly.flip) && !dodging(h0) && h0.alive) sound.roll();
    if ((hold -= dt) <= 0) for (left += dt; left >= STEP; left -= STEP) { game.step(c.fly, STEP); moved += STEP; c.fly.seek = c.fly.nova = false; c.fly.roll = 0; c.fly.flip = false; }
    if (c.pause && !game.over) pause();
  }
  tell(); const h = game.hawk; flash = Math.max(0, flash - dt * 6); red = Math.max(0, red - dt * 1.6);
  if (h.boosting && !wasBoost && h.alive && flying) { sound.boost(); chase.shake(0.25); rumble(0.4, 0.4, 160); } wasBoost = h.boosting;
  if (flying) { if (game.chased) sound.warn(true); else if (game.threat > 0.12) sound.warn(false); }
  const away = !flying && document.getElementById('title')!.classList.contains('show'), demo = away || (menu.open && !game.time);
  if (demo) chase.title(t, dt); else chase.tick(h, lookBack, moved, t);
  hawk.root.visible = h.alive && !demo; if (hawk.root.visible) { hawk.pose(h, t, flash * 0.6 + (h.safe > 0 && Math.sin(t * 22) > 0.3 ? 0.35 : 0)); hawk.root.updateMatrixWorld(true); hawk.tips(tips); }
  fx.tips.forEach((r, i) => { r.mesh.visible = hawk.root.visible; if (moved && h.alive) r.tick(tips[i].toArray() as Vec3, clamp01((h.boosting ? 0.75 : 0) + Math.abs(h.turn) * clamp01(h.speed / 120) * 0.5 + (h.speed - 110) / 300)); });
  sync(t, moved); fx.tick(flying ? moved : menu.open && !demo ? 0 : dt, demo ? [] : game.shots, look());
  for (const e of foes.values()) e.o.visible = !demo; for (const o of relics.values()) o.visible = !demo;
  world.tick(t, chase.cam.position, demo ? [0, 330, 0] : h.p, h.v, flying && h.alive ? clamp01((len(h.v) - 120) / 150) : 0);
  const fight = Math.min(1, game.foes.filter((f) => dist(f.p, h.p) < 900).length * 0.4); sound.fly(h.p, h.speed, h.boosting, flying && h.alive, fight);
  document.getElementById('hurt')!.style.opacity = String(red * 0.8); if (flying) hud(game, chase.cam, dt, t, input.pad, input.mouse); document.getElementById('marks')!.style.visibility = flying ? '' : 'hidden';
  composer.render(dt);
}
title(); fit(); renderer.compile(world.scene, chase.cam);
document.fonts.load('700 40px "Grenze Gotisch Variable"').finally(() => { frame(performance.now()); document.body.classList.remove('loading'); if (!isHeadless()) renderer.setAnimationLoop((ms) => frame(ms)); });

exposeDebug('__webhawk', {
  game, world, chase, fx, renderer, composer, hawk, res, S, start, title, pause, menu, noInput,
  /** Run n frames of 1/60 s, for tests and pictures. */
  run(n: number) { for (let i = 0; i < n; i++) frame((last || 0) + 1000 / 60, 1 / 60); },
  drive(f: typeof auto) { auto = f; },
});
