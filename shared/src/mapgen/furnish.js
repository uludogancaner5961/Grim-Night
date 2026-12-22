// Odaları mobilyalarla doldurur; saklanma noktaları, lambalar ve geçitleri (portal) yerleştirir.
import { T, AREA } from '../../constants/tiles.js';
import { PROPS, ROOM_CATALOG } from '../../constants/props.js';
import { reserve, isReserved, wallTileInRoom } from './underground.js';

function roomTiles(L, room) {
  const out = [];
  for (let z = room.z0; z <= room.z1; z++)
    for (let x = room.x0; x <= room.x1; x++) {
      const i = L.i(x, z);
      if (L.room[i] === room.id && L.tiles[i] !== T.WALL) out.push([x, z]);
    }
  return out;
}

function doorInnerTiles(W, L, room) {
  const out = [];
  for (const did of room.doors) {
    const d = W.doors[did];
    if (d.lvl !== L.idx) continue;
    const nb = d.dir === 'ns' ? [[d.x, d.z - 1], [d.x, d.z + 1]] : [[d.x - 1, d.z], [d.x + 1, d.z]];
    for (const [x, z] of nb) if (L.inb(x, z) && L.room[L.i(x, z)] === room.id) out.push([x, z]);
  }
  return out;
}

function nearDoor(L, x, z) {
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!L.inb(x + dx, z + dz)) continue;
      if (L.door[L.i(x + dx, z + dz)] >= 0) return true;
    }
  return false;
}

// Odanın serbest tile'ları birbirine bağlı mı (ve bütün kapılar erişilebilir mi)
function roomConnected(W, L, room) {
  const tiles = roomTiles(L, room).filter(([x, z]) => !L.block[L.i(x, z)]);
  if (!tiles.length) return false;
  const key = (x, z) => z * L.w + x;
  const free = new Set(tiles.map(([x, z]) => key(x, z)));
  const doors = doorInnerTiles(W, L, room);
  const start = doors.length ? doors[0] : tiles[0];
  if (!free.has(key(start[0], start[1]))) return false;
  const seen = new Set([key(start[0], start[1])]);
  const q = [start];
  while (q.length) {
    const [x, z] = q.pop();
    for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
      const k = key(nx, nz);
      if (free.has(k) && !seen.has(k)) {
        seen.add(k);
        q.push([nx, nz]);
      }
    }
  }
  if (seen.size !== free.size) return false;
  for (const [x, z] of doors) if (!seen.has(key(x, z))) return false;
  return true;
}

function tryPlaceProp(W, L, room, type, rng, opts = {}) {
  const def = PROPS[type];
  const cands = [];
  const tiles = roomTiles(L, room);
  if (def.wall) {
    for (const side of ['N', 'S', 'W', 'E']) {
      const horiz = side === 'N' || side === 'S';
      const fw = horiz ? def.w : def.d;
      const fd = horiz ? def.d : def.w;
      const rot = { N: 0, S: 2, W: 1, E: 3 }[side];
      for (const [x, z] of tiles) {
        // x,z = sol-üst köşe
        let ok = true;
        // duvar kontrolü
        for (let a = 0; a < def.w && ok; a++) {
          let wx, wz;
          if (side === 'N') { wx = x + a; wz = z - 1; }
          else if (side === 'S') { wx = x + a; wz = z + fd; }
          else if (side === 'W') { wx = x - 1; wz = z + a; }
          else { wx = x + fw; wz = z + a; }
          if (L.get(wx, wz) !== T.WALL || L.door[L.i(wx, wz)] >= 0) ok = false;
          else if (def.tall && L.win[L.i(wx, wz)]) ok = false;
        }
        if (ok) cands.push({ x, z, fw, fd, rot });
      }
    }
  } else {
    for (const rot of [0, 1]) {
      const fw = rot === 0 ? def.w : def.d;
      const fd = rot === 0 ? def.d : def.w;
      for (const [x, z] of tiles) {
        if (x - 1 < room.x0 || z - 1 < room.z0 || x + fw > room.x1 || z + fd > room.z1) continue;
        cands.push({ x, z, fw, fd, rot: rot + (rng.chance(0.5) ? 2 : 0) });
      }
    }
  }
  rng.shuffle(cands);
  for (const c of cands.slice(0, 40)) {
    let ok = true;
    const cells = [];
    for (let dz = 0; dz < c.fd && ok; dz++)
      for (let dx = 0; dx < c.fw && ok; dx++) {
        const x = c.x + dx;
        const z = c.z + dz;
        if (!L.inb(x, z)) { ok = false; break; }
        const i = L.i(x, z);
        if (L.room[i] !== room.id || L.tiles[i] === T.WALL || L.block[i] || L.door[i] >= 0 || isReserved(W, L.idx, x, z) || nearDoor(L, x, z)) ok = false;
        cells.push(i);
      }
    if (!ok) continue;
    const blockVal = def.block === 0 ? 0 : def.block;
    for (const i of cells) L.block[i] = blockVal;
    if (blockVal && !roomConnected(W, L, room)) {
      for (const i of cells) L.block[i] = 0;
      continue;
    }
    if (!blockVal) for (const [x, z] of cells.map((i) => [i % L.w, (i - (i % L.w)) / L.w])) reserve(W, L.idx, x, z);
    const prop = {
      id: W.props.length,
      type,
      lvl: L.idx,
      x: c.x,
      z: c.z,
      fw: c.fw,
      fd: c.fd,
      rot: c.rot,
      room: room.id,
      cx: c.x + c.fw / 2,
      cz: c.z + c.fd / 2,
      surf: def.surf || 0,
    };
    W.props.push(prop);
    if (def.hide) addHideForProp(W, L, prop, def.hide);
    return prop;
  }
  return null;
}

