// Sounds and music, all synthesised. They wait for the first key or click, as browsers require.
import { createSynth } from 'ygg-engine/audio';
import type { FoeKind } from './foes.js';
import { type Vec3, clamp01, dist } from './math.js';

const LEVEL = { sfx: 0.7, music: 0.42 }, level = { sfx: 7, music: 6 };
type Part = 'pad' | 'harp' | 'tune' | 'drums';
type Parts = Record<Part, GainNode>;
let beds: { rush: GainNode; tone: BiquadFilterNode; hum: OscillatorNode; humG: GainNode } | null = null, parts: Parts | null = null, next = 0, step = 0, heat = 0, playing = false, ear: Vec3 = [0, 0, 0];
const syn = createSynth({ buses: { ...LEVEL }, onUnlock: () => setInterval(tick, 100) });
const now = () => syn.context!.currentTime, S = (k: string, gap: number) => syn.gate(k, gap);
const ring = (f: number, dur: number, gain: number, at = now()) => syn.tone('sfx', 'sine', f, f, dur, gain, at);
/** Quieter with distance. */
const near = (p: Vec3) => clamp01(1.15 - dist(p, ear) / 700) ** 2;

// ── music: a slow, hopeful round in D dorian and its neighbors; drums and tune come in with the fight ──
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const CHORDS = [[50, 57, 62, 65, 69], [48, 55, 60, 64, 67], [46, 53, 58, 62, 65], [53, 57, 60, 65, 69], [50, 57, 62, 65, 69], [55, 59, 62, 67, 71], [46, 53, 58, 62, 65], [48, 55, 60, 64, 67]];
/** Eighths over the eight bars; 0 rests. */
const TUNE = [74, 0, 0, 77, 76, 0, 74, 0, 72, 0, 0, 0, 67, 0, 72, 0, 74, 0, 0, 70, 72, 0, 74, 0, 69, 0, 0, 0, 0, 0, 72, 74, 77, 0, 0, 81, 79, 0, 77, 0, 79, 0, 0, 0, 74, 0, 71, 0, 74, 0, 77, 0, 76, 0, 74, 0, 72, 0, 0, 0, 0, 0, 0, 0];
const E = 60 / 104 / 2;
function voice(part: Part, type: OscillatorType, m: number, t: number, dur: number, gain: number, attack = 0.01, cut = 4000) {
  const c = syn.context!, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(); o.type = type; o.frequency.value = hz(m); f.type = 'lowpass'; f.frequency.value = cut;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0004, t + dur); o.connect(f).connect(g).connect(parts![part]); o.start(t); o.stop(t + dur + 0.05); return o;
}
function drum(t: number, f0: number, f1: number, dur: number, gain: number) { const o = voice('drums', 'sine', 69, t, dur, gain, 0.003); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8); }
function beat(k: number, t: number) {
  const bar = (k >> 3) % 8, e = k & 7, C = CHORDS[bar], turn = (k >> 6) % 2;
  if (e === 0) for (const m of C.slice(0, 4)) for (const d of [-0.06, 0.06]) voice('pad', 'sawtooth', m + d, t, E * 9.5, 0.028, 0.5, 850);
  if (e === 0) voice('pad', 'triangle', C[0] - 12, t, E * 7, 0.16, 0.03, 500);
  const run = [0, 2, 3, 4, 3, 2, 4, 3][e]; voice('harp', 'triangle', C[run] + 12, t, 0.9, 0.055); voice('harp', 'sine', C[run] + 24, t, 0.5, 0.018);
  const n = TUNE[(bar * 8 + e)]; if (n && turn) for (const [y, a] of [['triangle', 0.1], ['sine', 0.05]] as const) { const o = voice('tune', y, n, t, E * 3.4, a, 0.04), v = syn.context!.createOscillator(), vg = syn.context!.createGain(); v.frequency.value = 5.2; vg.gain.value = 5; v.connect(vg).connect(o.detune); v.start(t); v.stop(t + 1.2); }
  if (e === 0 || e === 3 || e === 6) drum(t, 150, 46, 0.32, e ? 0.42 : 0.62); if (e === 4) drum(t, 230, 120, 0.2, 0.3); if (e % 2) voice('drums', 'square', 105 + Math.random() * 4, t, 0.04, 0.012); if (bar % 4 === 3 && e > 4) drum(t, 200 + e * 20, 90, 0.16, 0.3);
}
function tick() {
  const c = syn.context!; if (c.state !== 'running') return; const t = c.currentTime;
  if (!parts) { parts = {} as Parts; const wet = c.createDelay(1), fb = c.createGain(), lp = c.createBiquadFilter(); wet.delayTime.value = E * 1.5; fb.gain.value = 0.38; lp.type = 'lowpass'; lp.frequency.value = 2200; wet.connect(lp).connect(fb).connect(wet); lp.connect(syn.bus('music')); for (const k of ['pad', 'harp', 'tune', 'drums'] as const) { const g = c.createGain(); g.gain.value = 0; g.connect(syn.bus('music')); if (k !== 'drums') { const s = c.createGain(); s.gain.value = 0.35; g.connect(s).connect(wet); } parts[k] = g; } }
  const set = (k: Part, v: number) => parts![k].gain.setTargetAtTime(v, t, 0.9); set('pad', 1); set('harp', playing ? 0.9 : 0.7); set('tune', playing ? 0.75 + heat * 0.25 : 0.9); set('drums', playing ? 0.15 + heat * 0.85 : 0);
  if (next < t) next = t + 0.08; while (next < t + 0.35) { if (level.music) beat(step, next); step++; next += E; }
  if (!beds) { const len = c.sampleRate * 3, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; const s = c.createBufferSource(), rush = c.createGain(), tone = c.createBiquadFilter(), hum = c.createOscillator(), humG = c.createGain(); s.buffer = b; s.loop = true; tone.type = 'bandpass'; tone.Q.value = 0.6; rush.gain.value = humG.gain.value = 0; s.connect(tone).connect(rush).connect(syn.bus('sfx')); s.start(); hum.type = 'triangle'; hum.connect(humG).connect(syn.bus('sfx')); hum.start(); beds = { rush, tone, hum, humG }; }
}

