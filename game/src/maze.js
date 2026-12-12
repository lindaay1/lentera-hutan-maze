// Maze generation and pathfinding: recursive backtracker, a few loops knocked
// through, then the key, gate, coins and guard placed by walking distance.

export const TILE = 2; // one maze cell is two world units wide: roomy corridors

export function cellCenter(cx, cy) {
  return { x: (cx + 0.5) * TILE, y: (cy + 0.5) * TILE };
}

export function generateMaze(size, rng) {
  const n = size % 2 === 0 ? size + 1 : size;
  const grid = new Uint8Array(n * n).fill(1);
  const at = (x, y) => y * n + x;
  const stack = [[1, 1]];
  grid[at(1, 1)] = 0;
  const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = [];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (nx > 0 && ny > 0 && nx < n - 1 && ny < n - 1 && grid[at(nx, ny)] === 1) {
        options.push([nx, ny, cx + dx / 2, cy + dy / 2]);
      }
    }
    if (!options.length) { stack.pop(); continue; }
    const [nx, ny, wx, wy] = rng.pick(options);
    grid[at(wx, wy)] = 0;
    grid[at(nx, ny)] = 0;
    stack.push([nx, ny]);
  }
  // Knock a few extra loops through so a wrong turn is a detour, not a dead stop.
  let loops = Math.floor(n * 0.55);
  let guard = 0;
  while (loops > 0 && guard++ < 400) {
    const x = rng.int(1, n - 2), y = rng.int(1, n - 2);
    if (grid[at(x, y)] !== 1) continue;
    const horiz = grid[at(x - 1, y)] === 0 && grid[at(x + 1, y)] === 0;
    const vert = grid[at(x, y - 1)] === 0 && grid[at(x, y + 1)] === 0;
    if (horiz !== vert) { grid[at(x, y)] = 0; loops--; }
  }
  return { size: n, grid };
}

export function isWall(maze, cx, cy) {
  if (cx < 0 || cy < 0 || cx >= maze.size || cy >= maze.size) return true;
  return maze.grid[cy * maze.size + cx] === 1;
}

export function bfsDistances(maze, sx, sy) {
  const n = maze.size;
  const dist = new Int32Array(n * n).fill(-1);
  const queue = [sy * n + sx];
  dist[sy * n + sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cx = cur % n, cy = Math.floor(cur / n);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (isWall(maze, nx, ny)) continue;
      const idx = ny * n + nx;
      if (dist[idx] !== -1) continue;
      dist[idx] = dist[cur] + 1;
      queue.push(idx);
    }
  }
  return dist;
}

export function bfsPath(maze, sx, sy, tx, ty) {
  const n = maze.size;
  if (sx === tx && sy === ty) return [[sx, sy]];
  const prev = new Int32Array(n * n).fill(-2);
  const queue = [sy * n + sx];
  prev[sy * n + sx] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cx = cur % n, cy = Math.floor(cur / n);
    if (cx === tx && cy === ty) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (isWall(maze, nx, ny)) continue;
      const idx = ny * n + nx;
      if (prev[idx] !== -2) continue;
      prev[idx] = cur;
      queue.push(idx);
    }
  }
  if (prev[ty * n + tx] === -2) return null;
  const path = [];
  let cur = ty * n + tx;
  while (cur !== -1) {
    path.push([cur % n, Math.floor(cur / n)]);
    cur = prev[cur];
  }
  return path.reverse();
}

function deadEnds(maze) {
  const out = [];
  for (let y = 1; y < maze.size - 1; y++) {
    for (let x = 1; x < maze.size - 1; x++) {
      if (isWall(maze, x, y)) continue;
      let open = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!isWall(maze, x + dx, y + dy)) open++;
      }
      if (open === 1) out.push([x, y]);
    }
  }
  return out;
}

