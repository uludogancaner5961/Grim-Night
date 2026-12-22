// Izgara tabanlı seviye verisi, çarpışma, görüş hattı ve A* yol bulma.
import { T, SOLID_TILES } from '../constants/tiles.js';

export class Level {
  constructor(idx, w, h, fill) {
    this.idx = idx;
    this.w = w;
    this.h = h;
    const n = w * h;
    this.tiles = new Uint8Array(n).fill(fill);
    this.zone = new Uint8Array(n);
    this.area = new Uint8Array(n);
    this.room = new Int16Array(n).fill(-1);
    this.building = new Int16Array(n).fill(-1);
    this.indoor = new Uint8Array(n);
    // 0 = serbest, 1 = mobilya hareketi engeller, 2 = hareketi ve görüşü engeller
    this.block = new Uint8Array(n);
    this.door = new Int16Array(n).fill(-1);
    this.win = new Uint8Array(n);
  }
  i(x, z) {
    return z * this.w + x;
  }
  inb(x, z) {
    return x >= 0 && z >= 0 && x < this.w && z < this.h;
  }
  get(x, z) {
    return this.inb(x, z) ? this.tiles[z * this.w + x] : T.ROCK;
  }
  set(x, z, t) {
    if (this.inb(x, z)) this.tiles[z * this.w + x] = t;
  }
  staticSolid(x, z) {
    if (!this.inb(x, z)) return true;
    const i = z * this.w + x;
    return SOLID_TILES[this.tiles[i]] === 1 || this.block[i] !== 0;
  }
  isFloor(x, z) {
    if (!this.inb(x, z)) return false;
    return SOLID_TILES[this.tiles[z * this.w + x]] !== 1;
  }
}

// Kapı durumu dahil engel kontrolü. doors: [{open:boolean}] dizisi
export function isBlocked(level, doors, x, z) {
  if (!level.inb(x, z)) return true;
  const i = z * level.w + x;
  if (SOLID_TILES[level.tiles[i]] === 1 || level.block[i] !== 0) return true;
  const d = level.door[i];
  if (d >= 0 && !doors[d].open) return true;
  return false;
}

export function isOpaque(level, doors, x, z) {
  if (!level.inb(x, z)) return true;
  const i = z * level.w + x;
  const t = level.tiles[i];
  if (t === T.WALL || t === T.ROCK || t === T.FENCE || t === T.TREE) return true;
  if (level.block[i] === 2) return true;
  const d = level.door[i];
  if (d >= 0 && !doors[d].open) return true;
  return false;
}

function boxBlocked(level, doors, x, z, r) {
  const x0 = Math.floor(x - r);
  const x1 = Math.floor(x + r - 1e-6);
  const z0 = Math.floor(z - r);
  const z1 = Math.floor(z + r - 1e-6);
  for (let tz = z0; tz <= z1; tz++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (isBlocked(level, doors, tx, tz)) return true;
    }
  }
  return false;
}

// Kare (AABB) çarpışma ile hareket; eksen eksen çözülür. Sunucu ve istemci aynı fonksiyonu kullanır.
export function moveBox(level, doors, x, z, dx, dz, r) {
  const dist = Math.max(Math.abs(dx), Math.abs(dz));
  const steps = Math.max(1, Math.ceil(dist / 0.3));
  const sx = dx / steps;
  const sz = dz / steps;
  for (let s = 0; s < steps; s++) {
    if (sx !== 0) {
      const nx = x + sx;
      if (!boxBlocked(level, doors, nx, z, r)) x = nx;
      else {
        const snap = sx > 0 ? Math.floor(nx + r) - r - 1e-4 : Math.floor(nx - r) + 1 + r + 1e-4;
        if (!boxBlocked(level, doors, snap, z, r) && Math.abs(snap - x) <= Math.abs(sx) + 1e-3) x = snap;
      }
    }
    if (sz !== 0) {
      const nz = z + sz;
      if (!boxBlocked(level, doors, x, nz, r)) z = nz;
      else {
        const snap = sz > 0 ? Math.floor(nz + r) - r - 1e-4 : Math.floor(nz - r) + 1 + r + 1e-4;
        if (!boxBlocked(level, doors, x, snap, r) && Math.abs(snap - z) <= Math.abs(sz) + 1e-3) z = snap;
      }
    }
  }
  return [x, z];
}

export function positionFree(level, doors, x, z, r) {
  return !boxBlocked(level, doors, x, z, r);
}

// (x, z)'ye en yakın, r yarıçaplı bir gövdenin hiçbir engele değmediği karo merkezi. Bulamazsa null.
export function nearestFree(level, doors, x, z, r, maxR = 8) {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  for (let R = 0; R <= maxR; R++) {
    let best = null;
    let bestD = Infinity;
    for (let dz = -R; dz <= R; dz++)
      for (let dx = -R; dx <= R; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== R) continue;
        const px = cx + dx + 0.5;
        const pz = cz + dz + 0.5;
        if (!level.inb(cx + dx, cz + dz) || !positionFree(level, doors, px, pz, r)) continue;
        const d = (px - x) * (px - x) + (pz - z) * (pz - z);
        if (d < bestD) {
          bestD = d;
          best = { x: px, z: pz };
        }
      }
    if (best) return best;
  }
  return null;
}

