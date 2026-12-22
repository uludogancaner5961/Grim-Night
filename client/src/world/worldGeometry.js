// Tile verisinden birleştirilmiş (merged) zemin, duvar, pencere, tavan geometrisi üretir. Chunk başına malzeme başına tek mesh.
import * as THREE from 'three';
import { T, SOLID_TILES, ZONE, GAME } from '@grim/shared';

export const CHUNK = 16;
const H = GAME.WALL_H;

class QuadSet {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.uv = [];
    this.idx = [];
  }
  // p0..p3 saat yönü tersine (normal yönünden bakınca)
  quad(p0, p1, p2, p3, n, uv) {
    const b = this.pos.length / 3;
    this.pos.push(...p0, ...p1, ...p2, ...p3);
    for (let k = 0; k < 4; k++) this.nrm.push(n[0], n[1], n[2]);
    this.uv.push(...uv);
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

// Bir chunk'ın malzeme anahtarı -> QuadSet
class ChunkBuilder {
  constructor() {
    this.sets = new Map();
  }
  set(key) {
    if (!this.sets.has(key)) this.sets.set(key, new QuadSet());
    return this.sets.get(key);
  }
}

function floorKey(L, t, i, lvl) {
  if (t === T.TREE) return 'grass';
  if (t === T.GRASS) return 'grass';
  if (t === T.PATH) return 'path';
  if (t === T.WOOD) return 'woodFloor';
  if (t === T.CARPET) return 'carpet';
  if (t === T.TILE) return L.zone[i] === ZONE.LAB ? 'labFloor' : L.zone[i] === ZONE.HOSPITAL ? 'hospFloor' : 'tileFloor';
  if (t === T.CONCRETE) return lvl === 1 ? 'concreteDark' : 'concrete';
  if (t === T.METAL) return 'metalFloor';
  if (t === T.DIRT) return 'dirtTunnel';
  return 'concrete';
}

function interiorWallKey(W, L, i) {
  const b = L.building[i];
  const z = L.zone[i];
  if (z === ZONE.SECRET) return 'secretWall';
  if (b < 0) return L.idx === 1 ? 'rock' : 'plaster';
  const kind = W.buildings[b].kind;
  if (kind === 'mansion') {
    const r = L.room[i] >= 0 ? W.rooms[L.room[i]].type : '';
    if (r === 'kitchen' || r === 'bathroom') return 'tileWall';
    if (r === 'storage' || r === 'stairs') return 'plaster';
    return 'wallpaper';
  }
  if (kind === 'hospital') return 'hospWall';
  if (kind === 'lab') return 'labWall';
  if (kind === 'warehouse' || kind === 'basement' || kind === 'cellar') return 'concreteWall';
  if (kind === 'house') return L.room[i] >= 0 && ['kitchen', 'bathroom'].includes(W.rooms[L.room[i]].type) ? 'tileWall' : 'plasterHouse';
  if (kind === 'secret') return 'secretWall';
  return 'plaster';
}

function exteriorWallKey(W, L, i) {
  const b = L.building[i];
  if (b < 0) return L.idx === 1 ? 'rock' : 'brick';
  const kind = W.buildings[b].kind;
  if (kind === 'mansion' || kind === 'hospital') return 'brick';
  if (kind === 'warehouse') return 'metalWall';
  if (kind === 'house') return 'plasterExt';
  return L.idx === 1 ? 'concreteWall' : 'brick';
}

function ceilingKey(W, L, i) {
  if (L.idx === 1 && L.building[i] < 0) return 'rockCeil';
  const b = L.building[i];
  if (b < 0) return 'plasterCeil';
  const kind = W.buildings[b].kind;
  if (kind === 'hospital' || kind === 'lab') return 'panelCeil';
  if (kind === 'warehouse' || kind === 'basement' || kind === 'cellar') return 'concreteCeil';
  if (kind === 'mansion' || kind === 'house' || kind === 'secret') return 'woodCeil';
  return 'plasterCeil';
}

const isWallish = (t) => t === T.WALL || t === T.ROCK;

// Bir duvar yüzü ekle (tile x,z'nin dir yönündeki komşusuna bakan yüz)
function wallFace(qs, x, z, dir, y0, y1) {
  // dir: 0:+x, 1:-x, 2:+z, 3:-z
  let p0, p1, p2, p3, n, ua, ub;
  if (dir === 0) {
    n = [1, 0, 0];
    p0 = [x + 1, y0, z + 1]; p1 = [x + 1, y0, z]; p2 = [x + 1, y1, z]; p3 = [x + 1, y1, z + 1];
    ua = -(z + 1); ub = -z;
  } else if (dir === 1) {
    n = [-1, 0, 0];
    p0 = [x, y0, z]; p1 = [x, y0, z + 1]; p2 = [x, y1, z + 1]; p3 = [x, y1, z];
    ua = z; ub = z + 1;
  } else if (dir === 2) {
    n = [0, 0, 1];
    p0 = [x, y0, z + 1]; p1 = [x + 1, y0, z + 1]; p2 = [x + 1, y1, z + 1]; p3 = [x, y1, z + 1];
    ua = x; ub = x + 1;
  } else {
    n = [0, 0, -1];
    p0 = [x + 1, y0, z]; p1 = [x, y0, z]; p2 = [x, y1, z]; p3 = [x + 1, y1, z];
    ua = -(x + 1); ub = -x;
  }
  const s = 0.5;
  qs.quad(p0, p1, p2, p3, n, [ua * s, y0 * s, ub * s, y0 * s, ub * s, y1 * s, ua * s, y1 * s]);
}

// Duvar yüzünün bir dikdörtgen parçası (pencere boşlukları için): a0..a1 duvar boyunca [0..1]
function wallFacePart(qs, x, z, dir, a0, a1, y0, y1) {
  let p0, p1, p2, p3, n;
  const s = 0.5;
  const lerp = (u, v, t) => u + (v - u) * t;
  if (dir === 0) {
    n = [1, 0, 0];
    const za = lerp(z + 1, z, a0);
    const zb = lerp(z + 1, z, a1);
    p0 = [x + 1, y0, za]; p1 = [x + 1, y0, zb]; p2 = [x + 1, y1, zb]; p3 = [x + 1, y1, za];
    qs.quad(p0, p1, p2, p3, n, [-za * s, y0 * s, -zb * s, y0 * s, -zb * s, y1 * s, -za * s, y1 * s]);
  } else if (dir === 1) {
    n = [-1, 0, 0];
    const za = lerp(z, z + 1, a0);
    const zb = lerp(z, z + 1, a1);
    p0 = [x, y0, za]; p1 = [x, y0, zb]; p2 = [x, y1, zb]; p3 = [x, y1, za];
    qs.quad(p0, p1, p2, p3, n, [za * s, y0 * s, zb * s, y0 * s, zb * s, y1 * s, za * s, y1 * s]);
  } else if (dir === 2) {
    n = [0, 0, 1];
    const xa = lerp(x, x + 1, a0);
    const xb = lerp(x, x + 1, a1);
    p0 = [xa, y0, z + 1]; p1 = [xb, y0, z + 1]; p2 = [xb, y1, z + 1]; p3 = [xa, y1, z + 1];
    qs.quad(p0, p1, p2, p3, n, [xa * s, y0 * s, xb * s, y0 * s, xb * s, y1 * s, xa * s, y1 * s]);
  } else {
    n = [0, 0, -1];
    const xa = lerp(x + 1, x, a0);
    const xb = lerp(x + 1, x, a1);
    p0 = [xa, y0, z]; p1 = [xb, y0, z]; p2 = [xb, y1, z]; p3 = [xa, y1, z];
    qs.quad(p0, p1, p2, p3, n, [-xa * s, y0 * s, -xb * s, y0 * s, -xb * s, y1 * s, -xa * s, y1 * s]);
  }
}

const WIN = { a0: 0.18, a1: 0.82, y0: 0.95, y1: 2.25 };

export function buildLevelChunks(W, lvl) {
  const L = W.levels[lvl];
  const N = L.w;
  const nc = Math.ceil(N / CHUNK);
  const chunks = [];
  const windows = [];
  for (let cz = 0; cz < nc; cz++)
    for (let cx = 0; cx < nc; cx++) {
      const cb = new ChunkBuilder();
      const x0 = cx * CHUNK;
      const z0 = cz * CHUNK;
      for (let z = z0; z < Math.min(N, z0 + CHUNK); z++)
        for (let x = x0; x < Math.min(N, x0 + CHUNK); x++) {
          const i = L.i(x, z);
          const t = L.tiles[i];
          if (isWallish(t) || t === T.FENCE) {
            // komşu boş tile'lara bakan yüzler
            const nbs = [[x + 1, z, 0], [x - 1, z, 1], [x, z + 1, 2], [x, z - 1, 3]];
            for (const [nx, nz, dir] of nbs) {
              if (!L.inb(nx, nz)) continue;
              const ni = L.i(nx, nz);
              const nt = L.tiles[ni];
              if (isWallish(nt) || nt === T.FENCE) continue;
              if (t === T.FENCE) continue; // çitler ayrı modelle çizilir
              if (lvl === 0 && t === T.ROCK) continue;
              const indoor = L.indoor[ni] && L.building[ni] >= 0;
              const key = t === T.ROCK ? 'rock' : indoor ? interiorWallKey(W, L, ni) : exteriorWallKey(W, L, i);
              const h = t === T.ROCK ? 2.9 : H;
              const qs = cb.set(key);
              if (L.win[i] && t === T.WALL) {
                wallFacePart(qs, x, z, dir, 0, 1, 0, WIN.y0);
                wallFacePart(qs, x, z, dir, 0, 1, WIN.y1, h);
                wallFacePart(qs, x, z, dir, 0, WIN.a0, WIN.y0, WIN.y1);
                wallFacePart(qs, x, z, dir, WIN.a1, 1, WIN.y0, WIN.y1);
                windows.push({ x, z, dir, key, h });
              } else wallFace(qs, x, z, dir, 0, h);
            }
            continue;
          }
          // zemin
          const fk = floorKey(L, t, i, lvl);
          const fq = cb.set(fk);
          const s = 0.5;
          fq.quad([x, 0, z + 1], [x + 1, 0, z + 1], [x + 1, 0, z], [x, 0, z], [0, 1, 0], [x * s, -(z + 1) * s, (x + 1) * s, -(z + 1) * s, (x + 1) * s, -z * s, x * s, -z * s]);
          // tavan
          if (L.indoor[i] && (lvl === 1 || L.building[i] >= 0)) {
            const ck = ceilingKey(W, L, i);
            const ch = lvl === 1 && L.building[i] < 0 ? 2.9 : H;
            cb.set(ck).quad([x, ch, z], [x + 1, ch, z], [x + 1, ch, z + 1], [x, ch, z + 1], [0, -1, 0], [x * s, z * s, (x + 1) * s, z * s, (x + 1) * s, (z + 1) * s, x * s, (z + 1) * s]);
          }
          // kapı lentosu
          const di = L.door[i];
          if (di >= 0) {
            const d = W.doors[di];
            const top = d.kind === 'gate' ? 3.4 : 2.3;
            const indoorKey = L.indoor[i] ? interiorWallKey(W, L, i) : exteriorWallKey(W, L, i);
            const q = cb.set(d.kind === 'gate' ? 'metalWall' : indoorKey);
            if (d.dir === 'ns') {
              wallFacePart(q, x, z, 3, 0, 1, top, H);
              wallFacePart(q, x, z, 2, 0, 1, top, H);
            } else {
              wallFacePart(q, x, z, 1, 0, 1, top, H);
              wallFacePart(q, x, z, 0, 0, 1, top, H);
            }
            q.quad([x, top, z], [x + 1, top, z], [x + 1, top, z + 1], [x, top, z + 1], [0, -1, 0], [0, 0, 0.5, 0, 0.5, 0.5, 0, 0.5]);
          }
        }
      // pencere iç kenarları (pervaz) – duvar kalınlığı boyunca
      chunks.push({ cx, cz, x: x0 + CHUNK / 2, z: z0 + CHUNK / 2, sets: cb.sets });
    }
  return { chunks, windows };
}

export const WINDOW_SPEC = WIN;
