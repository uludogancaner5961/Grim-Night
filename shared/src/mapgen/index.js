// Dünya üretiminin giriş noktası. Aynı seed + zorluk => birebir aynı dünya (sunucu ve istemcide).
import { RNG } from '../rng.js';
import { Level, positionFree, moveBox } from '../grid.js';
import { T, AREA, ZONE } from '../../constants/tiles.js';
import { getDifficulty } from '../../config/difficulty.js';
import { genSurface, makeSurfaceGate, plantForest, fixSurfaceConnectivity } from './surface.js';
import { genUnderground, makeUndergroundExit, addHouseBasements } from './underground.js';
import { furnishRooms, placePropQueue, placeLamps, placePortals, addBushHides } from './furnish.js';
import { placeProgression, placeLoot } from './progression.js';
import { validateWorld } from '../validate.js';

export const SURFACE_SIZE = 192;
export const UNDER_SIZE = 128;

function newWorld(seed, D) {
  return {
    seed,
    difficulty: D.id,
    levels: [new Level(0, SURFACE_SIZE, SURFACE_SIZE, T.GRASS), new Level(1, UNDER_SIZE, UNDER_SIZE, T.ROCK)],
    rooms: [],
    doors: [],
    portals: [],
    machines: [],
    items: [],
    hides: [],
    lamps: [],
    props: [],
    buildings: [],
    decor: [],
    bushes: [],
    propQueue: [],
    reserved: new Set(),
    meta: {},
    creatures: [],
    objectives: [],
    spawnPoints: [],
    code: '',
  };
}

export function buildWorld(seed, D, attempt) {
  const rng = new RNG((seed ^ Math.imul(attempt + 1, 0x9e3779b1)) >>> 0);
  const W = newWorld(seed, D);
  genSurface(W, rng.fork('surface'));
  genUnderground(W, rng.fork('underground'));
  addHouseBasements(W, rng.fork('house-basements'));
  const wantUnder = rng.fork('esc').chance(0.4);
  if (!wantUnder || !makeUndergroundExit(W, rng.fork('exit'))) makeSurfaceGate(W, rng.fork('gate'));
  placePortals(W, rng.fork('portals'));
  const sh = W.meta.shrine;
  W.propQueue.push({ type: 'shrine', lvl: 0, x: sh.x, z: sh.z, rot: 0 });
  // Terk edilmiş araba: oyuncunun önüne değil, yanına (bakış yönüne paralel) park edilir; görüşü ve yolu
  // kapatmaz.
  const sp = W.spawn;
  const fwd = { N: [0, 1], S: [0, -1], W: [1, 0], E: [-1, 0] }[sp.side] || [0, 1];
  const alongX = fwd[0] !== 0;
  const carRot = alongX ? 1 : 0; // rot 1: uzun kenar x ekseninde
  const cfw = alongX ? 4 : 2;
  const cfd = alongX ? 2 : 4;
  const ccx = sp.x - fwd[1] * 3.6 + fwd[0] * 0.5;
  const ccz = sp.z + fwd[0] * 3.6 + fwd[1] * 0.5;
  W.propQueue.push({ type: 'car', lvl: 0, x: Math.round(ccx - cfw / 2), z: Math.round(ccz - cfd / 2), rot: carRot });
  placePropQueue(W);
  plantForest(W, rng.fork('forest'));
  fixSurfaceConnectivity(W);
  addBushHides(W);
  furnishRooms(W, rng.fork('furnish'));
  placeLamps(W, rng.fork('lamps'));
  W.machines.push({ id: W.machines.length, type: 'shrine', lvl: 0, x: sh.x, z: sh.z, face: 'S', label: 'Taş sunak' });
  placeProgression(W, rng.fork('prog'), D);
  placeLoot(W, rng.fork('loot'), D);
  placeCreatures(W, rng.fork('creatures'), D);
  placeSpawnPoints(W);
  return W;
}

