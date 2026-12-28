// Lettering, bars, marks, and menus. Everything here is drawn over the sky.
import * as T from 'three';
import { FOES } from './foes.js';
import type { Game } from './game.js';
import { MAX } from './hawk.js';
import { CONTROLS } from './input.js';
import { ISLES } from './isles.js';
import { type Vec3, clamp, clamp01, dist, lerp, madd } from './math.js';
import { POWERS, POWER_IDS, type PowerId } from './powers.js';

const { sin, cos, PI, min, max, hypot, round } = Math;
const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const was = new Map<string, string>();
/** Only touches the page when something changed. */
const html = (id: string, v: string) => { if (was.get(id) !== v) { was.set(id, v); $(id).innerHTML = v; } };
const svg = (path: string, fill: string, cls = '') => `<svg viewBox="0 0 48 48" class="${cls}"><path d="${path}" fill="${fill}"/></svg>`;
export const HAWK_ICON = 'M24 5 28 15 46 20 40 26 30 26 28 34 33 42 24 39 15 42 20 34 18 26 8 26 2 20 20 15Z';
const INK = '#241d4a';

// ── in flight ──
let lag = 1, sayT = 0; const v3 = new T.Vector3();
const marks = $<HTMLCanvasElement>('marks'), M = marks.getContext('2d')!, radar = $<HTMLCanvasElement>('radar'), R = radar.getContext('2d')!;

export const say = (big: string, small = '', secs = 2.2, cls = '') => { const e = $('say'); e.classList.remove('show'); void e.offsetWidth; e.className = `show ${cls}`; e.querySelector('b')!.textContent = big; e.querySelector('span')!.textContent = small; sayT = secs; };

export function hud(g: Game, cam: T.PerspectiveCamera, dt: number, t: number, pad: boolean, mouse: [number, number]) {
  const h = g.hawk; if ((sayT -= dt) < 0) $('say').classList.remove('show');
  html('score', g.score.toLocaleString('en-US')); html('combo', g.combo > 1 ? `${g.combo} in a row` : '');
  html('waveT', g.wave ? `Wave ${g.wave}` : ''); html('left', g.foes.length ? `${g.foes.length} ${g.foes.length === 1 ? 'foe' : 'foes'} left` : '');
  html('lives', svg(HAWK_ICON, '#fff6e6').repeat(max(0, g.lives)));
  const hp = h.health / MAX.health; lag = max(hp, lerp(lag, hp, dt * 2.5));
  const bar = (q: string, k: number) => { (document.querySelector(q) as HTMLElement).style.transform = `scaleX(${clamp01(k)})`; };
  bar('#health .fill', hp); bar('#health .lag', lag); bar('#health .ward', h.ward / MAX.ward); bar('#fuel .fill', h.fuel); $('health').classList.toggle('low', hp < 0.3); $('fuel').classList.toggle('dry', h.dry);
  const on = POWER_IDS.filter((k) => g.on[k]); html('powers', on.map((k) => `<div class="power" id="p-${k}"><svg viewBox="-10 -10 68 68"><circle cx="24" cy="24" r="31" stroke="${INK}" style="stroke-width:12"/><circle cx="24" cy="24" r="31" stroke="${POWERS[k].color}" pathLength="1" stroke-dasharray="1" transform="rotate(-90 24 24)"/><g transform="translate(6 6) scale(.75)"><path d="${POWERS[k].icon}" fill="${POWERS[k].color}"/></g></svg><span>${POWERS[k].name}</span></div>`).join(''));
  for (const k of on) { const c = $(`p-${k}`).querySelectorAll('circle')[1]; c.style.strokeDashoffset = String(1 - g.on[k]! / POWERS[k].time); }
  html('feathers', `${pad ? '<em>X</em>' : '<em>R</em>'}${Array.from({ length: max(MAX.seekers, h.seekers) }, (_, i) => svg(POWERS.flock.icon, '#8ff3ff', i < h.seekers ? '' : 'out')).join('')}`);
  html('novas', `${pad ? '<em>Y</em>' : '<em>F</em>'}${Array.from({ length: max(1, h.novas) }, (_, i) => svg(POWERS.nova.icon, '#ffe48a', i < h.novas ? '' : 'out')).join('')}`);
  const c = g.chased, a = $('alarm'), locking = g.threat; a.classList.toggle('show', h.alive && (!!c || locking > 0.12)); a.classList.toggle('now', !!c);
  if (c) html('alarm', `<b class="big">Seeker behind you</b><span>${pad ? 'Right stick back' : 'X'} to flip, or outrun it</span>`); else if (locking > 0.12) html('alarm', `<b class="big">A lancer has its eye on you</b><span>Turn away, flip, or roll</span>`);
  drawMarks(g, cam, t, pad, mouse); drawRadar(g);
}