const FRONT = [[0, 1], [1, 0], [0, -1], [-1, 0]];

function addHideForProp(W, L, prop, type) {
  // giriş noktası: önündeki serbest bir tile
  const [fx, fz] = FRONT[prop.rot % 4];
  const cands = [];
  for (let dz = -1; dz <= prop.fd; dz++)
    for (let dx = -1; dx <= prop.fw; dx++) {
      const x = prop.x + dx;
      const z = prop.z + dz;
      const inside = dx >= 0 && dz >= 0 && dx < prop.fw && dz < prop.fd;
      if (inside && type !== 'corner') continue;
      if (!L.inb(x, z)) continue;
      const i = L.i(x, z);
      if (L.tiles[i] === T.WALL || (L.block[i] && !inside) || L.door[i] >= 0) continue;
      const dirScore = (x + 0.5 - prop.cx) * fx + (z + 0.5 - prop.cz) * fz;
      cands.push({ x, z, s: dirScore });
    }
  if (!cands.length) return;
  cands.sort((a, b) => b.s - a.s);
  W.hides.push({ id: W.hides.length, type, lvl: L.idx, x: prop.cx, z: prop.cz, prop: prop.id, rot: prop.rot, entry: { x: cands[0].x + 0.5, z: cands[0].z + 0.5 }, room: prop.room });
}

export function furnishRooms(W, rng) {
  for (const room of W.rooms) {
    const L = W.levels[room.lvl];
    const cat = ROOM_CATALOG[room.type] || ROOM_CATALOG.room;
    const area = (room.x1 - room.x0 + 1) * (room.z1 - room.z0 + 1);
    const scale = area < 12 ? 0.5 : area < 25 ? 0.8 : area < 50 ? 1 : 1.4;
    for (const [type, prob, count] of cat) {
      const n = Math.max(1, Math.round(count * scale));
      for (let k = 0; k < n; k++) if (rng.chance(prob)) tryPlaceProp(W, L, room, type, rng);
    }
    // karanlık köşeler
    if (area >= 12 && room.type !== 'corridor' && rng.chance(room.lvl === 1 ? 0.35 : 0.22)) {
      tryPlaceProp(W, L, room, 'corner_drape', rng);
    }
  }
}

