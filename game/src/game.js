// Game rules and flow: levels, lantern oil, the brass key, gold-leaf coins,
// the patrolling forest guard, win / caught / lantern-out endings, HUD and
// overlays, plus deterministic staged scenes for screenshots.

import { TILE, generateMaze, placeTreasures, bfsPath, bfsDistances, isWall, moveWithCollision, lineOfSight, cellCenter } from "./maze.js";
import { makeRng } from "./rng.js";
import { Renderer } from "./render.js";
import { InputTracker } from "./input.js";
import { LanternAudio } from "./audio.js";
import { makeStoneTexture, makeGateSprite, makeKeySprite, makeCoinSprite, makeGuardSprite } from "./textures.js";

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export class LenteraGame {
  constructor(elements, options = {}) {
    this.el = elements;
    this.options = options;
    this.audio = new LanternAudio();
    this.artRng = makeRng(424242);
    this.art = {
      stone: makeStoneTexture(this.artRng),
      stoneVariants: [makeStoneTexture(this.artRng), makeStoneTexture(this.artRng), makeStoneTexture(this.artRng)],
      gate: makeGateSprite(this.artRng),
      key: makeKeySprite(),
      coin: makeCoinSprite(),
      guard: [makeGuardSprite(0), makeGuardSprite(1)],
    };
    this.renderer = new Renderer(elements.view, elements.minimap, this.art);
    this.input = new InputTracker(elements, {
      onTurnAround: () => this.turnAround(),
      onPauseKey: () => this.togglePause(),
      onMuteKey: () => this.toggleSound(),
      onRestartKey: () => { if (this.state.mode === "playing") this.restartLevel(); },
      onConfirmKey: () => this.confirm(),
      onStagePress: () => this.audio.ensure(),
    });
    this.frozen = false;
    this.lastFrame = 0;
    this.bindButtons();
    const seed = options.seed ?? Math.floor(Math.random() * 1e9);
    this.newRun(1, seed, 0);
    if (options.shot) this.stageShot(options.shot);
    else if (options.autostart) this.startPlaying();
    else this.showOverlay("menu");
    this.syncHud(true);
  }

  bindButtons() {
    const el = this.el;
    el.btnStart.addEventListener("click", () => { this.audio.ensure(); this.startPlaying(); });
    el.btnNext.addEventListener("click", () => { this.audio.ensure(); this.nextLevel(); });
    el.btnRetry.addEventListener("click", () => { this.audio.ensure(); this.restartLevel(); });
    el.btnResume.addEventListener("click", () => this.togglePause());
    el.btnRestartPause.addEventListener("click", () => this.restartLevel());
    el.btnRestart.addEventListener("click", () => this.restartLevel());
    el.btnPause.addEventListener("click", () => this.togglePause());
    el.btnSound.addEventListener("click", () => this.toggleSound());
  }

  levelConfig(level) {
    return {
      size: Math.min(25, 11 + (level - 1) * 2),
      coins: Math.min(12, 6 + level),
      oilSeconds: 175 + level * 16,
      guardCount: level >= 4 ? 2 : 1,
      guardSpeed: Math.min(3.05, 2.3 + level * 0.13),
    };
  }

  newRun(level, seed, score) {
    const cfg = this.levelConfig(level);
    const rng = makeRng(seed * 7919 + level * 104729);
    const maze = generateMaze(cfg.size, rng);
    const placed = placeTreasures(maze, rng, cfg.coins);
    const startAngle = this.bestOpeningAngle(maze, 1, 1);
    this.state = {
      mode: "menu",
      level,
      seed,
      cfg,
      maze,
      rng,
      player: {
        x: placed.start.x, y: placed.start.y,
        angle: startAngle, pitch: 0, bobPhase: 0, strafeLean: 0,
      },
      gate: placed.gate,
      key: placed.key,
      coins: placed.coins,
      guards: [],
      explored: new Uint8Array(maze.size * maze.size),
      hasKey: false,
      keyTaken: false,
      seenKey: false,
      seenGate: false,
      oil: 100,
      score,
      scoreAtLevelStart: score,
      coinsTaken: 0,
      time: 0,
      guardCloseness: 0,
      turnAnim: null,
      revealTimer: 0,
      heartTimer: 0,
      guardStepTimer: 0,
      ambientTimer: 3,
      footDistance: 0,
      lockedToastAt: -9,
      endReason: null,
    };
    for (let i = 0; i < cfg.guardCount; i++) {
      const start = i === 0 ? placed.guardStart : cellCenter(maze.size - 2, 1);
      this.state.guards.push({
        x: start.x, y: start.y, path: null, pathIndex: 0,
        repathTimer: i * 0.2, patrolTarget: null, phase: i * 1.7,
      });
    }
    this.revealAround();
    this.setObjective("Find the brass key");
    this.syncHud(true);
  }

  bestOpeningAngle(maze, cx, cy) {
    let best = 0, bestLen = -1;
    for (const [dx, dy, angle] of [[1, 0, 0], [0, 1, Math.PI / 2], [-1, 0, Math.PI], [0, -1, -Math.PI / 2]]) {
      let len = 0;
      while (!isWall(maze, cx + dx * (len + 1), cy + dy * (len + 1))) len++;
      if (len > bestLen) { bestLen = len; best = angle; }
    }
    return best;
  }

  startPlaying() {
    if (this.state.mode === "won" || this.state.mode === "caught" || this.state.mode === "dark") {
      this.restartLevel();
      return;
    }
    this.state.mode = "playing";
    this.frozen = false;
    this.showOverlay(null);
    this.audio.ensure();
  }

  restartLevel() {
    const { level, seed, scoreAtLevelStart } = this.state;
    this.newRun(level, seed, scoreAtLevelStart);
    this.state.mode = "playing";
    this.frozen = false;
    this.showOverlay(null);
    this.toast(`Level ${level} — find the brass key`);
  }

  nextLevel() {
    const { level, seed, score } = this.state;
    this.newRun(level + 1, seed, score);
    this.state.mode = "playing";
    this.frozen = false;
    this.showOverlay(null);
    this.toast(`Level ${level + 1} — the maze grows`);
  }

  togglePause() {
    if (this.state.mode === "playing") {
      this.state.mode = "paused";
      this.showOverlay("pause");
    } else if (this.state.mode === "paused") {
      this.state.mode = "playing";
      this.showOverlay(null);
    }
  }

  toggleSound() {
    this.audio.ensure();
    this.audio.setMuted(!this.audio.muted);
    this.el.btnSound.textContent = this.audio.muted ? "Sound off" : "Sound on";
  }

  confirm() {
    if (this.state.mode === "menu") { this.audio.ensure(); this.startPlaying(); }
    else if (this.state.mode === "won") this.nextLevel();
    else if (this.state.mode === "caught" || this.state.mode === "dark") this.restartLevel();
    else if (this.state.mode === "paused") this.togglePause();
  }

  turnAround() {
    if (this.state.mode !== "playing" || this.state.turnAnim) return;
    const p = this.state.player;
    this.state.turnAnim = { from: p.angle, to: p.angle + Math.PI, t: 0, dur: 0.45 };
    this.audio.ensure();
    this.audio.turnAround();
  }

  showOverlay(which) {
    this.el.overlay.hidden = !which;
    this.el.panelMenu.hidden = which !== "menu";
    this.el.panelEnd.hidden = which !== "end";
    this.el.panelPause.hidden = which !== "pause";
  }

  toast(text, ms = 2400) {
    this.el.toast.textContent = text;
    this.el.toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { this.el.toast.hidden = true; }, ms);
  }

  setObjective(text) {
    if (this.el.objective.textContent !== text) this.el.objective.textContent = text;
  }

  revealAround() {
    const st = this.state;
    const pcx = Math.floor(st.player.x / TILE);
    const pcy = Math.floor(st.player.y / TILE);
    for (let cy = pcy - 2; cy <= pcy + 2; cy++) {
      for (let cx = pcx - 2; cx <= pcx + 2; cx++) {
        if (cx < 0 || cy < 0 || cx >= st.maze.size || cy >= st.maze.size) continue;
        const centre = cellCenter(cx, cy);
        const d = Math.hypot(centre.x - st.player.x, centre.y - st.player.y);
        if (d > TILE * 2.35) continue;
        if (d < TILE * 1.05 || lineOfSight(st.maze, st.player.x, st.player.y, centre.x, centre.y)) {
          st.explored[cy * st.maze.size + cx] = 1;
        }
      }
    }
    st.explored[pcy * st.maze.size + pcx] = 1;
    if (st.explored[st.key.cell[1] * st.maze.size + st.key.cell[0]]) st.seenKey = true;
    if (st.explored[st.gate.cell[1] * st.maze.size + st.gate.cell[0]]) st.seenGate = true;
  }

  revealPath(cells, radius = 1) {
    const st = this.state;
    for (const [cx, cy] of cells) {
      for (let y = cy - radius; y <= cy + radius; y++) {
        for (let x = cx - radius; x <= cx + radius; x++) {
          if (x < 0 || y < 0 || x >= st.maze.size || y >= st.maze.size) continue;
          st.explored[y * st.maze.size + x] = 1;
        }
      }
    }
    if (st.explored[st.key.cell[1] * st.maze.size + st.key.cell[0]]) st.seenKey = true;
    if (st.explored[st.gate.cell[1] * st.maze.size + st.gate.cell[0]]) st.seenGate = true;
  }

  update(dt, override = null) {
    const st = this.state;
    if (st.mode === "menu") {
      st.player.angle += dt * 0.045;
      return;
    }
    if (st.mode !== "playing" || this.frozen) return;
    const input = override || this.input.read(dt);
    const p = st.player;

    if (st.turnAnim) {
      const anim = st.turnAnim;
      anim.t += dt;
      const k = Math.min(1, anim.t / anim.dur);
      const ease = k * k * (3 - 2 * k);
      p.angle = anim.from + (anim.to - anim.from) * ease;
      if (k >= 1) st.turnAnim = null;
    } else {
      p.angle += input.turn;
    }
    p.pitch = Math.max(-0.34, Math.min(0.34, p.pitch - input.pitch));
    if (!input.pitch) p.pitch *= Math.exp(-dt * 0.85); // settle back to the horizon

    const speed = input.run ? 5.25 : 3.45;
    const dirX = Math.cos(p.angle), dirY = Math.sin(p.angle);
    const rightX = -dirY, rightY = dirX;
    const vx = (dirX * input.forward + rightX * input.strafe) * speed;
    const vy = (dirY * input.forward + rightY * input.strafe) * speed;
    const beforeX = p.x, beforeY = p.y;
    moveWithCollision(st.maze, p, vx * dt, vy * dt, 0.5);
    const moved = Math.hypot(p.x - beforeX, p.y - beforeY);
    if (moved > 0.001) {
      p.bobPhase += moved * 2.1;
      st.footDistance += moved;
      const stride = input.run ? 2.7 : 2.15;
      if (st.footDistance >= stride) {
        st.footDistance = 0;
        this.audio.step(input.run);
      }
    }
    p.strafeLean += ((input.strafe || 0) - p.strafeLean) * Math.min(1, dt * 7);

    st.time += dt;
    const drain = (100 / st.cfg.oilSeconds) * (input.run && input.moving ? 1.45 : 1);
    st.oil -= drain * dt;
    if (st.oil <= 0) {
      st.oil = 0;
      this.endRun("dark");
      return;
    }

    st.revealTimer -= dt;
    if (st.revealTimer <= 0) {
      st.revealTimer = 0.12;
      this.revealAround();
    }

    this.checkPickups();
    if (st.mode !== "playing") return;
    this.updateGuards(dt);
    if (st.mode !== "playing") return;

    // Heartbeat and guard footsteps quicken as the keeper closes in.
    if (st.guardCloseness > 0.04) {
      st.heartTimer -= dt;
      if (st.heartTimer <= 0) {
        st.heartTimer = 1.18 - st.guardCloseness * 0.76;
        this.audio.heartbeat(st.guardCloseness);
      }
      st.guardStepTimer -= dt;
      if (st.guardStepTimer <= 0) {
        st.guardStepTimer = 0.62 - st.guardCloseness * 0.3;
        this.audio.guardStep(st.guardCloseness);
      }
    }
    st.ambientTimer -= dt;
    if (st.ambientTimer <= 0) {
      st.ambientTimer = 3.5 + st.rng.next() * 6;
      this.audio.ambience(st.rng);
    }

    if (st.guardCloseness > 0.62) this.setObjective("The forest guard is near — run!");
    else if (st.hasKey) this.setObjective("Unlock the glowing gate");
    else if (st.seenKey) this.setObjective("The brass key is on your map");
    else this.setObjective("Find the brass key");
    this.syncHud();
  }

  checkPickups() {
    const st = this.state;
    const p = st.player;
    for (const coin of st.coins) {
      if (coin.taken) continue;
      if (Math.hypot(coin.x - p.x, coin.y - p.y) < 0.95) {
        coin.taken = true;
        st.coinsTaken++;
        st.score += 100;
        st.oil = Math.min(100, st.oil + 7);
        this.audio.coin();
        this.toast("Gold-leaf coin  +100 score  +oil", 1500);
      }
    }
    if (!st.hasKey && Math.hypot(st.key.x - p.x, st.key.y - p.y) < 1.05) {
      st.hasKey = true;
      st.keyTaken = true;
      st.seenKey = true;
      st.score += 250;
      this.audio.key();
      this.toast("Brass key found!  Now reach the glowing gate", 2800);
      this.setObjective("Unlock the glowing gate");
    }
    if (Math.hypot(st.gate.x - p.x, st.gate.y - p.y) < 1.25) {
      if (st.hasKey) {
        const timeBonus = Math.max(0, Math.round((300 - st.time) * 2));
        st.score += 500 + Math.round(st.oil * 5) + timeBonus;
        this.audio.gateOpen();
        this.endRun("won");
      } else if (st.time - st.lockedToastAt > 2.6) {
        st.lockedToastAt = st.time;
        st.seenGate = true;
        this.audio.gateLocked();
        this.toast("The gate is locked — find the brass key first", 2600);
      }
    }
  }

  updateGuards(dt) {
    const st = this.state;
    const p = st.player;
    const pcx = Math.floor(p.x / TILE), pcy = Math.floor(p.y / TILE);
    let nearest = Infinity;
    for (const guard of st.guards) {
      const gcx = Math.floor(guard.x / TILE), gcy = Math.floor(guard.y / TILE);
      guard.repathTimer -= dt;
      if (guard.repathTimer <= 0) {
        guard.repathTimer = 0.45;
        const dist = bfsDistances(st.maze, gcx, gcy);
        const toPlayer = dist[pcy * st.maze.size + pcx];
        const hunting = toPlayer >= 0 && toPlayer <= 10;
        let target = null;
        if (hunting) {
          target = [pcx, pcy];
          guard.patrolTarget = null;
        } else {
          if (!guard.patrolTarget ||
              (guard.patrolTarget[0] === gcx && guard.patrolTarget[1] === gcy)) {
            const floors = [];
            for (let y = 1; y < st.maze.size - 1; y++) {
              for (let x = 1; x < st.maze.size - 1; x++) {
                if (!isWall(st.maze, x, y)) floors.push([x, y]);
              }
            }
            guard.patrolTarget = st.rng.pick(floors);
          }
          target = guard.patrolTarget;
        }
        guard.path = bfsPath(st.maze, gcx, gcy, target[0], target[1]);
        guard.pathIndex = guard.path && guard.path.length > 1 ? 1 : 0;
        guard.hunting = hunting;
      }
      let tx = null, ty = null;
      const directDist = Math.hypot(p.x - guard.x, p.y - guard.y);
      if (guard.hunting && directDist < TILE * 1.6 &&
          lineOfSight(st.maze, guard.x, guard.y, p.x, p.y)) {
        tx = p.x; ty = p.y;
      } else if (guard.path && guard.pathIndex < guard.path.length) {
        const [cx, cy] = guard.path[guard.pathIndex];
        const centre = cellCenter(cx, cy);
        tx = centre.x; ty = centre.y;
        if (Math.hypot(tx - guard.x, ty - guard.y) < 0.28) guard.pathIndex++;
      }
      if (tx !== null) {
        const dx = tx - guard.x, dy = ty - guard.y;
        const len = Math.hypot(dx, dy) || 1;
        const speed = st.cfg.guardSpeed * (guard.hunting ? 1.12 : 0.72);
        moveWithCollision(st.maze, guard, (dx / len) * speed * dt, (dy / len) * speed * dt, 0.46);
      }
      nearest = Math.min(nearest, Math.hypot(p.x - guard.x, p.y - guard.y));
      if (nearest < 0.95) {
        this.audio.caught();
        this.endRun("caught");
        return;
      }
    }
    st.guardCloseness = Math.max(0, Math.min(1, 1 - (nearest - 1) / 11));
  }

  endRun(reason) {
    const st = this.state;
    st.mode = reason;
    st.endReason = reason;
    const el = this.el;
    if (reason === "won") {
      el.endKicker.textContent = "The gate opens";
      el.endTitle.textContent = "You escaped!";
      el.endText.textContent = "Lantern high, key warm in your hand — the forest lets you go, and a bigger maze waits beyond the trees.";
      el.btnNext.hidden = false;
      el.btnNext.textContent = `Next level ${st.level + 1}`;
      el.btnRetry.textContent = "Replay this level";
    } else if (reason === "caught") {
      el.endKicker.textContent = "A red lantern finds you";
      el.endTitle.textContent = "Caught by the guard";
      el.endText.textContent = "The keeper takes your lantern and walks you back to the forest edge. The key is still out there.";
      el.btnNext.hidden = true;
      el.btnRetry.textContent = "Try again";
    } else {
      el.endKicker.textContent = "The flame shrinks to a spark";
      el.endTitle.textContent = "Your lantern went out";
      el.endText.textContent = "Darkness folds over the mossy stones. Gather gold-leaf coins to feed the oil, and keep moving.";
      el.btnNext.hidden = true;
      el.btnRetry.textContent = "Try again";
      this.audio.lanternOut();
    }
    el.endStats.textContent =
      `Level ${st.level}  ·  Score ${st.score}  ·  Time ${formatTime(st.time)}  ·  Coins ${st.coinsTaken}/${st.coins.length}`;
    this.showOverlay("end");
    this.syncHud(true);
  }

  syncHud(force = false) {
    const st = this.state;
    const el = this.el;
    const stamp = `${st.level}|${st.score}|${Math.floor(st.time)}|${st.coinsTaken}|${st.hasKey}|${Math.round(st.oil)}`;
    if (!force && stamp === this.hudStamp) return;
    this.hudStamp = stamp;
    el.hudLevel.textContent = `Level ${st.level}`;
    el.hudScore.textContent = `Score ${st.score}`;
    el.hudTime.textContent = `Time ${formatTime(st.time)}`;
    el.hudCoins.textContent = `Coins ${st.coinsTaken}/${st.coins.length}`;
    el.hudKey.textContent = st.hasKey ? "Key held" : "Key —";
    el.hudKey.classList.toggle("got", st.hasKey);
    el.hudKey.classList.toggle("dim", !st.hasKey);
    el.oilFill.style.width = `${Math.max(0, st.oil).toFixed(1)}%`;
    el.oilFill.classList.toggle("low", st.oil < 28);
    el.panelGoal.textContent = st.hasKey
      ? "Key in hand — reach the glowing gate before the oil dies."
      : "Find the brass key, then escape through the glowing gate.";
  }

  frame(now) {
    const dt = Math.min(0.05, this.lastFrame ? (now - this.lastFrame) / 1000 : 0.016);
    this.lastFrame = now;
    this.update(dt);
    this.renderer.draw(this.state, now);
    // Staged screenshot scenes settle after a few frames and then hold still,
    // so a headless capture is fast and the staged numbers never drift.
    this.framesDrawn = (this.framesDrawn || 0) + 1;
    if (this.frozen && this.framesDrawn > 8) return;
    requestAnimationFrame((t) => this.frame(t));
  }

  start() {
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---- deterministic staged scenes for screenshots -------------------------
  longestCorridorView() {
    const st = this.state;
    let best = null;
    for (let y = 1; y < st.maze.size - 1; y++) {
      for (let x = 1; x < st.maze.size - 1; x++) {
        if (isWall(st.maze, x, y)) continue;
        for (const [dx, dy, angle] of [[1, 0, 0], [0, 1, Math.PI / 2], [-1, 0, Math.PI], [0, -1, -Math.PI / 2]]) {
          let len = 0;
          while (!isWall(st.maze, x + dx * (len + 1), y + dy * (len + 1))) len++;
          // A side opening makes the corridor read as a maze, not a tunnel.
          let sides = 0;
          for (let i = 1; i <= len; i++) {
            if (!isWall(st.maze, x + dx * i + dy, y + dy * i + dx)) sides++;
            if (!isWall(st.maze, x + dx * i - dy, y + dy * i - dx)) sides++;
          }
          const value = len * 2 + sides;
          if (len >= 3 && (!best || value > best.value)) {
            best = { x, y, dx, dy, angle, len, value };
          }
        }
      }
    }
    return best;
  }

  stageShot(shot) {
    const st = this.state;
    this.frozen = true;
    st.mode = "playing";
    this.showOverlay(null);
    const pathToKey = bfsPath(st.maze, 1, 1, st.key.cell[0], st.key.cell[1]) || [[1, 1]];
    const pathToGate = bfsPath(st.maze, 1, 1, st.gate.cell[0], st.gate.cell[1]) || [[1, 1]];

    if (shot === 1 || shot === 4) {
      const view = this.longestCorridorView();
      const centre = cellCenter(view.x, view.y);
      st.player.x = centre.x; st.player.y = centre.y;
      // A slight angle across the corridor shows both walls and the junction depth.
      st.player.angle = view.angle + 0.17;
      // The brass key glints at the corridor's end, a coin nearer the lantern,
      // and the rest of the run is already counted in the HUD.
      const keyAhead = cellCenter(view.x + view.dx * Math.min(3, view.len), view.y + view.dy * Math.min(3, view.len));
      if (shot === 1) { st.key.x = keyAhead.x; st.key.y = keyAhead.y; }
      const ahead = cellCenter(view.x + view.dx * Math.min(2, view.len), view.y + view.dy * Math.min(2, view.len));
      if (st.coins[0]) {
        st.coins[0].x = ahead.x - view.dy * 0.55;
        st.coins[0].y = ahead.y + view.dx * 0.55;
        st.coins[0].taken = false;
      }
      st.coins.slice(1, 4).forEach((coin) => { coin.taken = true; });
      st.coinsTaken = 3;
      st.score = 350; st.time = 47; st.oil = 72;
      this.revealPath(pathToKey.slice(0, 11), 1);
      this.revealAround();
      this.setObjective("Find the brass key");
      if (shot === 4) {
        st.mode = "menu";
        st.score = 0; st.time = 0; st.oil = 100; st.coinsTaken = 0;
        st.coins.forEach((coin) => { coin.taken = false; });
        this.showOverlay("menu");
      }
    } else if (shot === 2) {
      const idx = Math.max(0, pathToGate.length - 3);
      const [cx, cy] = pathToGate[idx];
      const centre = cellCenter(cx, cy);
      st.player.x = centre.x; st.player.y = centre.y;
      st.player.angle = Math.atan2(st.gate.y - centre.y, st.gate.x - centre.x);
      st.hasKey = true; st.keyTaken = true; st.seenGate = true; st.seenKey = true;
      st.coins.slice(0, 5).forEach((coin) => { coin.taken = true; });
      st.coinsTaken = 5;
      st.score = 1100; st.time = 96; st.oil = 64;
      // The guard is far behind; this frame is about the gate and the key.
      st.guards.forEach((guard) => { guard.x = cellCenter(1, 1).x; guard.y = cellCenter(1, 1).y; });
      this.revealPath(pathToGate, 1);
      this.revealAround();
      this.setObjective("Unlock the glowing gate");
    } else if (shot === 3) {
      const view = this.longestCorridorView();
      const centre = cellCenter(view.x, view.y);
      st.player.x = centre.x; st.player.y = centre.y;
      st.player.angle = view.angle;
      const guardCell = cellCenter(
        view.x + view.dx * Math.min(2, view.len),
        view.y + view.dy * Math.min(2, view.len));
      if (st.guards[0]) { st.guards[0].x = guardCell.x; st.guards[0].y = guardCell.y; }
      st.guardCloseness = 0.78;
      st.coins.slice(0, 2).forEach((coin) => { coin.taken = true; });
      st.coinsTaken = 2;
      st.score = 520; st.time = 74; st.oil = 38;
      this.revealPath(pathToKey.slice(0, 9), 1);
      this.revealAround();
      this.setObjective("The forest guard is near — run!");
    }
    this.syncHud(true);
  }
}