const all = {
  unlock: () => syn.unlock(), sleep: (v: boolean) => (v ? syn.suspend() : syn.resume()),
  volume(k: 'sfx' | 'music', v: number) { level[k] = v; syn.setBusGain(k, LEVEL[k] * (v / 7) ** 1.6); },
  /** Every frame: wind in the wings, and how hot the fight is. */
  fly(p: Vec3, speed: number, boost: boolean, on: boolean, fight: number) {
    ear = p; heat = fight; playing = on; if (!beds) return; const t = now(), k = on ? clamp01(speed / 265) : 0;
    beds.rush.gain.setTargetAtTime(0.02 * +on + 0.13 * k * k + (boost ? 0.07 : 0), t, 0.12); beds.tone.frequency.setTargetAtTime(260 + 1300 * k, t, 0.12); beds.hum.frequency.setTargetAtTime(62 + 90 * k + (boost ? 45 : 0), t, 0.15); beds.humG.gain.setTargetAtTime(on ? 0.035 + 0.03 * k : 0, t, 0.15);
  },
  move() { if (S('move', 0.03)) ring(740, 0.06, 0.07); }, pick() { if (S('pick', 0.05)) { ring(587, 0.14, 0.1); ring(880, 0.22, 0.1, now() + 0.06); } },
  shot(kind: 'bolt' | 'ember' | 'storm') { if (!S('shot', 0.05)) return; const v = 0.9 + Math.random() * 0.2; if (kind === 'storm') syn.noise('sfx', { filter: 'bandpass', f0: 3800 * v, f1: 1500, dur: 0.07, gain: 0.16 }); else if (kind === 'ember') syn.noise('sfx', { filter: 'lowpass', f0: 1500 * v, f1: 300, dur: 0.12, gain: 0.2 }); syn.tone('sfx', 'triangle', 980 * v, 330 * v, 0.09, 0.13); syn.tone('sfx', 'sine', 1960 * v, 990 * v, 0.05, 0.05); },
  feather() { if (S('feather', 0.05)) { syn.noise('sfx', { filter: 'bandpass', f0: 600, f1: 3200, dur: 0.35, gain: 0.26 }); syn.tone('sfx', 'sine', 440, 1320, 0.3, 0.12); } },
  locked() { if (S('locked', 0.15)) { ring(1318, 0.07, 0.09); ring(1760, 0.1, 0.09, now() + 0.06); } },
  orb(p: Vec3) { const g = near(p); if (g > 0.02 && S('orb', 0.06)) syn.tone('sfx', 'sawtooth', 300, 130, 0.16, 0.09 * g); },
  hit(big: boolean) { if (S('hit', 0.04)) { syn.tone('sfx', 'square', big ? 420 : 620, 300, 0.035, 0.05); syn.noise('sfx', { filter: 'highpass', f0: 3000, dur: 0.03, gain: 0.12 }); } },
  burst(p: Vec3) { const g = near(p); if (g > 0.02 && S('burst', 0.05)) { syn.noise('sfx', { filter: 'lowpass', f0: 1800, f1: 160, dur: 0.35, gain: 0.32 * g }); syn.tone('sfx', 'sine', 130, 45, 0.25, 0.3 * g); } },
  zap() { if (S('zap', 0.06)) for (let i = 0; i < 3; i++) syn.noise('sfx', { filter: 'bandpass', f0: 5200 - i * 1200, f1: 900, dur: 0.05, gain: 0.16, at: now() + i * 0.025 }); },
  kill(kind: FoeKind, combo: number, p: Vec3) {
    const t = now(), g = 0.35 + 0.65 * near(p), big = kind === 'galleon' || kind === 'wyrm'; syn.noise('sfx', { filter: 'lowpass', f0: 2600, f1: 90, dur: big ? 1.6 : 0.65, gain: 0.6 * g, at: t }); syn.tone('sfx', 'sine', 170, 34, big ? 1.1 : 0.5, 0.7 * g, t);
    // each kill in a row rings one step higher
    const f = [587, 698, 784, 880, 1047][combo - 1] ?? 1047; ring(f, 0.35, 0.11, t + 0.06); ring(f * 1.5, 0.5, 0.08, t + 0.13);
  },
  ouch(ward: boolean, k: number) { if (S('ouch', 0.06)) { if (ward) { ring(1400, 0.3, 0.12); ring(2100, 0.25, 0.07); } else { syn.noise('sfx', { filter: 'lowpass', f0: 1400, f1: 200, dur: 0.18, gain: 0.3 + k * 0.02 }); syn.tone('sfx', 'triangle', 240, 90, 0.18, 0.35); } } },
  down() { const t = now(); syn.noise('sfx', { filter: 'lowpass', f0: 2200, f1: 70, dur: 1.8, gain: 0.7, at: t }); [587, 523, 440, 294].forEach((f, i) => syn.tone('sfx', 'triangle', f, f * 0.985, 0.5, 0.14, t + 0.15 + i * 0.2)); },
  relic() { const t = now(); [587, 740, 880, 1175, 1480].forEach((f, i) => { ring(f, 0.45, 0.1, t + i * 0.05); syn.tone('sfx', 'triangle', f, f, 0.3, 0.05, t + i * 0.05); }); },
  ring(n: number) { const f = 587 * 2 ** ([0, 2, 4, 7, 9, 12][Math.min(5, n - 1)] / 12); ring(f, 0.5, 0.15); ring(f * 2, 0.6, 0.07, now() + 0.05); },
  roll() { if (S('roll', 0.2)) syn.noise('sfx', { filter: 'bandpass', f0: 500, f1: 2600, dur: 0.4, gain: 0.34 }); }, boost() { if (S('boost', 0.3)) { syn.noise('sfx', { filter: 'bandpass', f0: 300, f1: 2400, dur: 0.6, gain: 0.34 }); syn.tone('sfx', 'sine', 90, 220, 0.4, 0.3); } },
  shaken() { if (S('shaken', 0.2)) { ring(880, 0.12, 0.12); ring(1318, 0.25, 0.12, now() + 0.08); } }, seeker() { const t = now(); for (let i = 0; i < 3; i++) syn.tone('sfx', 'square', 880, 620, 0.1, 0.07, t + i * 0.13); }, warn(fast: boolean) { if (S('warn', fast ? 0.16 : 0.42)) syn.tone('sfx', 'square', fast ? 1046 : 784, fast ? 1046 : 784, 0.05, 0.035); },
  nova() { const t = now(); syn.tone('sfx', 'sine', 60, 420, 0.25, 0.4, t); syn.noise('sfx', { filter: 'lowpass', f0: 5000, f1: 80, dur: 1.9, gain: 0.75, at: t + 0.12 }); syn.tone('sfx', 'sine', 210, 28, 1.3, 0.8, t + 0.12); [294, 440, 587, 880, 1175].forEach((f) => ring(f, 1.6, 0.07, t + 0.2)); },
  wave(boss: boolean) { const t = now() + 0.05; (boss ? [147, 156, 147, 220] : [294, 440, 587]).forEach((f, i) => { for (const d of [1, 1.503]) syn.tone('sfx', 'sawtooth', f * d, f * d, boss ? 0.6 : 0.42, 0.05, t + i * (boss ? 0.28 : 0.16)); }); },
  clear() { const t = now(); [587, 740, 880, 1175].forEach((f, i) => syn.tone('sfx', 'triangle', f, f, i === 3 ? 1 : 0.25, 0.13, t + i * 0.12)); },
};

/** Until the browser lets us make sound, every call is quietly skipped. */
export const sound = Object.fromEntries(Object.entries(all).map(([k, f]) => [k, (...a: unknown[]) => {
  if (syn.context || k === 'unlock' || k === 'volume') (f as (...a: unknown[]) => void)(...a);
}])) as typeof all;
