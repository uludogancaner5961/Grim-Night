// Yüzey dünyası: orman, köy, malikâne, hastane, depolar, yollar, kuyu, sunak, kaçış kapısı.
import { T, ZONE, AREA } from '../../constants/tiles.js';
import { fbm } from '../rng.js';
import { findPath } from '../grid.js';
import { createBuilding, layoutBSP, layoutCorridor, addExteriorDoor, addWindows, isLeafSafe, addDoor } from './buildings.js';

const BORDER = 4;

function overlaps(a, list, margin) {
  for (const b of list) {
    if (a.x - margin < b.x + b.w && a.x + a.w + margin > b.x && a.z - margin < b.z + b.h && a.z + a.h + margin > b.z) return true;
  }
  return false;
}

function d2(ax, az, bx, bz) {
  return (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
}

function sideToward(rect, tx, tz) {
  const cx = rect.x + rect.w / 2;
  const cz = rect.z + rect.h / 2;
  const dx = tx - cx;
  const dz = tz - cz;
  if (Math.abs(dx) * rect.h > Math.abs(dz) * rect.w) return dx > 0 ? 'E' : 'W';
  return dz > 0 ? 'S' : 'N';
}

const OPPOSITE = { N: 'S', S: 'N', E: 'W', W: 'E' };

function setRoomFloor(W, L, room, floor) {
  for (let z = room.z0; z <= room.z1; z++)
    for (let x = room.x0; x <= room.x1; x++) {
      const i = L.i(x, z);
      if (L.room[i] === room.id && L.tiles[i] !== T.WALL) L.tiles[i] = floor;
    }
}

export function setRoomArea(W, L, room, area, zone) {
  room.area = area;
  if (zone) room.zone = zone;
  for (let z = room.z0; z <= room.z1; z++)
    for (let x = room.x0; x <= room.x1; x++) {
      const i = L.i(x, z);
      if (L.room[i] === room.id) {
        L.area[i] = area;
        if (zone) L.zone[i] = zone;
      }
    }
}

export function genSurface(W, rng) {
  const L = W.levels[0];
  const N = L.w;
  const seed = W.seed;
  for (let z = 0; z < N; z++)
    for (let x = 0; x < N; x++) {
      const i = L.i(x, z);
      const edge = x < BORDER || z < BORDER || x >= N - BORDER || z >= N - BORDER;
      L.tiles[i] = edge ? T.TREE : T.GRASS;
      L.zone[i] = ZONE.FOREST;
      L.area[i] = AREA.OUTDOOR;
    }

  // --- Doğma ve kaçış kenarları ---
  const sides = ['N', 'E', 'S', 'W'];
  const spawnSide = rng.pick(sides);
  const escapeSide = rng.pick(sides.filter((s) => s !== spawnSide));
  W.meta.spawnSide = spawnSide;
  W.meta.escapeSide = escapeSide;
  const along = rng.int(Math.floor(N * 0.28), Math.floor(N * 0.72));
  const inset = BORDER + 9;
  const spawn = spawnSide === 'N' ? [along, inset] : spawnSide === 'S' ? [along, N - 1 - inset] : spawnSide === 'W' ? [inset, along] : [N - 1 - inset, along];
  W.spawn = { lvl: 0, x: spawn[0] + 0.5, z: spawn[1] + 0.5, side: spawnSide };

  const placed = [];
  const keepOut = [{ x: spawn[0] - 8, z: spawn[1] - 8, w: 17, h: 17 }];

  // --- Köy merkezi ---
  let vc = null;
  for (let t = 0; t < 400 && !vc; t++) {
    const x = rng.int(Math.floor(N * 0.3), Math.floor(N * 0.7));
    const z = rng.int(Math.floor(N * 0.3), Math.floor(N * 0.7));
    if (d2(x, z, spawn[0], spawn[1]) < 45 * 45) continue;
    vc = [x, z];
  }
  if (!vc) vc = [Math.floor(N / 2), Math.floor(N / 2)];
  W.meta.village = { x: vc[0], z: vc[1] };
  const plazaR = 7;
  const plazaRect = { x: vc[0] - plazaR, z: vc[1] - plazaR, w: plazaR * 2 + 1, h: plazaR * 2 + 1 };
  keepOut.push(plazaRect);

  const tryPlace = (w, h, ok, margin = 4, tries = 600) => {
    for (let t = 0; t < tries; t++) {
      const x = rng.int(BORDER + 5, N - BORDER - 5 - w);
      const z = rng.int(BORDER + 5, N - BORDER - 5 - h);
      const r = { x, z, w, h };
      if (overlaps(r, placed, margin) || overlaps(r, keepOut, 3)) continue;
      if (!ok(r)) continue;
      placed.push(r);
      return r;
    }
    return null;
  };
  const center = (r) => [r.x + r.w / 2, r.z + r.h / 2];

  // Malikâne: doğma noktasından uzak
  const mansionRect =
    tryPlace(30, 22, (r) => {
      const [cx, cz] = center(r);
      return d2(cx, cz, spawn[0], spawn[1]) > 60 * 60 && d2(cx, cz, vc[0], vc[1]) > 34 * 34 && d2(cx, cz, vc[0], vc[1]) < 70 * 70;
    }, 6) || tryPlace(28, 20, () => true, 5, 2000);
  const hospitalRect =
    tryPlace(28, 17, (r) => {
      const [cx, cz] = center(r);
      return d2(cx, cz, spawn[0], spawn[1]) > 45 * 45 && d2(cx, cz, vc[0], vc[1]) > 30 * 30;
    }, 6) || tryPlace(26, 15, () => true, 5, 2000);
  const whA = tryPlace(rng.int(14, 17), rng.int(10, 12), (r) => {
    const [cx, cz] = center(r);
    const dd = d2(cx, cz, vc[0], vc[1]);
    return dd > 18 * 18 && dd < 50 * 50;
  }) || tryPlace(14, 10, () => true, 4, 2000);
  const whB = tryPlace(rng.int(12, 15), rng.int(9, 11), (r) => {
    const [cx, cz] = center(r);
    const dd = d2(cx, cz, vc[0], vc[1]);
    return dd > 18 * 18 && dd < 60 * 60;
  }) || tryPlace(12, 9, () => true, 4, 2000);
  const houseRects = [];
  const houseCount = rng.int(4, 6);
  for (let k = 0; k < houseCount; k++) {
    const r = tryPlace(rng.int(8, 11), rng.int(7, 9), (rr) => {
      const [cx, cz] = center(rr);
      const dd = d2(cx, cz, vc[0], vc[1]);
      return dd > 11 * 11 && dd < 26 * 26;
    }, 3);
    if (r) houseRects.push(r);
  }
  // Ek yapılar (seed'e göre sayı ve yer değişir): iki katlı aile evleri, eski apartman, garajlar, yıkık evler,
  // orman kulübeleri. Hepsi isteğe bağlı keşif alanıdır; görev zinciri bunlara bağlı değildir.
  const ring = (lo, hi) => (rr) => {
    const [cx, cz] = center(rr);
    const dd = d2(cx, cz, vc[0], vc[1]);
    return dd > lo * lo && dd < hi * hi;
  };
  const extraRects = [];
  const want = (kind, n, w, h, pred, margin = 3) => {
    for (let k = 0; k < n; k++) {
      const r = tryPlace(w(), h(), pred, margin);
      if (r) extraRects.push({ kind, r });
    }
  };
  want('family', rng.int(1, 2), () => rng.int(11, 13), () => rng.int(9, 10), ring(18, 40));
  want('apartment', rng.chance(0.75) ? 1 : 0, () => rng.int(15, 17), () => rng.int(11, 12), ring(28, 58));
  want('garage', rng.int(1, 2), () => rng.int(8, 9), () => 7, ring(14, 42));
  want('ruin', rng.int(1, 2), () => rng.int(8, 10), () => rng.int(7, 8), ring(22, 52));
  want('cabin', rng.int(2, 3), () => rng.int(6, 7), () => rng.int(5, 6), (rr) => {
    const [cx, cz] = center(rr);
    return d2(cx, cz, vc[0], vc[1]) > 46 * 46 && d2(cx, cz, spawn[0], spawn[1]) > 30 * 30;
  }, 4);

  // Köy zone'u
  for (let z = 0; z < N; z++)
    for (let x = 0; x < N; x++) {
      if (d2(x, z, vc[0], vc[1]) < 30 * 30) L.zone[L.i(x, z)] = ZONE.VILLAGE;
    }

  // --- Binaları oluştur ---
  const mansion = createBuilding(W, L, mansionRect, 'mansion', { floor: T.WOOD, zone: ZONE.MANSION, area: AREA.MANSION });
  layoutBSP(W, L, mansion, rng.fork('mansion'), { min: 3, max: 8, depthMin: 2, depthMax: 6 }, [
    'foyer', 'living', 'dining', 'kitchen', 'library', 'study', 'bedroom', 'bedroom', 'bathroom', 'nursery', 'chapel', 'bedroom', 'storage', 'bedroom',
  ]);
  const mSide = sideToward(mansionRect, vc[0], vc[1]);
  const mFront = addExteriorDoor(W, L, mansion, mSide, rng, { kind: 'grand', central: true, label: 'Malikâne ön kapısı' });
  const mBack = addExteriorDoor(W, L, mansion, OPPOSITE[mSide], rng, { kind: 'wood', label: 'Malikâne arka kapısı' });
  W.meta.mansionFront = mFront.id;
  W.meta.mansionBack = mBack ? mBack.id : -1;
  // giriş odası
  const foyerId = W.rooms[mFront.rooms[0]].id;
  W.rooms[foyerId].type = 'foyer';
  for (const rid of mansion.rooms) {
    const r = W.rooms[rid];
    if (['bedroom', 'living', 'nursery', 'library'].includes(r.type)) setRoomFloor(W, L, r, T.CARPET);
    if (['kitchen', 'bathroom'].includes(r.type)) setRoomFloor(W, L, r, T.TILE);
  }
  const leafRooms = (b, exclude) =>
    b.rooms.filter((rid) => {
      const r = W.rooms[rid];
      if (exclude.includes(rid)) return false;
      if (r.type === 'corridor') return false;
      const area = (r.x1 - r.x0 + 1) * (r.z1 - r.z0 + 1);
      if (area < 6) return false;
      const ext = r.doors.some((did) => W.doors[did].exterior);
      if (ext) return false;
      return isLeafSafe(W, b, rid, foyerIdFor(b));
    });
  const foyerIdFor = (b) => (b.id === mansion.id ? foyerId : b.rooms[0]);
  // gizli oda ve bodrum merdiveni odası
  const secretCands = leafRooms(mansion, [foyerId]);
  if (secretCands.length < 2) throw new Error('mansion: not enough leaf rooms');
  secretCands.sort((a, c) => roomArea(W.rooms[a]) - roomArea(W.rooms[c]));
  const secretRoom = W.rooms[secretCands[0]];
  secretRoom.type = 'secret';
  setRoomArea(W, L, secretRoom, AREA.MANSION_SECRET, ZONE.SECRET);
  setRoomFloor(W, L, secretRoom, T.WOOD);
  const stairCands = leafRooms(mansion, [foyerId, secretRoom.id]).filter((rid) => {
    // gizli oda bağlantısını kesmesin
    return !W.rooms[secretRoom.id].doors.some((did) => (W.doors[did].rooms || []).includes(rid));
  });
  if (!stairCands.length) throw new Error('mansion: no stairs room');
  const stairsRoom = W.rooms[rng.pick(stairCands)];
  stairsRoom.type = 'stairs';
  setRoomArea(W, L, stairsRoom, AREA.BASEMENT, ZONE.MANSION);
  setRoomFloor(W, L, stairsRoom, T.WOOD);
  W.meta.mansion = mansion.id;
  W.meta.mansionSecretRoom = secretRoom.id;
  W.meta.mansionStairsRoom = stairsRoom.id;
  addWindows(L, mansion, rng, 0.55);

  // Hastane
  const hospital = createBuilding(W, L, hospitalRect, 'hospital', { floor: T.TILE, zone: ZONE.HOSPITAL, area: AREA.HOSPITAL });
  layoutCorridor(W, L, hospital, rng.fork('hospital'), { corridor: 3, roomMin: 4, roomMax: 6 }, [
    'ward', 'ward', 'office', 'operating', 'pharmacy', 'reception', 'storage', 'bathroom', 'ward', 'records', 'ward',
  ]);
  const hSideTarget = sideToward(hospitalRect, vc[0], vc[1]);
  const hEndSides = hospital.alongX ? ['W', 'E'] : ['N', 'S'];
  const hSide = hEndSides.includes(hSideTarget) ? hSideTarget : rng.pick(hEndSides);
  const hFront = addExteriorDoor(W, L, hospital, hSide, rng, { kind: 'double', central: true, label: 'Hastane girişi', room: hospital.corridor });
  W.meta.hospitalFront = hFront.id;
  const hLeaves = hospital.rooms.filter((rid) => W.rooms[rid].type !== 'corridor' && !W.rooms[rid].doors.some((d) => W.doors[d].exterior));
  const hStairs = W.rooms[rng.pick(hLeaves)];
  hStairs.type = 'stairs';
  setRoomArea(W, L, hStairs, AREA.HOSPITAL_LOWER, ZONE.HOSPITAL);
  W.meta.hospital = hospital.id;
  W.meta.hospitalStairsRoom = hStairs.id;
  addWindows(L, hospital, rng, 0.5);

  // Depolar
  const mkWarehouse = (rect, area, label) => {
    const b = createBuilding(W, L, rect, 'warehouse', { floor: T.CONCRETE, zone: ZONE.WAREHOUSE, area });
    layoutBSP(W, L, b, rng.fork('wh' + area), { min: 4, max: 13, depthMin: 0, depthMax: 1 }, ['warehouse', 'office']);
    const d = addExteriorDoor(W, L, b, sideToward(rect, vc[0], vc[1]), rng, { kind: 'shutter', central: true, label });
    addWindows(L, b, rng, 0.15);
    return { b, d };
  };
  const wa = mkWarehouse(whA, AREA.WAREHOUSE_A, 'Büyük depo kapısı');
  const wb = mkWarehouse(whB, AREA.WAREHOUSE_B, 'Zincirli depo kapısı');
  W.meta.warehouseA = wa.b.id;
  W.meta.warehouseB = wb.b.id;
  W.meta.warehouseADoor = wa.d.id;
  W.meta.warehouseBDoor = wb.d.id;

  // Köy evleri
  W.meta.houses = [];
  for (const r of houseRects) {
    const b = createBuilding(W, L, r, 'house', { floor: T.WOOD, zone: ZONE.VILLAGE, area: AREA.OUTDOOR });
    layoutBSP(W, L, b, rng.fork('house' + b.id), { min: 3, max: 6, depthMin: 1, depthMax: 3 }, ['living', 'kitchen', 'bedroom', 'bedroom', 'bathroom']);
    addExteriorDoor(W, L, b, sideToward(r, vc[0], vc[1]), rng, { kind: 'wood', central: false, label: 'Ev kapısı' });
    for (const rid of b.rooms) {
      const rm = W.rooms[rid];
      if (rm.type === 'kitchen' || rm.type === 'bathroom') setRoomFloor(W, L, rm, T.TILE);
    }
    addWindows(L, b, rng, 0.45);
    W.meta.houses.push(b.id);
  }
  // Ek yapılar
  W.meta.extraBuildings = [];
  for (const { kind, r } of extraRects) {
    const forest = kind === 'cabin';
    const floor = kind === 'garage' ? T.CONCRETE : kind === 'apartment' ? T.TILE : kind === 'ruin' ? T.DIRT : T.WOOD;
    const b = createBuilding(W, L, r, kind, { floor, zone: forest ? ZONE.FOREST : ZONE.VILLAGE, area: AREA.OUTDOOR });
    const brng = rng.fork(kind + b.id);
    if (kind === 'apartment') {
      layoutCorridor(W, L, b, brng, { corridor: 2, roomMin: 3, roomMax: 5 }, ['flat', 'flat', 'bathroom', 'flat', 'storage', 'flat', 'kitchen', 'flat']);
      b.stories = 3;
    } else if (kind === 'family') {
      layoutBSP(W, L, b, brng, { min: 3, max: 6, depthMin: 2, depthMax: 3 }, ['living', 'kitchen', 'bedroom', 'bedroom', 'bathroom', 'study', 'nursery']);
      b.stories = 2;
    } else if (kind === 'garage') {
      layoutBSP(W, L, b, brng, { min: 4, max: 9, depthMin: 0, depthMax: 0 }, ['garage']);
    } else if (kind === 'cabin') {
      layoutBSP(W, L, b, brng, { min: 3, max: 5, depthMin: 0, depthMax: 1 }, ['living', 'bedroom']);
    } else {
      layoutBSP(W, L, b, brng, { min: 3, max: 5, depthMin: 1, depthMax: 2 }, ['living', 'bedroom', 'kitchen']);
    }
    const side = forest ? brng.pick(['N', 'S', 'E', 'W']) : sideToward(r, vc[0], vc[1]);
    addExteriorDoor(W, L, b, side, brng, { kind: kind === 'garage' || kind === 'apartment' ? 'metal' : 'wood', central: kind === 'apartment', label: { family: 'Ev kapısı', apartment: 'Apartman girişi', garage: 'Garaj kapısı', ruin: 'Çürümüş kapı', cabin: 'Kulübe kapısı' }[kind], room: kind === 'apartment' ? b.corridor : undefined });
    for (const rid of b.rooms) {
      const rm = W.rooms[rid];
      if (rm.type === 'kitchen' || rm.type === 'bathroom') setRoomFloor(W, L, rm, T.TILE);
    }
    if (kind === 'ruin') ruinBuilding(W, L, b, brng);
    else addWindows(L, b, brng, kind === 'garage' ? 0.15 : 0.45);
    W.meta.extraBuildings.push(b.id);
  }
  // Bir köy evi kilitli olabilir (çekiçle kırılır) – opsiyonel ganimet
  if (W.meta.houses.length >= 4 && rng.chance(0.6)) {
    const hb = W.buildings[rng.pick(W.meta.houses)];
    const hd = W.doors[hb.entrances[0]];
    for (const rid of hb.rooms) setRoomArea(W, L, W.rooms[rid], AREA.VILLAGE_LOCKED, ZONE.VILLAGE);
    W.meta.lockedHouseDoor = hd.id;
  }

  // --- Meydan ---
  for (let z = vc[1] - plazaR; z <= vc[1] + plazaR; z++)
    for (let x = vc[0] - plazaR; x <= vc[0] + plazaR; x++) {
      if (d2(x, z, vc[0], vc[1]) <= plazaR * plazaR && L.get(x, z) === T.GRASS) L.set(x, z, T.PATH);
    }

  // --- Yollar ---
  const pathSeed = seed ^ 0x51ed;
  const passable = (i, x, z) => {
    if (x < BORDER + 1 || z < BORDER + 1 || x >= N - BORDER - 1 || z >= N - BORDER - 1) return false;
    return L.building[i] < 0;
  };
  const cost = (i) => {
    const t = L.tiles[i];
    if (t === T.PATH) return -0.6;
    const x = i % N;
    const z = (i - x) / N;
    return fbm(x * 0.07, z * 0.07, pathSeed, 2) * 2.2;
  };
  const carve = (path, width) => {
    if (!path) return;
    for (const [x, z] of path) {
      for (let dz = 0; dz < width; dz++)
        for (let dx = 0; dx < width; dx++) {
          const tx = x + dx;
          const tz = z + dz;
          const i = L.i(tx, tz);
          if (L.inb(tx, tz) && L.building[i] < 0 && L.tiles[i] === T.GRASS && tx >= BORDER && tz >= BORDER && tx < N - BORDER && tz < N - BORDER) L.tiles[i] = T.PATH;
        }
    }
  };
  W.meta.pathTargets = [];
  const route = (ax, az, bx, bz, width) => {
    const p = findPath(L, ax, az, bx, bz, passable, 60000, cost);
    carve(p, width);
    return p;
  };
  route(spawn[0], spawn[1], vc[0], vc[1], 2);
  const entranceTargets = [];
  for (const b of W.buildings) {
    if (b.lvl !== 0) continue;
    for (const did of b.entrances) {
      const d = W.doors[did];
      if (d.outside) entranceTargets.push(d.outside);
    }
  }
  for (const [ox, oz] of entranceTargets) route(vc[0], vc[1], ox, oz, 2);

  // --- Kuyu (meydanın ortasında) ---
  W.meta.well = { x: vc[0], z: vc[1] };
  W.decor.push({ type: 'well', lvl: 0, x: vc[0] + 0.5, z: vc[1] + 0.5, rot: 0 });
  L.block[L.i(vc[0], vc[1])] = 1;

  // --- Sunak (ormanda bir açıklık) ---
  let shrine = null;
  for (let t = 0; t < 800 && !shrine; t++) {
    const x = rng.int(BORDER + 8, N - BORDER - 9);
    const z = rng.int(BORDER + 8, N - BORDER - 9);
    if (d2(x, z, vc[0], vc[1]) < 38 * 38 || d2(x, z, spawn[0], spawn[1]) < 35 * 35) continue;
    const r = { x: x - 4, z: z - 4, w: 9, h: 9 };
    if (overlaps(r, placed, 3)) continue;
    shrine = [x, z];
    placed.push(r);
  }
  if (!shrine) shrine = [vc[0] + 12, vc[1] + 12];
  W.meta.shrine = { x: shrine[0], z: shrine[1] };
  route(vc[0], vc[1], shrine[0], shrine[1] + 3, 1);

  // --- Mezarlık ---
  let cem = null;
  for (let t = 0; t < 600 && !cem; t++) {
    const x = rng.int(BORDER + 6, N - BORDER - 16);
    const z = rng.int(BORDER + 6, N - BORDER - 12);
    const r = { x, z, w: 11, h: 8 };
    if (overlaps(r, placed, 3) || overlaps(r, keepOut, 3)) continue;
    const dd = d2(x + 5, z + 4, vc[0], vc[1]);
    if (dd < 16 * 16 || dd > 45 * 45) continue;
    cem = r;
    placed.push(r);
  }
  if (cem) {
    W.meta.cemetery = cem;
    for (let gz = cem.z + 1; gz < cem.z + cem.h - 1; gz += 2)
      for (let gx = cem.x + 1; gx < cem.x + cem.w - 1; gx += 2) {
        if (rng.chance(0.78)) W.propQueue.push({ type: 'grave', lvl: 0, x: gx, z: gz, rot: rng.int(0, 1) * 2 });
      }
    route(vc[0], vc[1], cem.x + 5, cem.z + cem.h, 1);
  }

  W.meta.placed = placed;
  W.meta.keepOut = keepOut;
  W.meta.plazaR = plazaR;
  return { spawn, vc, shrine, placed };
}

function roomArea(r) {
  return (r.x1 - r.x0 + 1) * (r.z1 - r.z0 + 1);
}

// Kaçış kapısı (yüzey varyantı) – sınırı yararak bir yol ve demir kapı oluşturur
export function makeSurfaceGate(W, rng) {
  const L = W.levels[0];
  const N = L.w;
  const side = W.meta.escapeSide;
  const vc = [W.meta.village.x, W.meta.village.z];
  let g = rng.int(Math.floor(N * 0.3), Math.floor(N * 0.7));
  const map = (along, depth) => {
    // depth: 0 = harita kenarı, BORDER = iç kenar
    if (side === 'N') return [along, depth];
    if (side === 'S') return [along, N - 1 - depth];
    if (side === 'W') return [depth, along];
    return [N - 1 - depth, along];
  };
  const group = W.doors.length + 1000;
  const gateDoors = [];
  for (let depth = 0; depth <= BORDER + 2; depth++) {
    for (let a = g - 7; a <= g + 7; a++) {
      const [x, z] = map(a, depth);
      const i = L.i(x, z);
      const inRoad = Math.abs(a - g) <= 1;
      if (depth < BORDER) {
        if (inRoad) {
          L.tiles[i] = T.PATH;
          L.area[i] = AREA.ESCAPE;
          L.zone[i] = ZONE.ESCAPE;
        } else if (Math.abs(a - g) === 2) L.tiles[i] = T.FENCE;
      } else if (depth === BORDER) {
        if (inRoad) {
          L.tiles[i] = T.PATH;
          const d = addDoor(W, L, x, z, side === 'N' || side === 'S' ? 'ns' : 'ew', { kind: 'gate', group, lock: { type: 'escape' }, label: 'Kaçış kapısı' });
          L.area[i] = AREA.OUTDOOR;
          gateDoors.push(d.id);
        } else L.tiles[i] = T.FENCE;
      } else if (L.tiles[i] === T.TREE || L.tiles[i] === T.GRASS) {
        L.tiles[i] = Math.abs(a - g) <= 3 ? T.PATH : L.tiles[i] === T.TREE ? T.GRASS : L.tiles[i];
      }
    }
  }
  const inner = map(g, BORDER + 2);
  const [lx, lz] = map(g - 5, BORDER);
  const [rx, rz] = map(g + 5, BORDER);
  const [mx, mz] = map(g + 3, BORDER);
  const inward = side === 'N' ? 'S' : side === 'S' ? 'N' : side === 'W' ? 'E' : 'W';
  const zoneTiles = [];
  for (let depth = 0; depth < BORDER - 1; depth++) for (let a = g - 1; a <= g + 1; a++) zoneTiles.push(map(a, depth));
  W.escape = { lvl: 0, kind: 'gate', doors: gateDoors, group, tiles: zoneTiles, inner };
  W.machines.push({ id: W.machines.length, type: 'gate_mech', lvl: 0, x: mx, z: mz, face: inward, need: 'gate_part', count: 2, progress: 0, label: 'Kaçış kapısı mekanizması' });
  const l1 = W.machines.length;
  W.machines.push({ id: l1, type: 'lever', lvl: 0, x: lx, z: lz, face: inward, pair: l1 + 1, label: 'Kaçış kolu' });
  W.machines.push({ id: l1 + 1, type: 'lever', lvl: 0, x: rx, z: rz, face: inward, pair: l1, label: 'Kaçış kolu' });
  // köye bağla
  const passable = (i, x, z) => x > BORDER && z > BORDER && x < N - BORDER - 1 && z < N - BORDER - 1 && L.building[i] < 0;
  const p = findPath(L, inner[0], inner[1], vc[0], vc[1], passable, 60000, (i) => (L.tiles[i] === T.PATH ? -0.6 : 0.5));
  if (p) for (const [x, z] of p) for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) {
    const i = L.i(x + dx, z + dz);
    if (L.inb(x + dx, z + dz) && L.building[i] < 0 && L.tiles[i] === T.GRASS) L.tiles[i] = T.PATH;
  }
  return W.escape;
}

