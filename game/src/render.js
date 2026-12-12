// First-person raycasting renderer: explicit floor casting over dark forest
// soil, DDA wall columns with procedural mossy stone, billboard sprites with
// a depth buffer, a lantern vignette that narrows as oil runs low, and the
// fog-of-war minimap that fills in where the player has walked.

import { TILE, isWall } from "./maze.js";
import { valueNoise } from "./rng.js";

export const EYE = 1.15;
export const WALL_H = 2.65;

export class Renderer {
  constructor(canvas, minimapCanvas, art) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.map = minimapCanvas;
    this.mapCtx = minimapCanvas.getContext("2d");
    this.art = art;
    this.floorCanvas = document.createElement("canvas");
    this.zbuffer = new Float32Array(2048);
    this.stars = [];
    let s = 987654321;
    const rand = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; };
    for (let i = 0; i < 220; i++) {
      this.stars.push({ a: rand() * Math.PI * 2, y: Math.pow(rand(), 1.6), r: 0.6 + rand() * 1.5, tw: rand() * 6.28 });
    }
    this.fireflies = [];
    for (let i = 0; i < 26; i++) {
      this.fireflies.push({ dx: (rand() - 0.5) * 30, dy: (rand() - 0.5) * 30, ph: rand() * 6.28, h: 0.5 + rand() * 1.1 });
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const scale = Math.min(1, 980 / Math.max(1, rect.width));
    const w = Math.max(320, Math.round(rect.width * scale));
    const h = Math.max(320, Math.round(rect.height * scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    return { w: this.canvas.width, h: this.canvas.height };
  }

  draw(state, now) {
    const { w: W, h: H } = this.resize();
    const g = this.ctx;
    const p = state.player;
    const dirX = Math.cos(p.angle), dirY = Math.sin(p.angle);
    const planeLen = W > H ? 0.64 : 0.60; // about 64 degrees across, calmer in portrait
    const planeX = -dirY * planeLen, planeY = dirX * planeLen;
    const horizon = H * 0.5 + p.pitch * H * 0.42;
    const proj = H * 0.92;
    const oilFrac = Math.max(0, Math.min(1, state.oil / 100));
    const lightRadius = 5.5 + oilFrac * 10.5;
    const flicker = 0.97 + 0.03 * Math.sin(now * 0.011) + 0.015 * Math.sin(now * 0.047);

    this.drawSky(g, W, H, horizon, p.angle, now);
    this.drawFloor(g, W, H, horizon, proj, p, dirX, dirY, planeX, planeY, lightRadius * flicker);
    this.drawWalls(g, W, H, horizon, proj, state, dirX, dirY, planeX, planeY, lightRadius * flicker);
    this.drawSprites(g, W, H, horizon, proj, state, dirX, dirY, planeX, planeY, now);
    this.drawFireflies(g, W, H, horizon, proj, state, dirX, dirY, planeX, planeY, now);
    this.drawLantern(g, W, H, state, now, oilFrac, flicker);
    this.drawMinimap(state, now);
  }

  drawSky(g, W, H, horizon, angle, now) {
    const grad = g.createLinearGradient(0, 0, 0, Math.max(1, horizon));
    grad.addColorStop(0, "#050d1d");
    grad.addColorStop(0.55, "#0b2030");
    grad.addColorStop(1, "#173a2f");
    g.fillStyle = grad;
    g.fillRect(0, 0, W, Math.ceil(horizon) + 1);
    // Stars pinned to compass bearings, so turning sweeps the sky.
    for (const star of this.stars) {
      let rel = star.a - angle;
      rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      if (Math.abs(rel) > 0.75) continue;
      const x = W / 2 + (rel / 0.62) * (W / 2);
      const y = star.y * horizon * 0.92;
      const tw = 0.55 + 0.45 * Math.sin(now * 0.002 + star.tw);
      g.fillStyle = `rgba(230,240,255,${0.75 * tw})`;
      g.beginPath(); g.arc(x, y, star.r, 0, Math.PI * 2); g.fill();
    }
    // A small moon.
    let rel = 2.35 - angle;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    if (Math.abs(rel) < 0.8) {
      const mx = W / 2 + (rel / 0.62) * (W / 2);
      const my = horizon * 0.20;
      const halo = g.createRadialGradient(mx, my, 4, mx, my, 64);
      halo.addColorStop(0, "rgba(240,246,220,0.5)");
      halo.addColorStop(1, "rgba(240,246,220,0)");
      g.fillStyle = halo;
      g.fillRect(mx - 64, my - 64, 128, 128);
      g.fillStyle = "#eef3d8";
      g.beginPath(); g.arc(mx, my, 17, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgba(180,190,160,0.55)";
      g.beginPath(); g.arc(mx - 6, my - 4, 4, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(mx + 7, my + 6, 3, 0, Math.PI * 2); g.fill();
    }
    // Parallax tree silhouettes along the horizon.
    g.fillStyle = "#0a1f18";
    const spacing = 74;
    const shift = ((angle * 240) % spacing + spacing) % spacing;
    for (let x = -spacing; x < W + spacing; x += spacing) {
      const tx = x - shift + ((Math.floor((x + angle * 240) / spacing) * 37) % 23);
      const th = 54 + ((Math.floor((x + angle * 240) / spacing) * 53) % 41);
      g.beginPath();
      g.moveTo(tx, horizon + 2);
      g.lineTo(tx + 15, horizon - th);
      g.lineTo(tx + 30, horizon + 2);
      g.closePath(); g.fill();
      g.fillRect(tx + 12, horizon - 8, 6, 10);
    }
  }

  // Explicit floor casting: one ray per screen row, world-space soil noise so
  // the ground is flat dark earth with soft patches, never a chequerboard.
  drawFloor(g, W, H, horizon, proj, p, dirX, dirY, planeX, planeY, lightRadius) {
    const fw = Math.ceil(W / 3);
    const top = Math.max(0, Math.floor(horizon));
    const fh = Math.max(1, Math.ceil((H - top) / 3));
    if (this.floorCanvas.width !== fw || this.floorCanvas.height !== fh) {
      this.floorCanvas.width = fw;
      this.floorCanvas.height = fh;
    }
    const fg = this.floorCanvas.getContext("2d");
    const img = fg.createImageData(fw, fh);
    const data = img.data;
    const rayDirLX = dirX - planeX, rayDirLY = dirY - planeY;
    const rayDirRX = dirX + planeX, rayDirRY = dirY + planeY;
    for (let row = 0; row < fh; row++) {
      const screenY = top + row * 3;
      const pDist = Math.max(1, screenY - horizon);
      const rowDistance = (EYE * proj) / pDist; // posZ / p, the standard floor ray
      const stepX = (rowDistance * (rayDirRX - rayDirLX)) / W;
      const stepY = (rowDistance * (rayDirRY - rayDirLY)) / W;
      let floorX = p.x + rowDistance * rayDirLX;
      let floorY = p.y + rowDistance * rayDirLY;
      const distLight = Math.max(0, 1 - rowDistance / (lightRadius * 1.35));
      for (let col = 0; col < fw; col++) {
        const wx = floorX + stepX * col * 3;
        const wy = floorY + stepY * col * 3;
        const broad = valueNoise(wx, wy, 0.16);
        const fine = valueNoise(wx + 40, wy - 17, 0.85);
        const moss = valueNoise(wx - 23, wy + 31, 0.11);
        let r = 46 + broad * 62 + fine * 30;
        let gg = 34 + broad * 44 + fine * 20;
        let b = 22 + broad * 26 + fine * 12;
        // Fallen leaves and pale stones speckle the soil at world scale.
        if (fine > 0.80) { r += 44; gg += 26; b += 4; }
        else if (fine < 0.20) { r *= 0.78; gg *= 0.78; b *= 0.84; }
        if (moss > 0.62) {
          const m = Math.min(1, (moss - 0.62) * 2.6) * 0.55;
          r = r * (1 - m) + 44 * m;
          gg = gg * (1 - m) + 74 * m;
          b = b * (1 - m) + 36 * m;
        }
        const centre = 1 - Math.abs(col / fw - 0.5) * 0.55;
        const light = (0.16 + 1.05 * distLight * distLight) * centre;
        const fog = Math.min(1, rowDistance / 30);
        const idx = (row * fw + col) * 4;
        data[idx] = Math.min(255, r * light * (1 - fog * 0.75) + 8 * fog);
        data[idx + 1] = Math.min(255, gg * light * (1 - fog * 0.7) + 18 * fog);
        data[idx + 2] = Math.min(255, b * light * (1 - fog * 0.6) + 20 * fog);
        data[idx + 3] = 255;
      }
    }
    fg.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.floorCanvas, 0, top, W, H - top);
  }

  drawWalls(g, W, H, horizon, proj, state, dirX, dirY, planeX, planeY, lightRadius) {
    const p = state.player;
    const maze = state.maze;
    const step = 2;
    if (this.zbuffer.length < W) this.zbuffer = new Float32Array(W * 2);
    for (let x = 0; x < W; x += step) {
      const cameraX = (2 * x) / W - 1;
      const rayDirX = dirX + planeX * cameraX;
      const rayDirY = dirY + planeY * cameraX;
      let mapX = Math.floor(p.x / TILE);
      let mapY = Math.floor(p.y / TILE);
      const deltaX = Math.abs(TILE / (rayDirX || 1e-9));
      const deltaY = Math.abs(TILE / (rayDirY || 1e-9));
      let sideDistX, sideDistY, stepX, stepY;
      if (rayDirX < 0) { stepX = -1; sideDistX = (p.x - mapX * TILE) * (deltaX / TILE); }
      else { stepX = 1; sideDistX = ((mapX + 1) * TILE - p.x) * (deltaX / TILE); }
      if (rayDirY < 0) { stepY = -1; sideDistY = (p.y - mapY * TILE) * (deltaY / TILE); }
      else { stepY = 1; sideDistY = ((mapY + 1) * TILE - p.y) * (deltaY / TILE); }
      let side = 0;
      let guardSteps = 0;
      while (guardSteps++ < 64) {
        if (sideDistX < sideDistY) { sideDistX += deltaX; mapX += stepX; side = 0; }
        else { sideDistY += deltaY; mapY += stepY; side = 1; }
        if (isWall(maze, mapX, mapY)) break;
      }
      const perp = side === 0 ? sideDistX - deltaX : sideDistY - deltaY;
      const dist = Math.max(0.08, perp);
      for (let k = 0; k < step && x + k < W; k++) this.zbuffer[x + k] = dist;
      const lineH = (proj * WALL_H) / dist;
      const y0 = horizon - lineH * (1 - EYE / WALL_H);
      let wallX = side === 0 ? p.y + dist * rayDirY : p.x + dist * rayDirX;
      wallX = ((wallX / TILE) % 1 + 1) % 1;
      if ((side === 0 && rayDirX > 0) || (side === 1 && rayDirY < 0)) wallX = 1 - wallX;
      const variants = this.art.stoneVariants || [this.art.stone];
      const tex = variants[Math.abs(mapX * 7 + mapY * 13 + side * 3) % variants.length];
      const texX = Math.min(tex.width - 2, Math.floor(wallX * tex.width));
      g.drawImage(tex, texX, 0, 1.6, tex.height, x, y0, step + 0.6, lineH);
      // Lantern light, side shading and distance fog in one overlay.
      const light = Math.max(0, 1 - dist / lightRadius);
      let shade = 0.66 - light * 0.52 + (side === 1 ? 0.12 : 0);
      shade += Math.min(0.25, dist / 90);
      const centre = 1 - Math.abs(x / W - 0.5) * 0.35;
      shade = Math.max(0, Math.min(0.93, shade / centre));
      g.fillStyle = `rgba(4,12,14,${shade.toFixed(3)})`;
      g.fillRect(x, y0, step + 0.6, lineH);
      if (light > 0.25) {
        g.fillStyle = `rgba(255,176,84,${(0.10 * light).toFixed(3)})`;
        g.fillRect(x, y0, step + 0.6, lineH);
      }
    }
  }

  project(state, W, H, horizon, proj, dirX, dirY, planeX, planeY, wx, wy) {
    const relX = wx - state.player.x;
    const relY = wy - state.player.y;
    const invDet = 1 / (planeX * dirY - dirX * planeY);
    const transformX = invDet * (dirY * relX - dirX * relY);
    const transformY = invDet * (-planeY * relX + planeX * relY);
    if (transformY <= 0.12) return null;
    return {
      screenX: (W / 2) * (1 + transformX / transformY),
      dist: transformY,
      floorY: horizon + (proj * EYE) / transformY,
      scale: proj / transformY,
    };
  }

  drawSprite(g, W, img, proj, heightWorld, liftWorld) {
    const hPx = proj.scale * heightWorld;
    const wPx = hPx * (img.width / img.height);
    const x0 = proj.screenX - wPx / 2;
    const y1 = proj.floorY - proj.scale * liftWorld;
    const y0 = y1 - hPx;
    const slice = 4;
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, x0 + wPx); x += slice) {
      if (proj.dist >= this.zbuffer[x]) continue;
      const u = (x - x0) / wPx;
      g.drawImage(img, u * img.width, 0, Math.max(1, (slice / wPx) * img.width), img.height,
        x, y0, slice, hPx);
    }
    return { x0, y0, wPx, hPx };
  }

  drawSprites(g, W, H, horizon, proj, state, dirX, dirY, planeX, planeY, now) {
    const items = [];
    const bob = Math.sin(now * 0.004) * 0.07;
    if (!state.hasKey && !state.keyTaken) {
      items.push({ kind: "key", x: state.key.x, y: state.key.y, img: this.art.key, h: 0.78, lift: 0.55 + bob, glow: "255,209,102" });
    }
    for (const coin of state.coins) {
      if (coin.taken) continue;
      items.push({ kind: "coin", x: coin.x, y: coin.y, img: this.art.coin, h: 0.58, lift: 0.5 + Math.sin(now * 0.005 + coin.x) * 0.06, glow: "255,209,102" });
    }
    items.push({ kind: "gate", x: state.gate.x, y: state.gate.y, img: this.art.gate, h: 2.3, lift: 0, glow: "127,231,199" });
    for (const guard of state.guards) {
      const frame = Math.floor(now / 340 + guard.phase) % 2;
      items.push({ kind: "guard", x: guard.x, y: guard.y, img: this.art.guard[frame], h: 2.05, lift: 0, glow: "255,84,54" });
    }
    const projected = [];
    for (const item of items) {
      const pr = this.project(state, W, H, horizon, proj, dirX, dirY, planeX, planeY, item.x, item.y);
      if (pr && pr.screenX > -W * 0.4 && pr.screenX < W * 1.4) projected.push({ ...item, pr });
    }
    projected.sort((a, b) => b.pr.dist - a.pr.dist);
    for (const item of projected) {
      const { pr } = item;
      const centreCol = Math.max(0, Math.min(W - 1, Math.floor(pr.screenX)));
      const visible = pr.dist < this.zbuffer[centreCol] + 0.4;
      if (visible) {
        const r = pr.scale * (item.kind === "gate" ? 1.35 : 0.55);
        const cy = pr.floorY - pr.scale * (item.lift + item.h / 2);
        const glow = g.createRadialGradient(pr.screenX, cy, 2, pr.screenX, cy, r);
        const strength = item.kind === "guard" ? 0.30 : 0.22;
        glow.addColorStop(0, `rgba(${item.glow},${strength})`);
        glow.addColorStop(1, `rgba(${item.glow},0)`);
        g.fillStyle = glow;
        g.fillRect(pr.screenX - r, cy - r, r * 2, r * 2);
      }
      this.drawSprite(g, W, item.img, pr, item.h, item.lift);
    }
  }

  drawFireflies(g, W, H, horizon, proj, state, dirX, dirY, planeX, planeY, now) {
    for (const f of this.fireflies) {
      const wx = state.player.x + f.dx + Math.sin(now * 0.0004 + f.ph) * 1.6;
      const wy = state.player.y + f.dy + Math.cos(now * 0.00033 + f.ph * 2) * 1.6;
      const pr = this.project(state, W, H, horizon, proj, dirX, dirY, planeX, planeY, wx, wy);
      if (!pr || pr.dist > 22) continue;
      const col = Math.max(0, Math.min(W - 1, Math.floor(pr.screenX)));
      if (pr.dist >= this.zbuffer[col]) continue;
      const y = pr.floorY - pr.scale * f.h;
      const tw = 0.35 + 0.65 * Math.max(0, Math.sin(now * 0.0022 + f.ph * 3));
      g.fillStyle = `rgba(255,240,170,${0.85 * tw})`;
      g.beginPath();
      g.arc(pr.screenX, y, Math.max(1.2, pr.scale * 0.035), 0, Math.PI * 2);
      g.fill();
    }
  }

  drawLantern(g, W, H, state, now, oilFrac, flicker) {
    // Vignette: the lit circle narrows as the oil burns down.
    const radius = Math.max(W, H) * (0.34 + oilFrac * 0.5) * flicker;
    const grad = g.createRadialGradient(W / 2, H * 0.52, radius * 0.28, W / 2, H * 0.52, radius * 1.25);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(0.72, `rgba(2,8,8,${0.24 + (1 - oilFrac) * 0.3})`);
    grad.addColorStop(1, `rgba(1,5,6,${0.62 + (1 - oilFrac) * 0.3})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    // Warm heart of the light.
    const warm = g.createRadialGradient(W / 2, H * 0.55, 8, W / 2, H * 0.55, radius * 0.8);
    warm.addColorStop(0, `rgba(255,178,84,${0.13 * flicker * (0.35 + oilFrac)})`);
    warm.addColorStop(1, "rgba(255,178,84,0)");
    g.fillStyle = warm;
    g.fillRect(0, 0, W, H);
    // Guard warning: red creeps in from the edges.
    if (state.guardCloseness > 0.08 && state.mode === "playing") {
      const pulse = 0.75 + 0.25 * Math.sin(now * 0.012);
      const red = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.34, W / 2, H / 2, Math.max(W, H) * 0.72);
      red.addColorStop(0, "rgba(160,20,8,0)");
      red.addColorStop(1, `rgba(160,20,8,${0.42 * state.guardCloseness * pulse})`);
      g.fillStyle = red;
      g.fillRect(0, 0, W, H);
    }
    // The lantern itself, swinging gently at the lower right.
    const sway = Math.sin(now * 0.0026 + state.player.bobPhase) * 7 + state.player.strafeLean * 16;
    const lx = W - Math.max(56, W * 0.075) + sway;
    const ly = H - Math.max(64, H * 0.13) + Math.abs(Math.sin(state.player.bobPhase)) * 5;
    const s = Math.max(0.72, Math.min(1.25, H / 620));
    const halo = g.createRadialGradient(lx, ly, 2, lx, ly, 92 * s);
    halo.addColorStop(0, `rgba(255,190,92,${0.5 * flicker * (0.3 + oilFrac * 0.7)})`);
    halo.addColorStop(1, "rgba(255,190,92,0)");
    g.fillStyle = halo;
    g.fillRect(lx - 96 * s, ly - 96 * s, 192 * s, 192 * s);
    g.save();
    g.translate(lx, ly);
    g.rotate(sway * 0.006);
    g.scale(s, s);
    g.strokeStyle = "#2c2014";
    g.lineWidth = 4;
    g.beginPath(); g.arc(0, -34, 13, Math.PI, 0); g.stroke();
    g.fillStyle = "#3a2a18";
    g.fillRect(-19, -26, 38, 9);
    g.fillRect(-19, 26, 38, 9);
    const flame = g.createRadialGradient(0, 2, 1, 0, 2, 24);
    flame.addColorStop(0, "#fff6d8");
    flame.addColorStop(0.45, "#ffc95e");
    flame.addColorStop(1, "rgba(255,120,40,0.15)");
    g.fillStyle = flame;
    g.fillRect(-15, -17, 30, 43);
    g.fillStyle = "#fff3bd";
    g.beginPath();
    g.ellipse(0, 6 + Math.sin(now * 0.02) * 1.6, 5.5, 11 * flicker, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(44,32,20,0.9)";
    g.lineWidth = 3;
    for (const bx of [-15, -5, 5, 15]) {
      g.beginPath(); g.moveTo(bx, -17); g.lineTo(bx, 26); g.stroke();
    }
    g.restore();
  }

  // Fog-of-war map: only explored cells are drawn, so the map visibly fills
  // as the player walks. Key and gate appear once their cell has been seen.
  drawMinimap(state, now) {
    const g = this.mapCtx;
    const S = this.map.width;
    const n = state.maze.size;
    const cell = S / n;
    g.clearRect(0, 0, S, S);
    g.fillStyle = "rgba(9,17,13,0.96)";
    g.fillRect(0, 0, S, S);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!state.explored[y * n + x]) continue;
        if (isWall(state.maze, x, y)) {
          g.fillStyle = "#5d6a58";
          g.fillRect(x * cell + 0.5, y * cell + 0.5, cell - 1, cell - 1);
          g.fillStyle = "rgba(96,140,74,0.55)";
          g.fillRect(x * cell + 0.5, y * cell + cell * 0.62, cell - 1, cell * 0.34);
        } else {
          g.fillStyle = "#e6d7ae";
          g.fillRect(x * cell + 0.5, y * cell + 0.5, cell - 1, cell - 1);
        }
      }
    }
    const dot = (wx, wy, r, fill, ring) => {
      const x = (wx / TILE) * cell, y = (wy / TILE) * cell;
      g.fillStyle = fill;
      g.strokeStyle = ring;
      g.lineWidth = 1.6;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
    };
    for (const coin of state.coins) {
      if (coin.taken) continue;
      if (state.explored[coin.cell[1] * n + coin.cell[0]]) {
        dot(coin.x, coin.y, Math.max(2, cell * 0.16), "#ffd166", "#8a5f10");
      }
    }
    if (state.seenGate) {
      const pulse = 1 + 0.18 * Math.sin(now * 0.006);
      dot(state.gate.x, state.gate.y, Math.max(4.5, cell * 0.34) * pulse, "#7fe7c7", "#0d5c46");
      g.fillStyle = "#08392b";
      g.font = `bold ${Math.max(9, cell * 0.62)}px Georgia, serif`;
      g.textAlign = "center"; g.textBaseline = "middle";
      const gateLabelY = (state.gate.y / TILE) * cell;
      g.fillText("EXIT", (state.gate.x / TILE) * cell,
        gateLabelY < cell * 1.3 ? gateLabelY + cell * 0.85 : gateLabelY - cell * 0.72);
    }
    if (!state.hasKey && state.seenKey) {
      dot(state.key.x, state.key.y, Math.max(4, cell * 0.3), "#ffcf4d", "#7a5205");
      g.fillStyle = "#5c3d04";
      g.font = `bold ${Math.max(9, cell * 0.58)}px Georgia, serif`;
      g.textAlign = "center"; g.textBaseline = "middle";
      const keyLabelY = (state.key.y / TILE) * cell;
      g.fillText("KEY", (state.key.x / TILE) * cell,
        keyLabelY < cell * 1.3 ? keyLabelY + cell * 0.85 : keyLabelY - cell * 0.7);
    }
    for (const guard of state.guards) {
      const d = Math.hypot(guard.x - state.player.x, guard.y - state.player.y);
      if (d < 13) dot(guard.x, guard.y, Math.max(3.6, cell * 0.27), "#ff4a33", "#5c0f06");
    }
    // Player arrow.
    const px = (state.player.x / TILE) * cell;
    const py = (state.player.y / TILE) * cell;
    g.save();
    g.translate(px, py);
    g.rotate(state.player.angle);
    g.fillStyle = "#ffffff";
    g.strokeStyle = "#173a2f";
    g.lineWidth = 1.6;
    const r = Math.max(5, cell * 0.42);
    g.beginPath();
    g.moveTo(r, 0); g.lineTo(-r * 0.75, r * 0.62); g.lineTo(-r * 0.35, 0); g.lineTo(-r * 0.75, -r * 0.62);
    g.closePath(); g.fill(); g.stroke();
    g.restore();
    g.strokeStyle = "rgba(214,178,106,0.5)";
    g.lineWidth = 2;
    g.strokeRect(1, 1, S - 2, S - 2);
  }
}
