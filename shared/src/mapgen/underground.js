// Yeraltı: laboratuvar, bodrumlar, mahzen, gizli oda ve onları bağlayan dolambaçlı tüneller.
import { T, ZONE, AREA } from '../../constants/tiles.js';
import { fbm } from '../rng.js';
import { findPath } from '../grid.js';
import { createBuilding, layoutBSP, layoutCorridor, addExteriorDoor, addDoor } from './buildings.js';
import { setRoomArea } from './surface.js';

function overlaps(a, list, margin) {
  for (const b of list) {
    if (a.x - margin < b.x + b.w && a.x + a.w + margin > b.x && a.z - margin < b.z + b.h && a.z + a.h + margin > b.z) return true;
  }
  return false;
}

export function reserve(W, lvl, x, z) {
  W.reserved.add(lvl * 100000 + z * W.levels[lvl].w + x);
}
export function isReserved(W, lvl, x, z) {
  return W.reserved.has(lvl * 100000 + z * W.levels[lvl].w + x);
}

// Bir odada duvara bitişik, kapıya bitişik olmayan bir tile seç
export function wallTileInRoom(W, L, room, rng, avoidDoors = true) {
  const cands = [];
  for (let z = room.z0; z <= room.z1; z++)
    for (let x = room.x0; x <= room.x1; x++) {
      const i = L.i(x, z);
      if (L.room[i] !== room.id || L.tiles[i] === T.WALL || L.block[i] || L.door[i] >= 0) continue;
      if (isReserved(W, L.idx, x, z)) continue;
      const nb = [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]];
      const wallAdj = nb.some(([nx, nz]) => L.get(nx, nz) === T.WALL && L.door[L.i(nx, nz)] < 0);
      if (!wallAdj) continue;
      if (avoidDoors && nb.some(([nx, nz]) => L.inb(nx, nz) && L.door[L.i(nx, nz)] >= 0)) continue;
      // köşegen kapı komşuluğunu da önle
      let nearDoor = false;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (L.inb(x + dx, z + dz) && L.door[L.i(x + dx, z + dz)] >= 0) nearDoor = true;
      if (avoidDoors && nearDoor) continue;
      // oda kenarında olmalı (ortada değil) – ama köşede bile olsa bağlantıyı kesmemeli
      cands.push([x, z]);
    }
  if (!cands.length) return null;
  return rng.pick(cands);
}