// Ağaçlar, çalılar ve bağlantı düzeltmesi
export function plantForest(W, rng) {
  const L = W.levels[0];
  const N = L.w;
  const seed = W.seed ^ 0x7ee;
  // yol / bina mesafe alanı (çoklu kaynaklı BFS)
  const dist = new Uint8Array(N * N).fill(255);
  const q = [];
  for (let i = 0; i < N * N; i++) {
    const t = L.tiles[i];
    if (t === T.PATH || L.building[i] >= 0 || L.door[i] >= 0 || t === T.FENCE || L.block[i]) {
      dist[i] = 0;
      q.push(i);
    }
  }
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi];
    const x = c % N;
    const z = (c - x) / N;
    const dc = dist[c];
    if (dc >= 6) continue;
    for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
      if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const ni = nz * N + nx;
      if (dist[ni] > dc + 1) {
        dist[ni] = dc + 1;
        q.push(ni);
      }
    }
  }
  const sp = W.spawn;
  const sh = W.meta.shrine;
  const vc = W.meta.village;
  for (let z = BORDER; z < N - BORDER; z++)
    for (let x = BORDER; x < N - BORDER; x++) {
      const i = L.i(x, z);
      if (L.tiles[i] !== T.GRASS || L.building[i] >= 0 || L.area[i] !== AREA.OUTDOOR) continue;
      if (dist[i] < 3) continue;
      if (d2(x, z, sp.x, sp.z) < 7 * 7) continue;
      if (d2(x, z, sh.x, sh.z) < 4 * 4) continue;
      if (d2(x, z, vc.x, vc.z) < 10 * 10) continue;
      const village = L.zone[i] === ZONE.VILLAGE;
      const n = fbm(x * 0.055, z * 0.055, seed, 3);
      let p = (n - 0.32) * 1.1;
      if (village) p *= 0.35;
      if (p < 0.04) p = 0.04;
      if (p > 0.5) p = 0.5;
      if (rng.next() < p) {
        L.tiles[i] = T.TREE;
        continue;
      }
      // çalılar (yolların yakınında; içine saklanılabilir)
      if (dist[i] >= 3 && dist[i] <= 5 && !village && rng.chance(0.012)) {
        W.bushes.push({ x: x + 0.5, z: z + 0.5 });
      } else if (rng.chance(0.03)) {
        W.decor.push({ type: rng.chance(0.5) ? 'bush' : rng.chance(0.5) ? 'rock' : 'stump', lvl: 0, x: x + 0.5, z: z + 0.5, rot: rng.int(0, 3), s: rng.float(0.7, 1.3) });
      }
    }
}