// Place everything by walking distance from the start, so the gate is the far
// prize, the key is a real detour, and coins reward exploring side passages.
export function placeTreasures(maze, rng, coinCount) {
  const n = maze.size;
  const dist = bfsDistances(maze, 1, 1);
  const floors = [];
  for (let y = 1; y < n - 1; y++) {
    for (let x = 1; x < n - 1; x++) {
      if (!isWall(maze, x, y) && dist[y * n + x] > 2) floors.push([x, y, dist[y * n + x]]);
    }
  }
  const byFar = floors.slice().sort((a, b) => b[2] - a[2]);
  const gateCell = byFar[0];
  const ends = deadEnds(maze)
    .map(([x, y]) => [x, y, dist[y * n + x]])
    .filter(([x, y, d]) => d > 4 && !(x === gateCell[0] && y === gateCell[1]))
    .sort((a, b) => b[2] - a[2]);
  const keyPool = ends.slice(0, Math.max(3, Math.floor(ends.length / 2)));
  const keyCell = keyPool.length ? rng.pick(keyPool) : byFar[Math.floor(byFar.length / 3)];

  const used = new Set([`1,1`, `${gateCell[0]},${gateCell[1]}`, `${keyCell[0]},${keyCell[1]}`]);
  const coinCells = [];
  const shuffled = rng.shuffle(floors.filter(([, , d]) => d > 3));
  // Prefer dead ends for coins, then any far floor, spread apart from each other.
  const ranked = shuffled.sort((a, b) => {
    const ae = ends.some(([x, y]) => x === a[0] && y === a[1]) ? 1 : 0;
    const be = ends.some(([x, y]) => x === b[0] && y === b[1]) ? 1 : 0;
    return be - ae;
  });
  for (const [x, y] of ranked) {
    if (coinCells.length >= coinCount) break;
    const k = `${x},${y}`;
    if (used.has(k)) continue;
    if (coinCells.some(([cx, cy]) => Math.abs(cx - x) + Math.abs(cy - y) < 3)) continue;
    used.add(k);
    coinCells.push([x, y]);
  }
  // The guard starts far from the player but not on top of the gate.
  const guardPool = byFar.filter(([x, y, d]) =>
    d > n * 0.7 && Math.abs(x - gateCell[0]) + Math.abs(y - gateCell[1]) > 3);
  const guardCell = guardPool.length ? rng.pick(guardPool.slice(0, 8)) : byFar[3];

  return {
    start: cellCenter(1, 1),
    gate: { cell: [gateCell[0], gateCell[1]], ...cellCenter(gateCell[0], gateCell[1]) },
    key: { cell: [keyCell[0], keyCell[1]], ...cellCenter(keyCell[0], keyCell[1]) },
    coins: coinCells.map(([x, y]) => ({ cell: [x, y], ...cellCenter(x, y), taken: false })),
    guardStart: cellCenter(guardCell[0], guardCell[1]),
    distances: dist,
  };
}

// Circle against wall cells, resolved one axis at a time so the player slides
// along mossy stone instead of sticking to it.
export function moveWithCollision(maze, pos, dx, dy, radius) {
  const tryMove = (nx, ny) => {
    const minCx = Math.floor((nx - radius) / TILE);
    const maxCx = Math.floor((nx + radius) / TILE);
    const minCy = Math.floor((ny - radius) / TILE);
    const maxCy = Math.floor((ny + radius) / TILE);
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        if (!isWall(maze, cx, cy)) continue;
        const nearX = Math.max(cx * TILE, Math.min(nx, (cx + 1) * TILE));
        const nearY = Math.max(cy * TILE, Math.min(ny, (cy + 1) * TILE));
        const ddx = nx - nearX, ddy = ny - nearY;
        if (ddx * ddx + ddy * ddy < radius * radius) return false;
      }
    }
    return true;
  };
  if (tryMove(pos.x + dx, pos.y)) pos.x += dx;
  if (tryMove(pos.x, pos.y + dy)) pos.y += dy;
  return pos;
}

export function lineOfSight(maze, x0, y0, x1, y1) {
  const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.25));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    if (isWall(maze, Math.floor(x / TILE), Math.floor(y / TILE))) return false;
  }
  return true;
}