export function placePropQueue(W) {
  for (const q of W.propQueue) {
    const L = W.levels[q.lvl];
    const def = PROPS[q.type];
    const fw = q.rot % 2 === 0 ? def.w : def.d;
    const fd = q.rot % 2 === 0 ? def.d : def.w;
    let ok = true;
    for (let dz = 0; dz < fd; dz++) for (let dx = 0; dx < fw; dx++) {
      const i = L.i(q.x + dx, q.z + dz);
      if (!L.inb(q.x + dx, q.z + dz) || L.block[i] || L.door[i] >= 0 || L.tiles[i] === T.WALL) ok = false;
    }
    if (!ok) continue;
    for (let dz = 0; dz < fd; dz++) for (let dx = 0; dx < fw; dx++) {
      const i = L.i(q.x + dx, q.z + dz);
      L.block[i] = def.block;
      if (L.tiles[i] === T.TREE) L.tiles[i] = T.GRASS;
    }
    W.props.push({ id: W.props.length, type: q.type, lvl: q.lvl, x: q.x, z: q.z, fw, fd, rot: q.rot, room: -1, cx: q.x + fw / 2, cz: q.z + fd / 2, surf: def.surf || 0 });
  }
  W.propQueue = [];
}

// Lambalar
const HOUSE_KINDS = new Set(['house', 'cabin', 'family', 'apartment', 'garage', 'ruin']);

