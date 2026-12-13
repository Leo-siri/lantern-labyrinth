# 🏮 Lantern Labyrinth

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Leo-siri/lantern-labyrinth/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Leo-siri/lantern-labyrinth/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

A maze game about carrying one small light through a big dark place. Every
level is a freshly generated labyrinth: find the brass keys hidden in its dead
ends to unlock the glowing mint exit gate, keep your lantern fed with lamp
oil, and stay ahead of the shadow guards hunting you through the corridors.
The map on the right fills in as you explore — dark corridors are corridors
you have not earned yet.

![Lantern Labyrinth title screen over the first maze](screenshots/1-start.jpg)

## How to play

- **Move:** `WASD` / arrow keys, held to run. Turns answer instantly, and
  pressing back mid-corridor reverses you on the spot.
- **Mouse:** click any explored corridor (or a spot on the minimap) to walk
  there along mapped routes; click unmapped darkness to drop a waypoint
  marker. Clicking your own cell flares the lantern.
- **Lantern flare:** `Space` burns oil for a burst of light that stuns nearby
  shadow guards and reveals a wide ring of corridors. Spend fuel to escape a
  hunt, or save it and run dark.
- **Pause** `P`, **restart level** `R`, **mute** `M`, **confirm** `Enter`.

### The rules that make wrong turns cost something

- 🗝 **Brass keys** hide in far dead ends. The exit gate stays locked until
  every key on the level is found, so the route is never just "head for the
  beacon" — detours are the game.
- 🪔 **Lamp oil** is your clock and your eyesight. The lantern drains as you
  explore and its radius shrinks with the gauge; oil flasks refill it, and
  when it gutters out the run ends.
- 👁 **Shadow guards** patrol, then hunt by corridor when you come within
  their senses (red eyes and a `!` through the fog, a red vignette as they
  close in). Caught means **+15 seconds**, lost oil, and back to the entrance.
- 🗺 **The map fills as you go.** Explored corridors stay dimly lit in your
  memory; keys, oil and guards appear on the minimap once you have seen their
  corridor. The mint exit beacon is always marked — reaching it is the hard
  part.
- **Every level gets harder for a reason:** a bigger maze, more keys forcing
  longer routes, more guards, and more braided loops — shortcuts for you,
  ambush routes for them.

Each level is timed and counted (time, steps, keys, oil, score) against a par
time, and finishing earns a rating (S/A/B/C), stars, and bonuses for speed,
exploration and never being caught.

## Run it

No build step, no dependencies, no network requests. Either:

```sh
node serve.ts        # then open http://localhost:8080
```

or open `game/index.html` directly in desktop Chrome. Add `?seed=anything`
for a reproducible maze, or `?shot=start|play|deep|end&seed=1` for the staged
screenshot scenes.

## Layout

- `game/` — the static game. `index.html` is a thin shell; the source is
  split by job under `game/src/`:
  - `config.js` — tuning, palette, level table
  - `random.js` — seeded RNG (same seed, same labyrinth)
  - `maze.js` — recursive-backtracker generation, braiding, BFS pathfinding
  - `world.js` — run state and rules: movement, keys, oil, guards, scoring
  - `render.js` — canvas drawing: maze, lantern fog, minimap, HUD, screens
  - `input.js` — keyboard + mouse
  - `audio.js` — synthesized sound effects, no audio files
  - `shots.js` — the `?shot=` screenshot scenes, played forward by autopilot
  - `main.js` — boot and game loop
- `screenshots/` — real browser renders of the game (first is the cover);
  `shots.json` lists the scene behind each one.
- `main.ts` — the make.fun hand-in program: copies `game/` and
  `screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes
  `dossier.json` with the vendored `vendor/makefun-game.ts`.
- `serve.ts` — a tiny static server for local play.
- `LICENSE` — MIT.

Verify the hand-in locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