export function genUnderground(W, rng) {
  const L = W.levels[1];
  const N = L.w;
  for (let i = 0; i < N * N; i++) {
    L.tiles[i] = T.ROCK;
    L.zone[i] = ZONE.TUNNELS;
    L.area[i] = AREA.TUNNELS;
    L.indoor[i] = 1;
  }
  const placed = [];
  const tryPlace = (w, h, margin = 5) => {
    for (let t = 0; t < 2000; t++) {
      const x = rng.int(8, N - 8 - w);
      const z = rng.int(8, N - 8 - h);
      const r = { x, z, w, h };
      if (overlaps(r, placed, margin)) continue;
      placed.push(r);
      return r;
    }
    throw new Error('underground: placement failed');
  };
  const labRect = rng.chance(0.5) ? tryPlace(34, 22, 9) : tryPlace(22, 34, 9);
  const baRect = tryPlace(rng.int(13, 16), rng.int(10, 12));
  const bbRect = tryPlace(rng.int(12, 15), rng.int(10, 11));
  const cellarRect = tryPlace(rng.int(9, 11), rng.int(7, 9));
  const secretRect = tryPlace(9, 7);

  // Laboratuvar
  const lab = createBuilding(W, L, labRect, 'lab', { floor: T.TILE, zone: ZONE.LAB, area: AREA.LAB, roof: false });
  layoutCorridor(W, L, lab, rng.fork('lab'), { corridor: 3, roomMin: 5, roomMax: 8 }, [
    'lab', 'lab', 'office', 'server', 'storage', 'specimen', 'surgery', 'lab', 'dormitory', 'archive',
  ]);
  const sideRooms = lab.rooms.map((r) => W.rooms[r]).filter((r) => r.type !== 'corridor');
  sideRooms.sort((a, c) => (c.x1 - c.x0 + 1) * (c.z1 - c.z0 + 1) - (a.x1 - a.x0 + 1) * (a.z1 - a.z0 + 1));
  const core = sideRooms[0];
  core.type = 'core';
  setRoomArea(W, L, core, AREA.LAB_CORE, ZONE.LAB);
  const coreDoor = W.doors[core.corridorDoor];
  coreDoor.kind = 'vault';
  coreDoor.label = 'Laboratuvar çekirdeği';
  W.meta.labCore = core.id;
  W.meta.labCoreDoor = coreDoor.id;
  const labEndSides = lab.alongX ? ['W', 'E'] : ['N', 'S'];
  const labEntrance = addExteriorDoor(W, L, lab, rng.pick(labEndSides), rng, { kind: 'security', central: true, label: 'Laboratuvar kapısı', room: lab.corridor });
  W.meta.labDoor = labEntrance.id;
  W.meta.lab = lab.id;
  // tuş takımı: kod kapısının koridor tarafında, kapının yanındaki duvarda
  {
    const corr = W.rooms[lab.corridor];
    const d = coreDoor;
    const cands = d.dir === 'ns' ? [[d.x - 1, d.z], [d.x + 1, d.z]] : [[d.x, d.z - 1], [d.x, d.z + 1]];
    const wallT = cands.find(([x, z]) => L.get(x, z) === T.WALL) || cands[0];
    // koridor tarafındaki yüz yönü
    let face = 'N';
    if (d.dir === 'ns') face = L.room[L.i(d.x, d.z - 1)] === corr.id ? 'N' : 'S';
    else face = L.room[L.i(d.x - 1, d.z)] === corr.id ? 'W' : 'E';
    W.machines.push({ id: W.machines.length, type: 'keypad', lvl: 1, x: wallT[0], z: wallT[1], face, doorId: d.id, label: 'Tuş takımı' });
  }

  // Bodrum A (malikâne altı)
  const ba = createBuilding(W, L, baRect, 'basement', { floor: T.CONCRETE, zone: ZONE.BASEMENT, area: AREA.BASEMENT, roof: false });
  layoutBSP(W, L, ba, rng.fork('ba'), { min: 3, max: 7, depthMin: 1, depthMax: 2 }, ['cellar', 'boiler', 'wine', 'storage']);
  const baDoor = addExteriorDoor(W, L, ba, rng.pick(['N', 'S', 'E', 'W']), rng, { kind: 'metal', label: 'Bodrum çıkışı' });
  // Bodrum B (hastane altı)
  const bb = createBuilding(W, L, bbRect, 'basement', { floor: T.CONCRETE, zone: ZONE.BASEMENT, area: AREA.HOSPITAL_LOWER, roof: false });
  layoutBSP(W, L, bb, rng.fork('bb'), { min: 3, max: 7, depthMin: 1, depthMax: 2 }, ['morgue', 'boiler', 'storage']);
  const bbDoor = addExteriorDoor(W, L, bb, rng.pick(['N', 'S', 'E', 'W']), rng, { kind: 'metal', label: 'Morg çıkışı' });
  // Mahzen (depo altı)
  const cel = createBuilding(W, L, cellarRect, 'cellar', { floor: T.CONCRETE, zone: ZONE.BASEMENT, area: AREA.TUNNELS, roof: false });
  layoutBSP(W, L, cel, rng.fork('cel'), { min: 3, max: 20, depthMin: 0, depthMax: 0 }, ['cellar']);
  const celDoor = addExteriorDoor(W, L, cel, rng.pick(['N', 'S', 'E', 'W']), rng, { kind: 'metal', label: 'Mahzen kapısı' });
  // Gizli oda
  const sec = createBuilding(W, L, secretRect, 'secret', { floor: T.WOOD, zone: ZONE.SECRET, area: AREA.SECRET, roof: false });
  layoutBSP(W, L, sec, rng.fork('sec'), { min: 3, max: 20, depthMin: 0, depthMax: 0 }, ['ritual']);
  const secDoor = addExteriorDoor(W, L, sec, rng.pick(['N', 'S', 'E', 'W']), rng, { kind: 'vent', hidden: true, label: 'Havalandırma kapağı' });
  W.meta.secretDoor = secDoor.id;

  for (const d of [labEntrance, baDoor, bbDoor, celDoor, secDoor]) if (!d) throw new Error('underground: door failed');

  // --- Tüneller ---
  const forbid = new Uint8Array(N * N);
  for (const b of W.buildings) {
    if (b.lvl !== 1) continue;
    for (let z = b.z - 1; z <= b.z + b.h; z++) for (let x = b.x - 1; x <= b.x + b.w; x++) if (L.inb(x, z)) forbid[L.i(x, z)] = 1;
  }
  const doorsOut = [labEntrance, baDoor, bbDoor, celDoor, secDoor].map((d) => d.outside);
  for (const [x, z] of doorsOut) forbid[L.i(x, z)] = 0;
  const tseed = W.seed ^ 0x7a11;
  const passable = (i, x, z) => x > 1 && z > 1 && x < N - 2 && z < N - 2 && !forbid[i];
  const cost = (i) => {
    if (L.tiles[i] === T.DIRT || L.tiles[i] === T.CONCRETE) return -0.5;
    const x = i % N;
    const z = (i - x) / N;
    return fbm(x * 0.09, z * 0.09, tseed, 2) * 3.5;
  };
  const carve = (p) => {
    if (!p) throw new Error('underground: tunnel failed');
    for (const [x, z] of p) {
      for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const tx = x + dx;
        const tz = z + dz;
        if (!L.inb(tx, tz)) continue;
        const i = L.i(tx, tz);
        if (forbid[i] && !(dx === 0 && dz === 0)) continue;
        if (L.tiles[i] === T.ROCK) {
          L.tiles[i] = T.DIRT;
          L.zone[i] = ZONE.TUNNELS;
          L.area[i] = AREA.TUNNELS;
        }
      }
    }
  };
  // zincir halinde bağla: her kapıyı önceki bağlı noktalardan en yakınına
  const order = rng.shuffle(doorsOut.slice());
  const connected = [order[0]];
  for (let k = 1; k < order.length; k++) {
    const [x, z] = order[k];
    let best = connected[0];
    let bd = Infinity;
    for (const c of connected) {
      const dd = (c[0] - x) * (c[0] - x) + (c[1] - z) * (c[1] - z);
      if (dd < bd) {
        bd = dd;
        best = c;
      }
    }
    carve(findPath(L, x, z, best[0], best[1], passable, 40000, cost));
    connected.push([x, z]);
  }
  // fazladan döngü bağlantısı (tek yol yerine)
  if (order.length > 3) carve(findPath(L, order[1][0], order[1][1], order[order.length - 1][0], order[order.length - 1][1], passable, 40000, cost));
  for (const [x, z] of doorsOut) {
    const i = L.i(x, z);
    L.tiles[i] = T.DIRT;
    L.area[i] = AREA.TUNNELS;
  }

  // Kuyu dibi: ağdan uzak bir çıkmaz sokak
  let wellBottom = null;
  for (let t = 0; t < 600 && !wellBottom; t++) {
    const x = rng.int(6, N - 8);
    const z = rng.int(6, N - 8);
    const r = { x: x - 2, z: z - 2, w: 5, h: 5 };
    if (overlaps(r, placed, 4)) continue;
    let near = Infinity;
    for (let zz = 0; zz < N; zz += 2) for (let xx = 0; xx < N; xx += 2) if (L.tiles[L.i(xx, zz)] === T.DIRT) near = Math.min(near, Math.abs(xx - x) + Math.abs(zz - z));
    if (near < 10 || near > 40) continue;
    wellBottom = [x, z];
  }
  if (!wellBottom) throw new Error('underground: well bottom');
  // en yakın tünel tile'ına bağla
  {
    let best = null;
    let bd = Infinity;
    for (let i = 0; i < N * N; i++) {
      if (L.tiles[i] !== T.DIRT) continue;
      const x = i % N;
      const z = (i - x) / N;
      const dd = Math.abs(x - wellBottom[0]) + Math.abs(z - wellBottom[1]);
      if (dd < bd) {
        bd = dd;
        best = [x, z];
      }
    }
    carve(findPath(L, wellBottom[0], wellBottom[1], best[0], best[1], passable, 40000, cost));
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const i = L.i(wellBottom[0] + dx, wellBottom[1] + dz);
      if (L.tiles[i] === T.ROCK) L.tiles[i] = T.DIRT;
    }
  }
  W.meta.wellBottom = { x: wellBottom[0], z: wellBottom[1] };

  return { lab, ba, bb, cel, sec, core, wellBottom, placed };
}

