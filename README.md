# Webhawk

Arcade air combat in a sky of floating isles. You fly a crystal-driven hawk against shades, lancers, galleons, and a storm wyrm every fifth wave, and pick up relics that stack into something ridiculous. Runs in any browser with WebGL 2.

Uses [ygg-engine](../../ygg-engine) (`file:../../ygg-engine`): clone it beside `ygg-games/` and `npm run build` it first.

```bash
npm install
npm run dev        # http://localhost:5183
npm test           # bots fly it and check that the fights stay fair
npm run build
```

## Controls

Gamepad first; everything, menus included, works from the pad.

| | Gamepad | Keyboard and mouse |
|---|---|---|
| Fly | Left stick | Mouse, or A and D |
| Gas | RT | W |
| Boost | RB | Shift |
| Brake, and hover if you hold it | LT | S |
| Fire | A | Space, or left click |
| Seeking feather | X | R, or right click |
| Nova | Y | F |
| Backflip | Right stick back | X |
| Dodge roll | Right stick sideways, or LB | Q and E |
| Look back | B | C |
| Menu | Start | Esc |

Flying works like a real plane: push up to dive, pull back to climb. "Push up to dive" in Settings switches it.

## What keeps it fair

All of it is in `src/foes.ts`, and `scripts/bot.ts` checks it:

- Only a few foes attack at once. The rest circle.
- Foes glow before they shoot, their shots are slow, and they aim a little wrong.
- Only lancers lock on, from wave 3, one at a time. You see the lock fill, and turning away, flipping, or rolling breaks it.
- One seeker in the air at a time. Boost outruns it, and a backflip or a roll shakes it off.
- Aim help straightens your near misses. It never moves your nose.

## Where things are

- `src/game.ts`: one flight: shots, relics, rings, waves, and score, with no drawing
- `src/hawk.ts`: how the hawk flies
- `src/foes.ts`: who you fight and how they think
- `src/isles.ts`: where the isles are and what is solid
- `src/powers.ts`: the relics
- `src/shade.ts`: the stepped light, ink lines, and metal everything shares
- `src/world.ts`: sky, clouds, isles, trees, and buildings
- `src/shapes.ts`, `src/models.ts`: the hawk, the foes, and the relics, all built in code
- `src/fx.ts`: shots, sparks, smoke, and ribbons
- `src/audio.ts`: sounds and music, all synthesized
- `src/input.ts`, `src/camera.ts`, `src/ui.ts`, `src/settings.ts`, `src/main.ts`: the rest

`?scale=0.7` pins the resolution; otherwise it follows your frame rate.

Live: https://mikeobrien.io/webhawk/ (GitHub Pages, deployed by `.github/workflows/pages.yml`).
