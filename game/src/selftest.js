// Headless playtest, run only with ?selftest=1: it drives the real update
// loop with scripted input and reports numbers, so a browser screenshot run
// can prove the maze is solvable and every ending works.

import { bfsPath, isWall, TILE } from "./maze.js";

const idle = { forward: 0, strafe: 0, turn: 0, pitch: 0, run: false, moving: false };
const forward = { ...idle, forward: 1, moving: true };

function step(game, seconds, input = idle) {
  const dt = 1 / 60;
  const frames = Math.round(seconds / dt);
  for (let i = 0; i < frames; i++) game.update(dt, input);
}

export function runSelfTest(game, out) {
  const results = {};
  const check = (name, ok, detail) => { results[name] = { ok: Boolean(ok), detail }; };

  game.newRun(1, 20261212, 0);
  game.frozen = false;
  game.startPlaying();
  const st = game.state;
  check("maze_size_level1", st.maze.size === 11, st.maze.size);
  const keyPath = bfsPath(st.maze, 1, 1, st.key.cell[0], st.key.cell[1]);
  const gatePath = bfsPath(st.maze, 1, 1, st.gate.cell[0], st.gate.cell[1]);
  check("key_reachable", keyPath && keyPath.length > 3, keyPath && keyPath.length);
  check("gate_reachable", gatePath && gatePath.length > 5, gatePath && gatePath.length);
  check("coins_placed", st.coins.length >= 6, st.coins.length);

  // Walk forward for two seconds: the player must move and never enter a wall.
  const startX = st.player.x, startY = st.player.y;
  step(game, 2, forward);
  const walked = Math.hypot(st.player.x - startX, st.player.y - startY);
  const inWall = isWall(st.maze, Math.floor(st.player.x / TILE), Math.floor(st.player.y / TILE));
  check("movement", walked > 1, Number(walked.toFixed(2)));
  check("no_wall_penetration", !inWall, `${st.player.x.toFixed(2)},${st.player.y.toFixed(2)}`);
  check("timer_counts", st.time > 1.9, Number(st.time.toFixed(2)));
  check("oil_drains", st.oil < 100 && st.oil > 90, Number(st.oil.toFixed(2)));
  const exploredCount = st.explored.reduce((a, b) => a + b, 0);
  check("minimap_fills", exploredCount > 12, exploredCount);

  // Collect a coin by standing on it.
  const coin = st.coins[0];
  st.player.x = coin.x; st.player.y = coin.y;
  const scoreBefore = st.score, oilBefore = st.oil;
  step(game, 0.1);
  check("coin_pickup", coin.taken && st.score === scoreBefore + 100 && st.oil > oilBefore,
    `score ${st.score} oil ${st.oil.toFixed(1)}`);

  // Gate without the key stays locked.
  st.player.x = st.gate.x; st.player.y = st.gate.y;
  step(game, 0.1);
  check("gate_locked_without_key", st.mode === "playing", st.mode);

  // Take the key, then the gate wins the level.
  st.player.x = st.key.x; st.player.y = st.key.y;
  step(game, 0.1);
  check("key_pickup", st.hasKey, st.score);
  st.player.x = st.gate.x; st.player.y = st.gate.y;
  step(game, 0.1);
  check("win_at_gate", st.mode === "won", `mode ${st.mode} score ${st.score}`);

  // Next level is a bigger maze.
  game.nextLevel();
  check("level2_bigger", game.state.level === 2 && game.state.maze.size === 13,
    `${game.state.level} size ${game.state.maze.size}`);

  // The guard catches a player it reaches.
  const guard = game.state.guards[0];
  guard.x = game.state.player.x + 0.4;
  guard.y = game.state.player.y;
  step(game, 0.2);
  check("guard_catches", game.state.mode === "caught", game.state.mode);

  // Oil running out ends the run in darkness.
  game.restartLevel();
  game.state.oil = 0.05;
  step(game, 1);
  check("oil_out_dark", game.state.mode === "dark", game.state.mode);

  // Turn-around rotates the player by half a turn.
  game.restartLevel();
  const angleBefore = game.state.player.angle;
  game.turnAround();
  step(game, 0.6);
  const turned = Math.abs(Math.atan2(
    Math.sin(game.state.player.angle - angleBefore),
    Math.cos(game.state.player.angle - angleBefore)));
  check("turn_around", Math.abs(turned - Math.PI) < 0.05, Number(turned.toFixed(3)));

  // Pause freezes the timer.
  game.togglePause();
  const frozenTime = game.state.time;
  step(game, 1, forward);
  check("pause_freezes", game.state.mode === "paused" && game.state.time === frozenTime,
    game.state.mode);
  game.togglePause();

  const passed = Object.values(results).filter((r) => r.ok).length;
  const total = Object.keys(results).length;
  results.summary = { ok: passed === total, detail: `${passed}/${total}` };
  game.frozen = true; // hold the final frame so headless captures can finish
  out.hidden = false;
  out.textContent = JSON.stringify(results, null, 1);
  document.title = `selftest ${passed}/${total}`;
  return results;
}
