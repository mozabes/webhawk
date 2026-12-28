// Gamepad first. Turns devices into what the hawk understands; nothing else knows about buttons.
//   LS fly    RT gas    RB boost    LT brake and hover    LB dodge roll
//   A fire    X feather    Y nova    B look back    RS back to flip, sideways to roll    Start menu
import { PAD, createInput as createRaw, shapeStick } from 'ygg-engine/input';
import type { FlyInput } from './hawk.js';
import { clamp, damp } from './math.js';

export interface Controls { fly: FlyInput; lookBack: boolean; pause: boolean }

export function createInput(canvas: HTMLElement) {
  const raw = createRaw({ target: canvas, navDelay: 0.35, navRate: 0.13, navThreshold: 0.5 });
  const b = (i: number) => raw.button(i), e = (i: number) => raw.buttonPressed(i);
  const mouse: [number, number] = [0, 0]; let ready = true;
  return {
    raw,
    get pad() { return raw.device === 'gamepad'; },
    get mouse() { return mouse; },
    poll(dt: number, o: { invert: boolean; stick: number }): Controls {
      const flip = o.invert ? -1 : 1, gain = 0.7 + o.stick * 0.06;
      const [sx, sy] = shapeStick(...raw.stick('left'), { dead: 0.12, outer: 0.95, curve: 1.45 }), [rx, ry] = shapeStick(...raw.stick('right'), { dead: 0.16, outer: 0.95, curve: 1 });
      // tricks are a flick of the right stick; it has to come back to the middle before the next one
      const flick = ready && Math.hypot(rx, ry) > 0.65, wide = Math.abs(rx) > Math.abs(ry), over = flick && !wide && ry < 0;
      if (flick) ready = false; else if (Math.hypot(rx, ry) < 0.3) ready = true;
      // the mouse moves a stick that drifts back to the middle
      const [mx, my] = raw.takeMouseDelta(), back = 1 - damp(1.4, dt);
      mouse[0] = clamp((mouse[0] + mx * 0.0026) * back, -1, 1); mouse[1] = clamp((mouse[1] - my * 0.0026) * back, -1, 1);
      const x = sx + mouse[0] + (raw.held('KeyD', 'ArrowRight') ? 1 : 0) - (raw.held('KeyA', 'ArrowLeft') ? 1 : 0), y = (sy + mouse[1]) * flip + (raw.held('ArrowUp') ? 1 : 0) * flip - (raw.held('ArrowDown') ? 1 : 0) * flip;
      const click = raw.locked && raw.takeClick(2), roll = e(PAD.LB) ? (sx < -0.1 ? -1 : 1) : raw.pressed('KeyQ') ? -1 : raw.pressed('KeyE') ? 1 : flick && wide ? (rx < 0 ? -1 : 1) : 0;
      const c: Controls = {
        fly: {
          x: clamp(x * gain, -1, 1), y: clamp(y * gain, -1, 1), roll, flip: over || raw.pressed('KeyX'),
          gas: Math.max(raw.trigger('right'), raw.held('KeyW') ? 1 : 0), brake: Math.max(raw.trigger('left'), raw.held('KeyS') ? 1 : 0), boost: b(PAD.RB) || raw.held('ShiftLeft', 'ShiftRight'),
          fire: b(PAD.A) || raw.held('Space') || (raw.locked && raw.mouseHeld(0)), seek: e(PAD.X) || raw.pressed('KeyR') || click, nova: e(PAD.Y) || raw.pressed('KeyF'),
        },
        lookBack: b(PAD.B) || raw.held('KeyC'), pause: e(PAD.Start) || raw.pressed('Escape', 'KeyP'),
      };
      raw.clearPresses(); return c;
    },
  };
}
export type Input = ReturnType<typeof createInput>;

/** What each control does, for the menu: gamepad, keyboard and mouse, what. */
export const CONTROLS: [string, string, string][] = [
  ['Left stick', 'Mouse, or A and D', 'Fly'],
  ['RT', 'W', 'Gas'],
  ['RB', 'Shift', 'Boost'],
  ['LT', 'S', 'Brake, and hover if you hold it'],
  ['A', 'Space, or left click', 'Fire'],
  ['X', 'R, or right click', 'Seeking feather'],
  ['Y', 'F', 'Nova'],
  ['Right stick back', 'X', 'Backflip'],
  ['Right stick sideways, or LB', 'Q and E', 'Dodge roll'],
  ['B', 'C', 'Look back'],
  ['Start', 'Esc', 'Menu'],
];