export function placeLamps(W, rng) {
  let id = 0;
  const add = (o) => W.lamps.push({ id: id++, flicker: rng.chance(0.18), broken: false, ...o });
  for (const room of W.rooms) {
    const L = W.levels[room.lvl];
    const b = W.buildings[room.building];
    const w = room.x1 - room.x0 + 1;
    const h = room.z1 - room.z0 + 1;
    let type = 'ceiling';
    let powered = true;
    let lit = false;
    if (b.kind === 'mansion') type = ['foyer', 'dining', 'living'].includes(room.type) ? 'chandelier' : 'ceiling';
    else if (b.kind === 'hospital' || b.kind === 'lab') type = 'tube';
    else if (b.kind === 'warehouse') type = 'industrial';
    else if (b.kind === 'basement' || b.kind === 'cellar') type = 'bulb';
    else if (b.kind === 'house_basement') {
      type = 'bulb';
      powered = false;
      lit = rng.chance(0.5);
    }
    else if (HOUSE_KINDS.has(b.kind)) {
      // Evlerin kendi (jeneratör/akü) ışıkları vardır: elektrik gelmeden de bir kısmı yanar; bazıları bozuk ve titrek
      powered = false;
      if (room.type === 'corridor' || room.type === 'hall') {
        const n = Math.max(1, Math.floor(Math.max(w, h) / 5));
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n;
          add({ lvl: room.lvl, x: w >= h ? room.x0 + w * t : room.x0 + w / 2, z: w >= h ? room.z0 + h / 2 : room.z0 + h * t, y: 2.95, type: 'sconce', powered, lit: rng.chance(0.55), flicker: rng.chance(0.35), room: room.id, broken: rng.chance(0.12) });
        }
        continue;
      }
      const desk = W.props.find((pp) => pp.room === room.id && pp.surf > 0.55 && pp.surf < 1.1);
      if (desk && rng.chance(0.55)) add({ lvl: room.lvl, x: desk.cx, z: desk.cz, y: desk.surf + 0.01, type: 'desk', powered, lit: rng.chance(0.6), flicker: rng.chance(0.2), room: room.id, onProp: desk.id });
      if (b.kind === 'cabin' || b.kind === 'ruin') {
        type = 'lantern';
        lit = rng.chance(b.kind === 'ruin' ? 0.15 : 0.45);
      } else {
        type = 'ceiling';
        lit = rng.chance(b.kind === 'ruin' ? 0.1 : 0.45);
        add({ lvl: room.lvl, x: room.x0 + w / 2, z: room.z0 + h / 2, y: 3.0, type, powered, lit, flicker: rng.chance(0.3), room: room.id, broken: !lit && rng.chance(0.3) });
        continue;
      }
    } else if (b.kind === 'secret') {
      type = 'candles';
      powered = false;
      lit = true;
    }
    if (room.type === 'secret') {
      type = 'candles';
      powered = false;
      lit = true;
    }
    const cx = room.x0 + w / 2;
    const cz = room.z0 + h / 2;
    const long = Math.max(w, h);
    if (room.type === 'corridor' && (b.kind === 'hospital' || b.kind === 'mansion' || b.kind === 'lab')) {
      // acil durum ışıkları: elektrik yokken de loş kırmızı yanar
      const ne = Math.max(1, Math.floor(long / 9));
      for (let k = 0; k < ne; k++) {
        const t = (k + 0.25) / ne;
        add({ lvl: room.lvl, x: w >= h ? room.x0 + w * t : cx, z: w >= h ? cz : room.z0 + h * t, y: 2.9, type: 'emergency', powered: false, lit: rng.chance(0.8), flicker: rng.chance(0.25), room: room.id });
      }
    }
    if (room.type === 'corridor' && long > 10) {
      const n = Math.floor(long / 7);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        add({ lvl: room.lvl, x: w >= h ? room.x0 + w * t : cx, z: w >= h ? cz : room.z0 + h * t, y: 3.0, type, powered, lit, room: room.id, broken: powered && rng.chance(0.15) });
      }
    } else if (type === 'lantern' || type === 'candles') {
      // masanın üstüne ya da bir köşeye
      const p = W.props.find((pp) => pp.room === room.id && pp.surf > 0.4 && pp.surf < 1.2);
      if (p) add({ lvl: room.lvl, x: p.cx, z: p.cz, y: p.surf + 0.02, type, powered, lit, room: room.id, onProp: p.id });
      else add({ lvl: room.lvl, x: cx, z: cz, y: 0.02, type, powered, lit, room: room.id });
    } else {
      add({ lvl: room.lvl, x: cx, z: cz, y: type === 'chandelier' ? 2.6 : 3.0, type, powered, lit, room: room.id, broken: rng.chance(0.13) });
    }
    void L;
  }
  // Tünel lambaları
  const L1 = W.levels[1];
  const N1 = L1.w;
  const taken = [];
  for (let z = 2; z < N1 - 2; z += 1)
    for (let x = 2; x < N1 - 2; x += 1) {
      const i = L1.i(x, z);
      if (L1.tiles[i] !== T.DIRT) continue;
      if (taken.some(([tx, tz]) => Math.abs(tx - x) + Math.abs(tz - z) < 11)) continue;
      if (!rng.chance(0.25)) continue;
      taken.push([x, z]);
      add({ lvl: 1, x: x + 0.5, z: z + 0.5, y: 2.6, type: 'bulb', powered: true, lit: false, room: -1, broken: rng.chance(0.25) });
    }
  // Sokak lambaları (köy)
  const L0 = W.levels[0];
  const vc = W.meta.village;
  const streets = [];
  for (let z = vc.z - 28; z <= vc.z + 28; z++)
    for (let x = vc.x - 28; x <= vc.x + 28; x++) {
      if (!L0.inb(x, z)) continue;
      const i = L0.i(x, z);
      if (L0.tiles[i] !== T.GRASS || L0.block[i] || L0.building[i] >= 0) continue;
      const adjPath = [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]].some(([nx, nz]) => L0.get(nx, nz) === T.PATH);
      if (!adjPath) continue;
      if (streets.some(([sx, sz]) => Math.abs(sx - x) + Math.abs(sz - z) < 13)) continue;
      if (!rng.chance(0.35)) continue;
      streets.push([x, z]);
      L0.block[i] = 1;
      add({ lvl: 0, x: x + 0.5, z: z + 0.5, y: 4.2, type: 'street', powered: true, lit: false, room: -1, broken: rng.chance(0.2) });
    }
  // doğma noktasındaki fener (başlangıçta tek sıcak ışık)
  add({ lvl: 0, x: W.spawn.x + 2.2, z: W.spawn.z + 0.4, y: 0.05, type: 'lantern', powered: false, lit: true, room: -1, flicker: true });
}