function placeSpawnPoints(W) {
  const L = W.levels[0];
  const sx = W.spawn.x;
  const sz = W.spawn.z;
  // Oyuncular başlangıç bakış yönüne DİK bir sıra halinde dizilir (yan yana); kimse bir arkadaşının sırtına
  // bakarak başlamaz. lat: yana (araba +lat tarafında, 3,6 m ötede), back: geriye doğru metre.
  const fwd = { N: [0, 1], S: [0, -1], W: [1, 0], E: [-1, 0] }[W.spawn.side] || [0, 1];
  const lv = [-fwd[1], fwd[0]];
  const slots = [[0, 0], [-1.5, 0], [1.5, 0], [-3, 0], [-4.5, 0], [-2.25, 1.8], [-6, 0], [-5.25, 1.8]];
  // Her nokta: oyuncunun gövdesi (yarıçap) hiçbir duvara, mobilyaya ya da modele değmez; önünde en az 2,5 m açık
  // yol vardır; diğer noktalardan en az 1,2 m uzaktır ve hiçbir arkadaşın tam önünde/arkasında değildir.
  // İstenen yuva uygun değilse, kurallara uyan en yakın nokta seçilir; kurallar yalnızca hiç aday kalmazsa gevşetilir.
  const shut = W.doors.map(() => ({ open: false }));
  const R = 0.34;
  const aheadClear = (x, z) => {
    let px = x;
    let pz = z;
    for (let i = 0; i < 10; i++) [px, pz] = moveBox(L, shut, px, pz, fwd[0] * 0.25, fwd[1] * 0.25, R);
    return Math.hypot(px - x, pz - z) > 2.45;
  };
  const inLine = (x, z, q) => {
    const rx = x - q.x;
    const rz = z - q.z;
    return Math.abs(rx * lv[0] + rz * lv[1]) < 0.9 && Math.abs(rx * fwd[0] + rz * fwd[1]) < 5;
  };
  const cands = [];
  for (let b = -16; b <= 16; b++)
    for (let a = -16; a <= 16; a++) {
      const x = sx + a * 0.5;
      const z = sz + b * 0.5;
      if (positionFree(L, shut, x, z, R)) cands.push({ x, z, clear: aheadClear(x, z) });
    }
  const rules = [
    (c) => c.clear && W.spawnPoints.every((q) => Math.hypot(q.x - c.x, q.z - c.z) >= 1.2 && !inLine(c.x, c.z, q)),
    (c) => W.spawnPoints.every((q) => Math.hypot(q.x - c.x, q.z - c.z) >= 1.2 && !inLine(c.x, c.z, q)),
    (c) => W.spawnPoints.every((q) => Math.hypot(q.x - c.x, q.z - c.z) >= 1.0),
  ];
  for (const [lat, back] of slots) {
    const tx = sx + lv[0] * lat - fwd[0] * back;
    const tz = sz + lv[1] * lat - fwd[1] * back;
    let pick = null;
    for (const rule of rules) {
      let bd = Infinity;
      for (const c of cands) {
        if (!rule(c)) continue;
        const d = Math.hypot(c.x - tx, c.z - tz);
        if (d < bd) {
          bd = d;
          pick = c;
        }
      }
      if (pick) break;
    }
    W.spawnPoints.push(pick ? { x: pick.x, z: pick.z } : { x: sx, z: sz });
  }
}

function farTile(W, rng, lvl, ok, minDistFrom, minDist) {
  const L = W.levels[lvl];
  for (let t = 0; t < 4000; t++) {
    const x = rng.int(2, L.w - 3);
    const z = rng.int(2, L.h - 3);
    const i = L.i(x, z);
    if (L.staticSolid(x, z) || L.door[i] >= 0) continue;
    if (!ok(i, x, z)) continue;
    if (minDistFrom && Math.hypot(x - minDistFrom.x, z - minDistFrom.z) < minDist) continue;
    return { x: x + 0.5, z: z + 0.5 };
  }
  return null;
}