// Yeraltı kaçış varyantı: çekirdek odanın dış duvarından bir çıkış kuyusu açar.
export function makeUndergroundExit(W, rng) {
  const L = W.levels[1];
  const core = W.rooms[W.meta.labCore];
  const lab = W.buildings[W.meta.lab];
  const bx1 = lab.x + lab.w - 1;
  const bz1 = lab.z + lab.h - 1;
  const cands = [];
  for (let z = core.z0; z <= core.z1; z++)
    for (let x = core.x0; x <= core.x1; x++) {
      const tests = [];
      if (z === lab.z + 1) tests.push(['N', x, lab.z, 0, -1]);
      if (z === bz1 - 1) tests.push(['S', x, bz1, 0, 1]);
      if (x === lab.x + 1) tests.push(['W', lab.x, z, -1, 0]);
      if (x === bx1 - 1) tests.push(['E', bx1, z, 1, 0]);
      for (const [side, wx, wz, dx, dz] of tests) {
        let ok = true;
        for (let k = 1; k <= 7 && ok; k++)
          for (let s = -2; s <= 2 && ok; s++) {
            const tx = wx + dx * k + (dz !== 0 ? s : 0);
            const tz = wz + dz * k + (dx !== 0 ? s : 0);
            if (!L.inb(tx, tz) || tx < 2 || tz < 2 || tx >= L.w - 2 || tz >= L.h - 2 || L.tiles[L.i(tx, tz)] !== T.ROCK) ok = false;
          }
        if (ok) cands.push([side, wx, wz, dx, dz]);
      }
    }
  if (!cands.length) return null;
  const [side, wx, wz, dx, dz] = rng.pick(cands);
  const group = W.doors.length + 2000;
  const tiles = [];
  for (let k = 1; k <= 6; k++)
    for (let s = -1; s <= 1; s++) {
      const tx = wx + dx * k + (dz !== 0 ? s : 0);
      const tz = wz + dz * k + (dx !== 0 ? s : 0);
      const i = L.i(tx, tz);
      L.tiles[i] = T.CONCRETE;
      L.area[i] = AREA.ESCAPE;
      L.zone[i] = ZONE.ESCAPE;
      L.indoor[i] = 1;
      if (k >= 4) tiles.push([tx, tz]);
    }
  // çevresini duvar yap
  for (let k = 1; k <= 7; k++)
    for (let s = -2; s <= 2; s++) {
      const tx = wx + dx * k + (dz !== 0 ? s : 0);
      const tz = wz + dz * k + (dx !== 0 ? s : 0);
      const i = L.i(tx, tz);
      if (L.tiles[i] === T.ROCK) L.tiles[i] = T.WALL;
    }
  const d = addDoor(W, L, wx, wz, side === 'N' || side === 'S' ? 'ns' : 'ew', { kind: 'vault', group, lock: { type: 'escape' }, label: 'Acil çıkış kapısı' });
  d.building = lab.id;
  const inward = { N: 'S', S: 'N', W: 'E', E: 'W' }[side];
  W.escape = { lvl: 1, kind: 'shaft', doors: [d.id], group, tiles, inner: [wx - dx, wz - dz] };
  // mekanizma ve kollar çekirdek odanın duvarlarına
  const used = new Set([L.i(wx, wz)]);
  const wallSpot = (prefFar) => {
    const spots = [];
    for (let z = core.z0; z <= core.z1; z++)
      for (let x = core.x0; x <= core.x1; x++) {
        for (const [nx, nz, face] of [[x + 1, z, 'W'], [x - 1, z, 'E'], [x, z + 1, 'N'], [x, z - 1, 'S']]) {
          const ni = L.i(nx, nz);
          if (L.tiles[ni] !== T.WALL || L.door[ni] >= 0 || used.has(ni)) continue;
          if (L.door[L.i(x, z)] >= 0) continue;
          spots.push([nx, nz, face, x, z]);
        }
      }
    if (!spots.length) return null;
    const pickSpot = (sp) => {
      reserve(W, 1, sp[3], sp[4]);
      return sp;
    };
    if (prefFar) {
      spots.sort((a, c) => Math.abs(c[3] - prefFar[0]) + Math.abs(c[4] - prefFar[1]) - (Math.abs(a[3] - prefFar[0]) + Math.abs(a[4] - prefFar[1])));
      return pickSpot(spots[0]);
    }
    return pickSpot(rng.pick(spots));
  };
  reserve(W, 1, wx - dx, wz - dz);
  const m = wallSpot(null);
  used.add(L.i(m[0], m[1]));
  W.machines.push({ id: W.machines.length, type: 'gate_mech', lvl: 1, x: m[0], z: m[1], face: m[2], need: 'gate_part', count: 2, progress: 0, label: 'Acil çıkış mekanizması' });
  const l1spot = wallSpot([wx, wz]);
  used.add(L.i(l1spot[0], l1spot[1]));
  const l2spot = wallSpot([l1spot[3], l1spot[4]]);
  const l1 = W.machines.length;
  W.machines.push({ id: l1, type: 'lever', lvl: 1, x: l1spot[0], z: l1spot[1], face: l1spot[2], pair: l1 + 1, label: 'Acil çıkış kolu' });
  W.machines.push({ id: l1 + 1, type: 'lever', lvl: 1, x: l2spot[0], z: l2spot[1], face: l2spot[2], pair: l1, label: 'Acil çıkış kolu' });
  void inward;
  return W.escape;
}

