// Every picture is painted here in code: mossy stone blocks, the brass key,
// gold-leaf coins, the glowing gate and the forest guard. No image files.

function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

// Big, quiet stone blocks: low contrast, sparse moss, nothing that shimmers
// when the wall slides past. One texture covers one whole cell face.
export function makeStoneTexture(rng) {
  const S = 256;
  const c = canvas(S, S);
  const g = c.getContext("2d");
  g.fillStyle = "#3f463c";
  g.fillRect(0, 0, S, S);
  const rows = 4;
  const rowH = S / rows;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : -S / 4;
    for (let b = -1; b < 3; b++) {
      const x = offset + b * (S / 2);
      const tone = 0.82 + rng.next() * 0.38;
      const base = [116, 120, 100].map((v) => Math.round(v * tone));
      g.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
      g.fillRect(x + 3, r * rowH + 3, S / 2 - 6, rowH - 6);
      const grad = g.createLinearGradient(x, r * rowH, x, (r + 1) * rowH);
      grad.addColorStop(0, "rgba(255,246,220,0.10)");
      grad.addColorStop(0.55, "rgba(0,0,0,0)");
      grad.addColorStop(1, "rgba(0,0,0,0.22)");
      g.fillStyle = grad;
      g.fillRect(x + 3, r * rowH + 3, S / 2 - 6, rowH - 6);
    }
  }
  // Mortar shadow lines.
  g.fillStyle = "rgba(24,28,22,0.85)";
  for (let r = 0; r <= rows; r++) g.fillRect(0, r * rowH - 2, S, 4);
  // Gentle speckle, kept faint so corridors stay calm to look at.
  for (let i = 0; i < 900; i++) {
    const v = rng.next();
    g.fillStyle = v > 0.5 ? "rgba(255,250,230,0.05)" : "rgba(10,14,10,0.07)";
    g.fillRect(rng.next() * S, rng.next() * S, 2, 2);
  }
  // Moss: soft green clouds creeping from the mortar, denser near the floor.
  for (let i = 0; i < 80; i++) {
    const x = rng.next() * S;
    const y = S * (0.35 + 0.65 * Math.pow(rng.next(), 0.7));
    const r = 9 + rng.next() * 30;
    const grad = g.createRadialGradient(x, y, 1, x, y, r);
    const a = 0.16 + rng.next() * 0.30;
    grad.addColorStop(0, `rgba(74,124,58,${a})`);
    grad.addColorStop(1, "rgba(74,124,58,0)");
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // A few hanging vine strands from the top edge.
  g.strokeStyle = "rgba(62,102,50,0.55)";
  g.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const x = rng.next() * S;
    const len = 26 + rng.next() * 60;
    g.beginPath();
    g.moveTo(x, 0);
    g.quadraticCurveTo(x + rng.range(-8, 8), len * 0.6, x + rng.range(-12, 12), len);
    g.stroke();
    g.fillStyle = "rgba(84,138,62,0.7)";
    for (let j = 0; j < 4; j++) {
      g.beginPath();
      g.ellipse(x + rng.range(-6, 6), (len * (j + 1)) / 5, 4, 2.4, rng.next() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Weathering: soft dark blotches and a few hairline cracks break up the blocks.
  for (let i = 0; i < 30; i++) {
    const x = rng.next() * S, y = rng.next() * S, r = 12 + rng.next() * 34;
    const grad = g.createRadialGradient(x, y, 1, x, y, r);
    grad.addColorStop(0, `rgba(28,34,26,${0.08 + rng.next() * 0.13})`);
    grad.addColorStop(1, "rgba(28,34,26,0)");
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = "rgba(30,36,28,0.5)";
  g.lineWidth = 1.6;
  for (let i = 0; i < 6; i++) {
    let x = rng.next() * S, y = rng.next() * S * 0.7;
    g.beginPath(); g.moveTo(x, y);
    for (let j = 0; j < 4; j++) {
      x += rng.range(-16, 16); y += 14 + rng.next() * 22;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  return c;
}

export function makeGateSprite(rng) {
  const c = canvas(256, 288);
  const g = c.getContext("2d");
  // Glowing doorway first, so the arch stones frame the light.
  const glow = g.createRadialGradient(128, 150, 8, 128, 150, 130);
  glow.addColorStop(0, "rgba(255,246,196,0.98)");
  glow.addColorStop(0.45, "rgba(140,240,200,0.85)");
  glow.addColorStop(1, "rgba(40,160,140,0.05)");
  g.fillStyle = glow;
  g.beginPath();
  g.moveTo(62, 288); g.lineTo(62, 120);
  g.quadraticCurveTo(128, 30, 194, 120);
  g.lineTo(194, 288); g.closePath(); g.fill();
  // Inner bright core.
  const core = g.createRadialGradient(128, 170, 4, 128, 170, 86);
  core.addColorStop(0, "rgba(255,255,240,0.95)");
  core.addColorStop(1, "rgba(255,255,240,0)");
  g.fillStyle = core;
  g.fillRect(40, 60, 176, 228);
  // Stone pillars and arch.
  const stone = (x, y, w, h, tone) => {
    g.fillStyle = `rgb(${Math.round(96 * tone)},${Math.round(100 * tone)},${Math.round(86 * tone)})`;
    g.fillRect(x, y, w, h);
    g.fillStyle = "rgba(0,0,0,0.25)";
    g.fillRect(x, y + h - 5, w, 5);
    g.fillStyle = "rgba(255,246,220,0.12)";
    g.fillRect(x, y, w, 4);
  };
  for (let i = 0; i < 5; i++) {
    stone(18, 96 + i * 39, 46, 36, 0.92 + rng.next() * 0.16);
    stone(192, 96 + i * 39, 46, 36, 0.92 + rng.next() * 0.16);
  }
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (i / 6);
    const x = 128 - Math.cos(a) * 92;
    const y = 108 - Math.sin(a) * 74;
    g.save();
    g.translate(x, y);
    g.rotate(-a + Math.PI / 2);
    stone(-24, -17, 48, 34, 0.95 + rng.next() * 0.14);
    g.restore();
  }
  // Keystone with a carved leaf.
  stone(104, 8, 48, 44, 1.08);
  g.fillStyle = "#ffd166";
  g.beginPath();
  g.ellipse(128, 30, 7, 13, 0.5, 0, Math.PI * 2);
  g.fill();
  // Moss and vines on the pillars.
  for (let i = 0; i < 26; i++) {
    const left = rng.next() > 0.5;
    const x = left ? 20 + rng.next() * 42 : 194 + rng.next() * 42;
    const y = 100 + rng.next() * 180;
    g.fillStyle = `rgba(74,124,58,${0.25 + rng.next() * 0.35})`;
    g.beginPath(); g.arc(x, y, 4 + rng.next() * 9, 0, Math.PI * 2); g.fill();
  }
  // Sparkles drifting in the doorway.
  g.fillStyle = "rgba(255,255,225,0.9)";
  for (let i = 0; i < 22; i++) {
    const x = 78 + rng.next() * 100, y = 90 + rng.next() * 185;
    g.beginPath(); g.arc(x, y, 1.6 + rng.next() * 2.2, 0, Math.PI * 2); g.fill();
  }
  return c;
}

export function makeKeySprite() {
  const c = canvas(160, 160);
  const g = c.getContext("2d");
  const halo = g.createRadialGradient(80, 80, 4, 80, 80, 78);
  halo.addColorStop(0, "rgba(255,209,102,0.55)");
  halo.addColorStop(1, "rgba(255,209,102,0)");
  g.fillStyle = halo;
  g.fillRect(0, 0, 160, 160);
  g.save();
  g.translate(80, 80);
  g.rotate(-0.6);
  const brass = g.createLinearGradient(-50, -30, 60, 30);
  brass.addColorStop(0, "#ffe08a");
  brass.addColorStop(0.5, "#e8a83c");
  brass.addColorStop(1, "#a86f16");
  g.strokeStyle = brass;
  g.fillStyle = brass;
  g.lineWidth = 13;
  g.beginPath(); g.arc(-34, 0, 24, 0, Math.PI * 2); g.stroke();
  g.fillRect(-14, -6, 74, 12);
  g.fillRect(38, 4, 11, 24);
  g.fillRect(56, 4, 11, 32);
  g.strokeStyle = "rgba(90,55,5,0.65)";
  g.lineWidth = 2.5;
  g.beginPath(); g.arc(-34, 0, 24, 0, Math.PI * 2); g.stroke();
  g.restore();
  return c;
}

export function makeCoinSprite() {
  const c = canvas(128, 128);
  const g = c.getContext("2d");
  const halo = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  halo.addColorStop(0, "rgba(255,209,102,0.5)");
  halo.addColorStop(1, "rgba(255,209,102,0)");
  g.fillStyle = halo;
  g.fillRect(0, 0, 128, 128);
  const gold = g.createRadialGradient(46, 42, 6, 64, 64, 44);
  gold.addColorStop(0, "#fff3bd");
  gold.addColorStop(0.55, "#ffd166");
  gold.addColorStop(1, "#c98f2e");
  g.fillStyle = gold;
  g.beginPath(); g.arc(64, 64, 42, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#8a5f10";
  g.lineWidth = 4;
  g.beginPath(); g.arc(64, 64, 42, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(64, 64, 33, 0, Math.PI * 2); g.stroke();
  // A leaf stamped into the coin.
  g.fillStyle = "rgba(138,95,16,0.85)";
  g.beginPath();
  g.moveTo(64, 38);
  g.quadraticCurveTo(86, 56, 64, 92);
  g.quadraticCurveTo(42, 56, 64, 38);
  g.fill();
  g.strokeStyle = "#ffe9b8";
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(64, 42); g.lineTo(64, 90); g.stroke();
  return c;
}

// The forest guard: a tall cloaked keeper with a pale mask and a red lantern.
// Two frames, legs and lantern swinging, so patrol movement reads at a glance.
export function makeGuardSprite(frame) {
  const c = canvas(192, 320);
  const g = c.getContext("2d");
  const sway = frame === 0 ? -5 : 5;
  // Red lantern glow on its staff.
  const glow = g.createRadialGradient(150 + sway, 150, 3, 150 + sway, 150, 74);
  glow.addColorStop(0, "rgba(255,84,54,0.75)");
  glow.addColorStop(1, "rgba(255,84,54,0)");
  g.fillStyle = glow;
  g.fillRect(60, 60, 132, 190);
  // Cloak.
  const cloak = g.createLinearGradient(40, 60, 150, 320);
  cloak.addColorStop(0, "#2c3a34");
  cloak.addColorStop(0.6, "#16211c");
  cloak.addColorStop(1, "#0a120e");
  g.fillStyle = cloak;
  g.beginPath();
  g.moveTo(96, 34);
  g.quadraticCurveTo(140, 70, 146, 170);
  g.lineTo(158 + sway, 316);
  g.lineTo(118, 300);
  g.lineTo(96, 318);
  g.lineTo(72, 300);
  g.lineTo(34 - sway, 316);
  g.lineTo(46, 170);
  g.quadraticCurveTo(52, 70, 96, 34);
  g.closePath(); g.fill();
  // Cloak folds.
  g.strokeStyle = "rgba(120,160,130,0.18)";
  g.lineWidth = 4;
  for (const fx of [70, 92, 116]) {
    g.beginPath();
    g.moveTo(fx, 120);
    g.quadraticCurveTo(fx + sway, 220, fx + sway * 1.6, 306);
    g.stroke();
  }
  // Hood and pale mask.
  g.fillStyle = "#1d2a23";
  g.beginPath(); g.ellipse(96, 66, 38, 44, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#e8ddc4";
  g.beginPath(); g.ellipse(96, 74, 24, 31, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#1a0d08";
  g.beginPath(); g.ellipse(86, 70, 4.6, 7, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(106, 70, 4.6, 7, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#ff3b26";
  g.beginPath(); g.arc(86, 70, 2.2, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(106, 70, 2.2, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(60,40,25,0.8)";
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(88, 94); g.quadraticCurveTo(96, 99, 104, 94); g.stroke();
  // Antler-like branches on the hood.
  g.strokeStyle = "#4a3826";
  g.lineWidth = 5;
  g.lineCap = "round";
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(96 + s * 26, 40);
    g.quadraticCurveTo(96 + s * 48, 18, 96 + s * 56, -2);
    g.stroke();
    g.beginPath();
    g.moveTo(96 + s * 40, 24);
    g.lineTo(96 + s * 58, 12);
    g.stroke();
  }
  // Staff and red lantern.
  g.strokeStyle = "#4a3826";
  g.lineWidth = 7;
  g.beginPath(); g.moveTo(150 + sway, 66); g.lineTo(144 + sway, 316); g.stroke();
  g.fillStyle = "#2a1a10";
  g.fillRect(134 + sway, 122, 32, 8);
  g.fillRect(134 + sway, 168, 32, 8);
  const lamp = g.createRadialGradient(150 + sway, 149, 2, 150 + sway, 149, 24);
  lamp.addColorStop(0, "#fff0d8");
  lamp.addColorStop(0.4, "#ff6a3c");
  lamp.addColorStop(1, "#b81f10");
  g.fillStyle = lamp;
  g.fillRect(138 + sway, 130, 24, 38);
  // A brass key ring at the belt: this keeper guards the way out.
  g.strokeStyle = "#c98f2e";
  g.lineWidth = 4;
  g.beginPath(); g.arc(66, 196, 11, 0, Math.PI * 2); g.stroke();
  return c;
}