function drawMarks(g: Game, cam: T.PerspectiveCamera, t: number, pad: boolean, mouse: [number, number]) {
  const k = min(2, devicePixelRatio), W = round(innerWidth * k), H = round(innerHeight * k); if (marks.width !== W || marks.height !== H) { marks.width = W; marks.height = H; }
  const u = min(W, H) / 900, x = M, h = g.hawk; x.clearRect(0, 0, W, H); x.lineCap = x.lineJoin = 'round'; if (!h.alive) return;
  const at = (p: Vec3) => { v3.set(...p).applyMatrix4(cam.matrixWorldInverse); const z = -v3.z, side = v3.x, up = v3.y; v3.applyMatrix4(cam.projectionMatrix); return { x: (v3.x * 0.5 + 0.5) * W, y: (0.5 - v3.y * 0.5) * H, ok: z > 1 && Math.abs(v3.x) < 0.97 && Math.abs(v3.y) < 0.95, side, up, z }; };
  /** Every line is drawn twice: ink first, then the color. */
  const line = (color: string, w: number, path: () => void) => { x.beginPath(); path(); x.strokeStyle = INK; x.lineWidth = (w + 3.4) * u; x.stroke(); x.strokeStyle = color; x.lineWidth = w * u; x.stroke(); };
  const arrow = (q: { side: number; up: number }, color: string, size: number) => { const a = Math.atan2(-q.up, q.side); x.save(); x.translate(W / 2 + cos(a) * W * 0.42, H / 2 + sin(a) * H * 0.38); x.rotate(a); x.beginPath(); x.moveTo(size * u, 0); x.lineTo(-size * 0.7 * u, -size * 0.75 * u); x.lineTo(-size * 0.3 * u, 0); x.lineTo(-size * 0.7 * u, size * 0.75 * u); x.closePath(); x.lineWidth = 6 * u; x.strokeStyle = INK; x.stroke(); x.fillStyle = color; x.fill(); x.restore(); };

  for (const f of g.foes) {
    const q = at(f.p), color = f.mood === 'strike' || f.kind === 'wyrm' || f.kind === 'galleon' ? '#ff7a5c' : '#ffd9c8';
    if (!q.ok) { arrow(q, color, f.mood === 'strike' ? 19 : 13); continue; }
    // a small tick over each foe, and its health once you have hurt it
    const r = clamp(FOES[f.kind].r * H / q.z * 0.95, 13 * u, 110 * u), y = q.y - r - 10 * u;
    x.beginPath(); x.moveTo(q.x, y + 9 * u); x.lineTo(q.x - 8 * u, y - 4 * u); x.lineTo(q.x + 8 * u, y - 4 * u); x.closePath(); x.lineWidth = 5 * u; x.strokeStyle = INK; x.stroke(); x.fillStyle = color; x.fill();
    if (f.hp < f.most) { const w = (f.most > 100 ? 90 : 34) * u; x.fillStyle = INK; x.fillRect(q.x - w / 2 - 3 * u, y - 19 * u, w + 6 * u, 10 * u); x.fillStyle = '#ff7a5c'; x.fillRect(q.x - w / 2, y - 16 * u, w * f.hp / f.most, 4 * u); }
    if (f === g.target) {
      const L = g.lock, s = r * lerp(1.9, 1.15, L), a = (1 - L) * 0.8; x.save(); x.translate(q.x, q.y); x.rotate(a);
      line(L >= 1 ? '#8ff3ff' : '#ffffff', L >= 1 ? 4 : 2.6, () => { for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { x.moveTo(i * s, j * s * 0.55); x.lineTo(i * s, j * s); x.lineTo(i * s * 0.55, j * s); } }); x.restore();
      // where to shoot to hit it
      const lead = at(madd(f.p, madd(f.v, h.v, -0.6), dist(f.p, h.p) / 640)); if (f.kind !== 'wyrm' && lead.ok) line('#ffe48a', 2.6, () => x.arc(lead.x, lead.y, 9 * u, 0, 7));
    }
  }
  for (const r of g.relics) { const q = at(r.p), P = POWERS[r.power]; if (!q.ok) { if (dist(r.p, h.p) < 900) arrow(q, P.color, 12); } else if (q.z > 160) { x.beginPath(); x.arc(q.x, q.y - 16 * u, 6 * u, 0, 7); x.lineWidth = 5 * u; x.strokeStyle = INK; x.stroke(); x.fillStyle = P.color; x.fill(); } }
  const c = g.chased; if (c) { const q = at(c.p); if (!q.ok) arrow(q, '#ff4a2e', 26); else line('#ff4a2e', 4, () => x.arc(q.x, q.y, (22 + sin(t * 20) * 4) * u, 0, 7)); }
  if (g.threat > 0) { const q = { x: W / 2, y: H / 2 }; x.globalAlpha = 0.85; line('#ff9c6b', 4, () => x.arc(q.x, q.y, 118 * u, -PI / 2, -PI / 2 + g.threat * 2 * PI)); x.globalAlpha = 1; }

  // sights: a near ring and a far cross, so you can read which way you point
  const n = at(madd(h.p, h.basis.fwd, 130)), f = at(madd(h.p, h.basis.fwd, 480));
  if (n.ok) line('rgb(255 246 230 / .9)', 2.6, () => { for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4; x.moveTo(n.x + cos(a - 0.45) * 30 * u, n.y + sin(a - 0.45) * 30 * u); x.arc(n.x, n.y, 30 * u, a - 0.45, a + 0.45); } });
  if (f.ok) line('#fff6e6', 3, () => { for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.moveTo(f.x + i * 5 * u, f.y + j * 5 * u); x.lineTo(f.x + i * 13 * u, f.y + j * 13 * u); } });
  if (!pad && hypot(...mouse) > 0.04) { x.beginPath(); x.arc(W / 2 + mouse[0] * 130 * u, H / 2 - mouse[1] * 130 * u, 5 * u, 0, 7); x.fillStyle = 'rgb(255 246 230 / .75)'; x.fill(); }
}