export function fixSurfaceConnectivity(W) {
  const L = W.levels[0];
  const N = L.w;
  const seen = new Uint8Array(N * N);
  const sx = Math.floor(W.spawn.x);
  const sz = Math.floor(W.spawn.z);
  const q = [L.i(sx, sz)];
  seen[q[0]] = 1;
  const passable = (i) => L.tiles[i] !== T.TREE && L.tiles[i] !== T.WALL && L.tiles[i] !== T.FENCE && L.tiles[i] !== T.ROCK && L.building[i] < 0 && L.area[i] === AREA.OUTDOOR && L.door[i] < 0;
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi];
    const x = c % N;
    const z = (c - x) / N;
    for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
      if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const ni = nz * N + nx;
      if (seen[ni] || !passable(ni)) continue;
      seen[ni] = 1;
      q.push(ni);
    }
  }
  let filled = 0;
  for (let i = 0; i < N * N; i++) {
    if (!seen[i] && passable(i) && L.block[i] === 0) {
      L.tiles[i] = T.TREE;
      filled++;
    }
  }
  W.bushes = W.bushes.filter((b) => seen[L.i(Math.floor(b.x), Math.floor(b.z))]);
  return filled;
}

// Yıkık ev: dış ve iç duvarların bir kısmı çökmüştür (geçilebilir boşluklar), çatı yoktur, zemin çamur ve tahta
// karışıktır. Çöken duvarlar binayı daha açık ve tehlikeli yapar: içerisi dışarıdan görülür.
function ruinBuilding(W, L, b, rng) {
  b.ruined = true;
  const x1 = b.x + b.w - 1;
  const z1 = b.z + b.h - 1;
  for (let z = b.z; z <= z1; z++)
    for (let x = b.x; x <= x1; x++) {
      const i = L.i(x, z);
      if (L.tiles[i] !== T.WALL || L.door[i] >= 0) continue;
      const edge = x === b.x || z === b.z || x === x1 || z === z1;
      const corner = (x === b.x || x === x1) && (z === b.z || z === z1);
      if (corner) continue;
      // kapıların hemen yanındaki duvarlar sağlam kalsın (kapı çerçevesi)
      let nearDoor = false;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (L.inb(x + dx, z + dz) && L.door[L.i(x + dx, z + dz)] >= 0) nearDoor = true;
      if (nearDoor) continue;
      if (rng.chance(edge ? 0.2 : 0.28)) L.tiles[i] = T.DIRT;
    }
  for (let z = b.z + 1; z < z1; z++)
    for (let x = b.x + 1; x < x1; x++) {
      const i = L.i(x, z);
      if (L.tiles[i] === T.DIRT && rng.chance(0.45)) L.tiles[i] = T.WOOD;
    }
}