// Geçitler (merdiven, kapak, kuyu) – iki seviyeyi bağlar
export function placePortals(W, rng) {
  const L0 = W.levels[0];
  const L1 = W.levels[1];
  const end = (L, room) => {
    const t = wallTileInRoom(W, L, room, rng);
    if (!t) throw new Error('portal: no tile in ' + room.type);
    reserve(W, L.idx, t[0], t[1]);
    L.block[L.i(t[0], t[1])] = 1;
    return { lvl: L.idx, x: t[0], z: t[1] };
  };
  const ba = W.buildings.find((b) => b.lvl === 1 && b.kind === 'basement' && b.area === AREA.BASEMENT);
  const bb = W.buildings.find((b) => b.lvl === 1 && b.kind === 'basement' && b.area === AREA.HOSPITAL_LOWER);
  const cel = W.buildings.find((b) => b.lvl === 1 && b.kind === 'cellar');
  const whA = W.buildings[W.meta.warehouseA];
  const portals = [];
  portals.push({ kind: 'stairs', a: end(L0, W.rooms[W.meta.mansionStairsRoom]), b: end(L1, W.rooms[ba.rooms[0]]), lock: null, label: 'Bodrum merdiveni' });
  portals.push({ kind: 'stairs', a: end(L0, W.rooms[W.meta.hospitalStairsRoom]), b: end(L1, W.rooms[bb.rooms[0]]), lock: null, label: 'Servis merdiveni' });
  // ev bodrumları (isteğe bağlı keşif)
  for (const hb of W.meta.houseBasements || []) {
    try {
      portals.push({ kind: 'stairs', a: end(L0, W.rooms[hb.houseRoom]), b: end(L1, W.rooms[hb.basementRoom]), lock: null, label: 'Bodrum merdiveni' });
    } catch (e) {
      /* uygun duvar yoksa bu evin bodrumu bağlanmaz */
      if (globalThis.__GRIM_DEBUG_GEN) console.log('bodrum bağlanamadı', e.message);
    }
  }
  const whRoom = W.rooms[whA.rooms.find((r) => W.rooms[r].type === 'warehouse') ?? whA.rooms[0]];
  portals.push({ kind: 'hatch', a: end(L0, whRoom), b: end(L1, W.rooms[cel.rooms[0]]), lock: { type: 'tool', item: 'pliers', look: 'chain' }, label: 'Zincirli zemin kapağı' });
  const wb = W.meta.wellBottom;
  L1.block[L1.i(wb.x, wb.z)] = 1;
  reserve(W, 1, wb.x, wb.z);
  portals.push({ kind: 'well', a: { lvl: 0, x: W.meta.well.x, z: W.meta.well.z }, b: { lvl: 1, x: wb.x, z: wb.z }, lock: { type: 'tool', item: 'rope', look: 'rope' }, label: 'Eski kuyu' });
  portals.forEach((p, i) => {
    p.id = i;
    W.portals.push(p);
  });
  // portalın ait olduğu alanlar
  for (const p of W.portals) {
    p.areaA = W.levels[p.a.lvl].area[W.levels[p.a.lvl].i(p.a.x, p.a.z)];
    p.areaB = W.levels[p.b.lvl].area[W.levels[p.b.lvl].i(p.b.x, p.b.z)];
  }
}

// Ormandaki çalılar saklanma noktası olur
export function addBushHides(W) {
  for (const b of W.bushes) {
    W.hides.push({ id: W.hides.length, type: 'bush', lvl: 0, x: b.x, z: b.z, prop: -1, rot: 0, entry: { x: b.x, z: b.z }, room: -1 });
  }
}

// Duvara monte bir makine için yer bul
export function machineSpot(W, L, room, rng) {
  const spots = [];
  for (let z = room.z0; z <= room.z1; z++)
    for (let x = room.x0; x <= room.x1; x++) {
      const i = L.i(x, z);
      if (L.room[i] !== room.id || L.block[i] || L.door[i] >= 0 || isReserved(W, L.idx, x, z)) continue;
      for (const [nx, nz, face] of [[x + 1, z, 'W'], [x - 1, z, 'E'], [x, z + 1, 'N'], [x, z - 1, 'S']]) {
        const ni = L.i(nx, nz);
        if (L.tiles[ni] !== T.WALL || L.door[ni] >= 0 || L.win[ni]) continue;
        if (W.machines.some((m) => m.lvl === L.idx && m.x === nx && m.z === nz)) continue;
        spots.push({ x: nx, z: nz, face, fx: x, fz: z });
      }
    }
  if (!spots.length) return null;
  const s = rng.pick(spots);
  reserve(W, L.idx, s.fx, s.fz);
  return s;
}