// Izgara DDA ile görüş hattı (dünya koordinatları)
export function lineOfSight(level, doors, x0, z0, x1, z1) {
  let tx = Math.floor(x0);
  let tz = Math.floor(z0);
  const ex = Math.floor(x1);
  const ez = Math.floor(z1);
  const dx = x1 - x0;
  const dz = z1 - z0;
  const stepX = dx > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
  let tMaxX = dx !== 0 ? (stepX > 0 ? tx + 1 - x0 : x0 - tx) * tDeltaX : Infinity;
  let tMaxZ = dz !== 0 ? (stepZ > 0 ? tz + 1 - z0 : z0 - tz) * tDeltaZ : Infinity;
  let guard = 0;
  while ((tx !== ex || tz !== ez) && guard++ < 512) {
    if (tMaxX < tMaxZ) {
      tMaxX += tDeltaX;
      tx += stepX;
    } else {
      tMaxZ += tDeltaZ;
      tz += stepZ;
    }
    if (tx === ex && tz === ez) break;
    if (isOpaque(level, doors, tx, tz)) return false;
  }
  return true;
}

// Ses için duvar sayısı (boğuk ses hesabı)
export function countWalls(level, doors, x0, z0, x1, z1, max = 4) {
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const steps = Math.ceil(dist / 0.5);
  let walls = 0;
  let prev = -1;
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const x = Math.floor(x0 + (x1 - x0) * t);
    const z = Math.floor(z0 + (z1 - z0) * t);
    const i = z * level.w + x;
    if (i === prev) continue;
    prev = i;
    if (isOpaque(level, doors, x, z)) {
      walls++;
      if (walls >= max) break;
    }
  }
  return walls;
}

// ---------------- A* ----------------
class Heap {
  constructor(cap) {
    this.ids = new Int32Array(cap);
    this.keys = new Float32Array(cap);
    this.n = 0;
  }
  push(id, key) {
    let i = this.n++;
    this.ids[i] = id;
    this.keys[i] = key;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= this.keys[i]) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop() {
    const top = this.ids[0];
    this.n--;
    if (this.n > 0) {
      this.ids[0] = this.ids[this.n];
      this.keys[0] = this.keys[this.n];
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.n && this.keys[l] < this.keys[m]) m = l;
        if (r < this.n && this.keys[r] < this.keys[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
  swap(a, b) {
    const ti = this.ids[a];
    this.ids[a] = this.ids[b];
    this.ids[b] = ti;
    const tk = this.keys[a];
    this.keys[a] = this.keys[b];
    this.keys[b] = tk;
  }
}

const DIRS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142],
];

const pathCache = new Map();
function buffers(n) {
  let b = pathCache.get(n);
  if (!b) {
    b = { g: new Float32Array(n), came: new Int32Array(n), stamp: new Uint32Array(n), closed: new Uint32Array(n), gen: 1, heap: new Heap(n * 8) };
    pathCache.set(n, b);
  }
  return b;
}

// passable(i, x, z) -> boolean. Döndürür: [[x,z], ...] tile merkezleri veya null
export function findPath(level, sx, sz, gx, gz, passable, maxNodes = 12000, costFn = null) {
  const w = level.w;
  const n = w * level.h;
  if (!level.inb(sx, sz) || !level.inb(gx, gz)) return null;
  const B = buffers(n);
  const gen = ++B.gen;
  const heap = B.heap;
  heap.n = 0;
  const start = sz * w + sx;
  const goal = gz * w + gx;
  if (!passable(goal, gx, gz)) return null;
  B.g[start] = 0;
  B.stamp[start] = gen;
  B.came[start] = -1;
  heap.push(start, 0);
  let expanded = 0;
  while (heap.n > 0) {
    const cur = heap.pop();
    if (B.closed[cur] === gen) continue;
    B.closed[cur] = gen;
    if (cur === goal) break;
    if (++expanded > maxNodes) return null;
    const cx = cur % w;
    const cz = (cur - cx) / w;
    for (let d = 0; d < 8; d++) {
      const nx = cx + DIRS[d][0];
      const nz = cz + DIRS[d][1];
      if (nx < 0 || nz < 0 || nx >= w || nz >= level.h) continue;
      const ni = nz * w + nx;
      if (B.closed[ni] === gen) continue;
      if (!passable(ni, nx, nz)) continue;
      if (d >= 4) {
        // köşe kesmeyi engelle
        if (!passable(cz * w + nx, nx, cz) || !passable(nz * w + cx, cx, nz)) continue;
      }
      const ng = B.g[cur] + DIRS[d][2] + (costFn ? costFn(ni) : 0);
      if (B.stamp[ni] !== gen || ng < B.g[ni]) {
        B.stamp[ni] = gen;
        B.g[ni] = ng;
        B.came[ni] = cur;
        const hx = Math.abs(nx - gx);
        const hz = Math.abs(nz - gz);
        const h = hx + hz - 0.5858 * Math.min(hx, hz);
        heap.push(ni, ng + h);
      }
    }
  }
  if (B.closed[goal] !== gen) return null;
  const path = [];
  let c = goal;
  let guard = 0;
  while (c !== -1 && guard++ < n) {
    const x = c % w;
    path.push([x, (c - x) / w]);
    if (c === start) break;
    c = B.came[c];
  }
  path.reverse();
  return path;
}

// Taşma (flood) doldurma: erişilebilir tile indeksleri
export function flood(level, sx, sz, passable) {
  const w = level.w;
  const seen = new Uint8Array(w * level.h);
  const q = [sz * w + sx];
  seen[q[0]] = 1;
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi];
    const x = c % w;
    const z = (c - x) / w;
    const nb = [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]];
    for (const [nx, nz] of nb) {
      if (!level.inb(nx, nz)) continue;
      const ni = nz * w + nx;
      if (seen[ni]) continue;
      if (!passable(ni, nx, nz)) continue;
      seen[ni] = 1;
      q.push(ni);
    }
  }
  return seen;
}