function drawRadar(g: Game) {
  const h = g.hawk, x = R, far = 1300, c = 160, r = 140, ch = cos(h.heading), sh = sin(h.heading); x.clearRect(0, 0, 320, 320);
  const at = (p: Vec3): [number, number, boolean] => { const dx = p[0] - h.p[0], dz = p[2] - h.p[2], a = (dx * ch + dz * sh) / far * r, b = (-dx * sh + dz * ch) / far * r, l = hypot(a, b); return l > r - 12 ? [c + a / l * (r - 12), c + b / l * (r - 12), false] : [c + a, c + b, true]; };
  x.save(); x.beginPath(); x.arc(c, c, r, 0, 7); x.fillStyle = 'rgb(58 50 130 / .62)'; x.fill(); x.clip();
  for (const i of ISLES) { const [a, b, ok] = at([i.x, i.y, i.z]); if (ok || i.R > 100) { const dx = i.x - h.p[0], dz = i.z - h.p[2]; if (!ok && hypot(dx, dz) - i.R > far) continue; const px = c + (dx * ch + dz * sh) / far * r, py = c + (-dx * sh + dz * ch) / far * r; x.beginPath(); x.arc(ok ? a : px, ok ? b : py, i.R / far * r, 0, 7); x.fillStyle = i.kind === 'tree' ? 'rgb(255 201 63 / .5)' : 'rgb(190 180 255 / .33)'; x.fill(); } }
  x.restore(); x.beginPath(); x.arc(c, c, r, 0, 7); x.strokeStyle = INK; x.lineWidth = 15; x.stroke(); x.strokeStyle = '#fff6e6'; x.lineWidth = 6; x.stroke();
  const dot = (p: Vec3, s: number, color: string) => { const [a, b] = at(p); x.beginPath(); x.arc(a, b, s, 0, 7); x.lineWidth = 6; x.strokeStyle = INK; x.stroke(); x.fillStyle = color; x.fill(); };
  for (const q of g.relics) dot(q.p, 6, POWERS[q.power].color); for (const f of g.foes) dot(f.p, f.kind === 'galleon' || f.kind === 'wyrm' ? 12 : 8, f.mood === 'strike' ? '#ff4a2e' : '#ff9c7a'); const s = g.chased; if (s) dot(s.p, 7, '#fff');
  x.beginPath(); x.moveTo(c, c - 14); x.lineTo(c + 10, c + 11); x.lineTo(c, c + 5); x.lineTo(c - 10, c + 11); x.closePath(); x.lineWidth = 7; x.strokeStyle = INK; x.stroke(); x.fillStyle = '#fff'; x.fill();
}

