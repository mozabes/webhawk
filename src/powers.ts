// The relics you can fly through. Shots stack: Trident, Ember, and Storm all work at once.
export type PowerId = 'trident' | 'ember' | 'storm' | 'ward' | 'heart' | 'gale' | 'flock' | 'hourglass' | 'nova';
export interface Power {
  name: string; blurb: string; color: string;
  /** How long it lasts in seconds; 0 works at once. */
  time: number;
  /** How often it turns up next to the others. */
  odds: number;
  /** Icon, drawn in a 48 by 48 box. */
  icon: string;
}
export const POWERS: Record<PowerId, Power> = {
  trident: { name: 'Trident', blurb: 'Three bolts at a time', color: '#ffc93f', time: 18, odds: 1.2,
    icon: 'M24 4 30 14H27V24H33V15H30L35.5 6 41 15H38V29H27V44H21V29H10V15H7L12.5 6 18 15H15V24H21V14H18Z' },
  ember: { name: 'Ember', blurb: 'Bolts burst into flame', color: '#ff6a2e', time: 18, odds: 1.2,
    icon: 'M25 3C28 13 39 18 39 30A15 15 0 0 1 9 30C9 23 13 20 15 14 18 17 19 20 19 23 24 18 26 11 25 3Z' },
  storm: { name: 'Storm', blurb: 'Lightning jumps between foes', color: '#5fd8ff', time: 18, odds: 1.2,
    icon: 'M28 3 9 27H21L17 45 39 19H26Z' },
  ward: { name: 'Ward', blurb: 'A shield takes the next hits', color: '#9d8bff', time: 0, odds: 1,
    icon: 'M24 3 41 9V23C41 34 34 41 24 45 14 41 7 34 7 23V9Z' },
  heart: { name: 'Heartseed', blurb: 'Mends your hawk', color: '#ff5d86', time: 0, odds: 1.1,
    icon: 'M24 43C12 33 5 26 5 17A10 10 0 0 1 24 12 10 10 0 0 1 43 17C43 26 36 33 24 43Z' },
  gale: { name: 'Gale', blurb: 'Endless boost', color: '#54efb0', time: 12, odds: 0.9,
    icon: 'M4 15H27A5 5 0 1 0 22 9L18 7A10 10 0 1 1 28 20H4ZM4 24H36A8 8 0 1 1 28 34L32 32A4 4 0 1 0 36 29H4Z' },
  flock: { name: 'Flock', blurb: 'Six more seeking feathers', color: '#ff9ed2', time: 0, odds: 1,
    icon: 'M42 5C24 5 11 15 9 32L5 43 9 44 13 36C30 35 41 23 42 5ZM15 32C20 24 26 18 34 13 30 22 24 28 15 32Z' },
  hourglass: { name: 'Hourglass', blurb: 'Foes slow to a crawl', color: '#ffe9b0', time: 9, odds: 0.7,
    icon: 'M9 4H39V10H36C36 18 30 21 27 24 30 27 36 30 36 38H39V44H9V38H12C12 30 18 27 21 24 18 21 12 18 12 10H9Z' },
  nova: { name: 'Nova', blurb: 'One more nova to let loose', color: '#fff3c4', time: 0, odds: 0.6,
    icon: 'M24 2 28 16 40 8 32 20 46 24 32 28 40 40 28 32 24 46 20 32 8 40 16 28 2 24 16 20 8 8 20 16Z' },
};
export const POWER_IDS = Object.keys(POWERS) as PowerId[];