// Bodrumlu evler: bazı evlerin altında, yalnızca evin içindeki merdivenle inilen küçük bir bodrum vardır.
// Bodrum yeraltı katında kayanın içine oyulmuş ayrı bir odadır (tünellere bağlanmaz); alanı evinkiyle aynıdır,
// bu yüzden görev zincirini etkilemez. İçinde eşya olabilir de olmayabilir de.
export function addHouseBasements(W, rng) {
  const L0 = W.levels[0];
  const L1 = W.levels[1];
  W.meta.houseBasements = [];
  const cands = [...(W.meta.houses || []), ...(W.meta.extraBuildings || [])].map((id) => W.buildings[id]).filter((b) => ['house', 'family', 'cabin'].includes(b.kind) && b.rooms.some((r) => W.rooms[r].area === AREA.OUTDOOR));
  const n = Math.min(cands.length, rng.int(1, 3));
  const picks = rng.shuffle([...cands]).slice(0, n);
  const free = (x0, z0, w, h, m) => {
    if (x0 - m < 2 || z0 - m < 2 || x0 + w + m >= L1.w - 2 || z0 + h + m >= L1.h - 2) return false;
    for (let z = z0 - m; z < z0 + h + m; z++)
      for (let x = x0 - m; x < x0 + w + m; x++) if (L1.tiles[L1.i(x, z)] !== T.ROCK || isReserved(W, 1, x, z)) return false;
    return true;
  };
  for (const hb of picks) {
    const w = rng.int(7, 9);
    const h = rng.int(6, 7);
    let rect = null;
    for (let t = 0; t < 400 && !rect; t++) {
      const x = rng.int(4, L1.w - w - 5);
      const z = rng.int(4, L1.h - h - 5);
      if (free(x, z, w, h, 3)) rect = { x, z, w, h };
    }
    if (!rect) continue;
    const bb = createBuilding(W, L1, rect, 'house_basement', { floor: T.CONCRETE, zone: ZONE.BASEMENT, area: AREA.OUTDOOR, roof: false });
    layoutBSP(W, L1, bb, rng.fork('hb' + bb.id), { min: 3, max: 6, depthMin: 0, depthMax: 1 }, ['cellar', 'storage']);
    // çevresindeki kaya şeridi ayrılır (sonraki yapılar bodruma oyulmasın); iç kısım merdiven için serbest kalır
    for (let z = rect.z - 2; z <= rect.z + rect.h + 1; z++)
      for (let x = rect.x - 2; x <= rect.x + rect.w + 1; x++) {
        const inside = x >= rect.x && z >= rect.z && x < rect.x + rect.w && z < rect.z + rect.h;
        if (!inside) reserve(W, 1, x, z);
      }
    // evin içinde merdivenin konacağı oda (dış kapısı olmayan bir oda tercih edilir)
    const rooms = hb.rooms.map((r) => W.rooms[r]).filter((r) => r.area === AREA.OUTDOOR);
    const room = rooms.find((r) => !r.doors.some((d) => W.doors[d].exterior)) || rooms[0];
    W.meta.houseBasements.push({ house: hb.id, houseRoom: room.id, basement: bb.id, basementRoom: bb.rooms[0] });
    hb.hasBasement = true;
    void L0;
  }
}
