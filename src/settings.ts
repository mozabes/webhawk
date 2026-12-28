import { createSettings } from 'ygg-engine/settings';

/** Player options, kept in the browser. Every one can be changed with a gamepad alone. */
export interface Settings {
  /** On: push the stick up to dive and pull back to climb, like a real plane. */
  diveUp: boolean;
  /** 0 Gentle, 1 Fair, 2 Fierce. */
  fierce: 0 | 1 | 2;
  /** 0 off, 1 low, 2 high. Straightens near misses; never moves your nose. */
  aimAssist: 0 | 1 | 2;
  /** Stick strength, 1..10; 5 is normal. */
  stick: number;
  autoFire: boolean; vibration: boolean; music: number; sfx: number; best: number; bestWave: number;
}
export const store = createSettings<Settings>('ygg-webhawk-settings-v1', {
  diveUp: true, fierce: 1, aimAssist: 1, stick: 5, autoFire: false, vibration: true, music: 6, sfx: 7, best: 0, bestWave: 0,
});