function placeCreatures(W, rng, D) {
  const L0 = W.levels[0];
  const L1 = W.levels[1];
  const sp = W.spawn;
  const warden = farTile(W, rng, 0, (i) => L0.area[i] === AREA.OUTDOOR && L0.building[i] < 0, sp, 70) || farTile(W, rng, 0, (i) => L0.area[i] === AREA.OUTDOOR, sp, 40);
  W.creatures.push({ type: 'warden', lvl: 0, ...warden });
  const hollow = farTile(W, rng, 0, (i) => L0.zone[i] === ZONE.FOREST && L0.area[i] === AREA.OUTDOOR, sp, 50);
  if (hollow) W.creatures.push({ type: 'hollow', lvl: 0, ...hollow });
  const hosp = W.buildings[W.meta.hospital];
  const corr = W.rooms[hosp.corridor];
  W.creatures.push({ type: 'mannequin', lvl: 0, x: (corr.x0 + corr.x1 + 1) / 2, z: (corr.z0 + corr.z1 + 1) / 2 });
  const portalsU = W.portals.map((p) => p.b);
  const crawlerOk = (i, x, z) => L1.tiles[i] === T.DIRT && portalsU.every((p) => Math.abs(p.x - x) + Math.abs(p.z - z) > 18);
  const nCrawl = D.id === 'hard' ? 2 : 1;
  for (let k = 0; k < nCrawl; k++) {
    const c = farTile(W, rng, 1, crawlerOk, null, 0) || farTile(W, rng, 1, (i) => L1.tiles[i] === T.DIRT, null, 0);
    W.creatures.push({ type: 'crawler', lvl: 1, ...c });
  }
  placeThreatSpawns(W, rng.fork('threat'));
}

// Aşamalı gelişte yaratıkların ortaya çıkabileceği seed tabanlı aday noktalar. Sunucu, ortaya çıkış anında
// oyunculara yakın ya da görüş alanındaki adayları atlar ve sıradaki ilk uygun noktayı kullanır.
function placeThreatSpawns(W, rng) {
  const L0 = W.levels[0];
  const L1 = W.levels[1];
  const sp = W.spawn;
  const out = { warden: [], hollow: [], mannequin: [], crawler: [] };
  const add = (list, lvl, pt) => pt && list.push({ lvl, x: pt.x, z: pt.z });
  for (const c of W.creatures) out[c.type].push({ lvl: c.lvl, x: c.x, z: c.z });
  for (let k = 0; k < 7; k++) add(out.warden, 0, farTile(W, rng, 0, (i) => L0.area[i] === AREA.OUTDOOR && L0.building[i] < 0, sp, 45));
  for (let k = 0; k < 5; k++) add(out.hollow, 0, farTile(W, rng, 0, (i) => L0.zone[i] === ZONE.FOREST && L0.area[i] === AREA.OUTDOOR, sp, 40));
  const hosp = W.buildings[W.meta.hospital];
  for (const r of W.rooms) {
    if (r.building !== W.meta.hospital || out.mannequin.length >= 6) continue;
    const x = (r.x0 + r.x1 + 1) / 2;
    const z = (r.z0 + r.z1 + 1) / 2;
    if (!L0.staticSolid(Math.floor(x), Math.floor(z))) out.mannequin.push({ lvl: 0, x, z });
  }
  void hosp;
  for (let k = 0; k < 7; k++) add(out.crawler, 1, farTile(W, rng, 1, (i) => L1.tiles[i] === T.DIRT, null, 0));
  W.threatSpawns = out;
}

const cache = new Map();
export function generateWorld(seed, difficulty = 'normal') {
  const key = seed + ':' + difficulty;
  const D = getDifficulty(difficulty);
  let lastErr = null;
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const W = buildWorld(seed >>> 0, D, attempt);
      const v = validateWorld(W, D, { pruneLoot: true });
      if (v.ok) {
        W.attempt = attempt;
        cache.set(key, true);
        return W;
      }
      lastErr = new Error('validate: ' + v.reason);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('world generation failed');
}

export { validateWorld };
