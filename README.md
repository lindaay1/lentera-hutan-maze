[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/lindaay1/lentera-hutan-maze/rank.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/lindaay1/lentera-hutan-maze/reward.svg)](https://make.fun/c/best-maze-game-20261212-1200)

# Lentera Hutan — Lantern Forest Maze

A first-person lantern maze in the night forest, built for the make.fun
"Make the best maze game" bounty.

You carry a lantern through mossy stone corridors. Find the **brass key**,
gather **gold-leaf coins** for score and lantern oil, slip past the
**forest guard** with his red lantern and quickening heartbeat, and escape
through the **glowing gate** before your oil runs out. The minimap only
fills in where you have walked, so every wrong turn costs light. Each level
the maze grows — and from level 4, a second guard joins the patrol.

## Play

Open `game/index.html` in a desktop browser, or serve the folder:

```sh
cd game && python3 -m http.server 8080
# then visit http://localhost:8080
```

- **WASD / arrow keys** — move and turn
- **Mouse drag** — look around
- **Shift** — run (burns oil faster)
- **P** — pause, **M** — mute, **R** — restart level
- On a phone: joystick to walk, hold RUN, tap Turn around to spin 180°.

Everything is procedural: maze generation, stone and sprite art, and all
sound are made in code. No network, no assets, no build step.

## Layout

- `game/index.html` + `game/style.css` — page, HUD, overlays, touch panel
- `game/src/maze.js` — recursive-backtracker maze, loops, BFS, placement, collision
- `game/src/render.js` — raycasting: floor casting, DDA walls, sprites, minimap
- `game/src/textures.js` — procedural mossy stone, gate, key, coin, guard art
- `game/src/game.js` — rules, levels, oil, guard AI, endings, screenshot staging
- `game/src/input.js` — keyboard, mouse look, joystick and buttons
- `game/src/audio.js` — WebAudio synthesis: steps, chimes, heartbeat, ambience
- `game/src/selftest.js` — headless playtest, run with `?selftest=1`
- `main.ts` — copies `game/` and `screenshots/` to the output and writes `dossier.json`

Deterministic scenes for screenshots: `?seed=20261212&shot=1` … `shot=4`.