// ── menus ──
let screen: string | null = null, on: HTMLButtonElement | null = null, goBack: (() => void) | undefined, click = (_: 'move' | 'pick') => {};
const slide = new WeakMap<HTMLButtonElement, (d: 1 | -1) => void>();
const buttons = () => (screen ? [...$(screen).querySelectorAll('button')] : []);
function focus(b: HTMLButtonElement | null, quiet = false) { if (b === on) return; on?.classList.remove('on'); on = b; b?.classList.add('on'); b?.scrollIntoView({ block: 'nearest' }); if (b && !quiet) click('move'); }
export function button(label: string, run: () => void, cls = '') {
  const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.className = cls; b.textContent = label;
  b.onpointermove = () => focus(b); b.onpointerdown = (e) => e.preventDefault(); b.onclick = () => { focus(b, true); click('pick'); run(); }; return b;
}
export interface Choice { label: string; options: string[]; at: number; set: (i: number) => void }
function choice(o: Choice) {
  const b = button('', () => {}, 'setting'), n = document.createElement('span'), v = document.createElement('span'); n.textContent = o.label; b.append(n, v); let i = o.at;
  const put = (k: number) => { i = k; v.textContent = o.options[i]; }; put(i);
  slide.set(b, (d) => { const k = clamp(i + d, 0, o.options.length - 1); if (k !== i) { put(k); o.set(k); click('move'); } }); b.onclick = () => { focus(b, true); put((i + 1) % o.options.length); o.set(i); click('pick'); }; return b;
}
const el = (tag: string, text = '', cls = '') => { const e = document.createElement(tag); e.textContent = text; e.className = cls; return e; };
export type Item = [string, () => void];
const row = (items: Item[]) => { const r = el('div', '', 'row'); r.append(...items.map(([l, f]) => button(l, f))); return r; };
function sheet(parts: HTMLElement[], back?: () => void) { $('sheet').replaceChildren(...parts); open('panel', back); }
function open(id: string | null, back?: () => void) { screen = id; goBack = back; for (const s of ['title', 'panel']) $(s).classList.toggle('show', s === id); on?.classList.remove('on'); on = null; if (id) focus(buttons()[0] ?? null, true); }

export const menu = {
  get open() { return screen !== null; },
  onClick(f: typeof click) { click = f; },
  close: () => open(null),
  title(items: Item[], best: string) { $('titleMenu').replaceChildren(...items.map(([l, f]) => button(l, f))); $('best').textContent = best; open('title'); },
  pause(items: Item[], back: () => void) { sheet([el('h2', 'Resting'), row(items)], back); },
  settings(list: Choice[], back: () => void) { const s = el('div', '', 'settings'); s.append(...list.map(choice)); sheet([el('h2', 'Settings'), s, row([['Back', back]])], back); },
  controls(back: () => void) {
    const t = el('table'); t.innerHTML = `<tr><th></th><th>Gamepad</th><th>Keyboard and mouse</th></tr>${CONTROLS.map(([a, b, c]) => `<tr><td>${c}</td><td>${a}</td><td>${b}</td></tr>`).join('')}`;
    sheet([el('h2', 'Controls'), row([['Back', back]]), t], back);
  },
  relics(back: () => void) {
    const r = el('div', '', 'relics'); r.innerHTML = POWER_IDS.map((k: PowerId) => `<div>${svg(POWERS[k].icon, POWERS[k].color)}<span><b>${POWERS[k].name}</b><br>${POWERS[k].blurb}${POWERS[k].time ? ` for ${POWERS[k].time} seconds` : ''}</span></div>`).join('');
    sheet([el('h2', 'Relics'), el('p', 'Foes drop them, and some wait over the isles. Trident, Ember, and Storm work together.'), r, row([['Back', back]])], back);
  },
  over(facts: [string, string][], items: Item[]) { const f = el('div', '', 'facts'); f.innerHTML = facts.map(([a, b]) => `<div><b class="big">${a}</b>${b}</div>`).join(''); sheet([el('h2', 'Your flight is over'), f, row(items)]); },
  nav(d: 'up' | 'down' | 'left' | 'right') {
    if (!on) return; if ((d === 'left' || d === 'right') && slide.has(on)) { slide.get(on)!(d === 'right' ? 1 : -1); return; }
    const L = buttons(), i = L.indexOf(on) + (d === 'down' || d === 'right' ? 1 : -1); if (L[i]) focus(L[i]);
    else if (d === 'down' || d === 'up') $('sheet').scrollBy({ top: d === 'down' ? 120 : -120 });
  },
  press() { on?.click(); }, back() { if (goBack) { click('move'); goBack(); } },
};
