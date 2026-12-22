// Bina üretimi: dış duvarlar, BSP oda bölme, koridor düzeni, iç kapılar, pencereler.
import { T } from '../../constants/tiles.js';

export function addDoor(W, L, x, z, dir, opts = {}) {
  const id = W.doors.length;
  const door = {
    id,
    lvl: L.idx,
    x,
    z,
    dir, // 'ns' => kuzey-güney yönünde geçilir (duvar x ekseni boyunca), 'ew' => doğu-batı
    open: false,
    lock: opts.lock || null,
    kind: opts.kind || 'wood',
    exterior: !!opts.exterior,
    hidden: !!opts.hidden,
    group: opts.group ?? -1,
    building: opts.building ?? -1,
    label: opts.label || '',
    areaA: opts.areaA || 0,
    areaB: opts.areaB || 0,
  };
  W.doors.push(door);
  L.door[L.i(x, z)] = id;
  // kapı karesinin zemin tipini komşu zeminden al
  const nb = dir === 'ns' ? [[x, z - 1], [x, z + 1]] : [[x - 1, z], [x + 1, z]];
  let floor = T.WOOD;
  for (const [nx, nz] of nb) {
    const t = L.get(nx, nz);
    if (t !== T.WALL && t !== T.ROCK && t !== T.TREE && t !== T.FENCE) {
      floor = t;
      break;
    }
  }
  L.set(x, z, floor);
  L.win[L.i(x, z)] = 0;
  return door;
}

function rectFill(L, x0, z0, x1, z1, fn) {
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) fn(L.i(x, z), x, z);
}

// Bina iskeleti: dış duvar + zemin
export function createBuilding(W, L, rect, kind, opts) {
  const id = W.buildings.length;
  const b = {
    id,
    kind,
    lvl: L.idx,
    x: rect.x,
    z: rect.z,
    w: rect.w,
    h: rect.h,
    floor: opts.floor,
    zone: opts.zone,
    area: opts.area,
    rooms: [],
    entrances: [],
    roof: opts.roof !== false && L.idx === 0,
  };
  W.buildings.push(b);
  const x1 = rect.x + rect.w - 1;
  const z1 = rect.z + rect.h - 1;
  rectFill(L, rect.x, rect.z, x1, z1, (i, x, z) => {
    const border = x === rect.x || z === rect.z || x === x1 || z === z1;
    L.tiles[i] = border ? T.WALL : opts.floor;
    L.zone[i] = opts.zone;
    L.area[i] = opts.area;
    L.building[i] = id;
    L.indoor[i] = 1;
    L.block[i] = 0;
  });
  return b;
}

function makeRoom(W, L, b, x0, z0, x1, z1, type) {
  const id = W.rooms.length;
  const r = { id, lvl: L.idx, x0, z0, x1, z1, type, building: b.id, zone: b.zone, area: b.area, doors: [], lamp: true };
  W.rooms.push(r);
  b.rooms.push(id);
  rectFill(L, x0, z0, x1, z1, (i) => {
    if (L.tiles[i] !== T.WALL) L.room[i] = id;
  });
  return r;
}

function noDoorNb(L, x, z) {
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if ((dx || dz) && L.inb(x + dx, z + dz) && L.door[L.i(x + dx, z + dz)] >= 0) return false;
  return true;
}

// BSP bölme. Kapılar alt bölmeler oluşturulduktan sonra eklenir (kesişimleri önlemek için).
function bsp(W, L, b, x0, z0, x1, z1, rng, opt, depth, leaves) {
  const w = x1 - x0 + 1;
  const h = z1 - z0 + 1;
  const canX = w >= opt.min * 2 + 1;
  const canZ = h >= opt.min * 2 + 1;
  const want = (w > opt.max || h > opt.max || depth < opt.depthMin) && (canX || canZ) && depth < opt.depthMax;
  if (!want) {
    leaves.push({ x0, z0, x1, z1 });
    return;
  }
  let splitX;
  if (canX && canZ) splitX = w > h ? rng.chance(0.8) : w < h ? rng.chance(0.2) : rng.chance(0.5);
  else splitX = canX;
  if (splitX) {
    const p = rng.int(x0 + opt.min, x1 - opt.min);
    for (let z = z0; z <= z1; z++) L.set(p, z, T.WALL);
    bsp(W, L, b, x0, z0, p - 1, z1, rng, opt, depth + 1, leaves);
    bsp(W, L, b, p + 1, z0, x1, z1, rng, opt, depth + 1, leaves);
    const cands = [];
    for (let z = z0; z <= z1; z++) {
      if (L.get(p - 1, z) !== T.WALL && L.get(p + 1, z) !== T.WALL && L.get(p, z - 1) === T.WALL && L.get(p, z + 1) === T.WALL && noDoorNb(L, p, z)) cands.push(z);
    }
    if (!cands.length) for (let z = z0; z <= z1; z++) if (L.get(p - 1, z) !== T.WALL && L.get(p + 1, z) !== T.WALL && noDoorNb(L, p, z)) cands.push(z);
    if (cands.length) addDoor(W, L, p, rng.pick(cands), 'ew', { building: b.id, kind: b.kind === 'hospital' || b.kind === 'lab' ? 'metal' : 'wood' });
  } else {
    const p = rng.int(z0 + opt.min, z1 - opt.min);
    for (let x = x0; x <= x1; x++) L.set(x, p, T.WALL);
    bsp(W, L, b, x0, z0, x1, p - 1, rng, opt, depth + 1, leaves);
    bsp(W, L, b, x0, p + 1, x1, z1, rng, opt, depth + 1, leaves);
    const cands = [];
    for (let x = x0; x <= x1; x++) {
      if (L.get(x, p - 1) !== T.WALL && L.get(x, p + 1) !== T.WALL && L.get(x - 1, p) === T.WALL && L.get(x + 1, p) === T.WALL && noDoorNb(L, x, p)) cands.push(x);
    }
    if (!cands.length) for (let x = x0; x <= x1; x++) if (L.get(x, p - 1) !== T.WALL && L.get(x, p + 1) !== T.WALL && noDoorNb(L, x, p)) cands.push(x);
    if (cands.length) addDoor(W, L, rng.pick(cands), p, 'ns', { building: b.id, kind: b.kind === 'hospital' || b.kind === 'lab' ? 'metal' : 'wood' });
  }
}

export function layoutBSP(W, L, b, rng, opt, types) {
  const leaves = [];
  bsp(W, L, b, b.x + 1, b.z + 1, b.x + b.w - 2, b.z + b.h - 2, rng, opt, 0, leaves);
  // en büyük oda giriş/hol olsun
  leaves.sort((a, c) => (c.x1 - c.x0 + 1) * (c.z1 - c.z0 + 1) - (a.x1 - a.x0 + 1) * (a.z1 - a.z0 + 1));
  const pool = types.slice();
  leaves.forEach((lf, i) => {
    const type = i === 0 ? types[0] : pool[1 + ((i - 1) % (pool.length - 1))] || 'room';
    makeRoom(W, L, b, lf.x0, lf.z0, lf.x1, lf.z1, type);
  });
  linkRoomDoors(W, L, b);
}

// Koridor düzeni (hastane, laboratuvar). Koridor uzun eksen boyunca ortadadır.
export function layoutCorridor(W, L, b, rng, opt, types) {
  const ix0 = b.x + 1;
  const iz0 = b.z + 1;
  const ix1 = b.x + b.w - 2;
  const iz1 = b.z + b.h - 2;
  const alongX = b.w >= b.h;
  const map = alongX ? (u, v) => [u, v] : (u, v) => [v, u];
  const u0 = alongX ? ix0 : iz0;
  const u1 = alongX ? ix1 : iz1;
  const v0 = alongX ? iz0 : ix0;
  const v1 = alongX ? iz1 : ix1;
  const span = v1 - v0 + 1;
  const cw = opt.corridor || 3;
  const cv0 = v0 + Math.floor((span - cw) / 2);
  const cv1 = cv0 + cw - 1;
  const set = (u, v, t) => {
    const [x, z] = map(u, v);
    L.set(x, z, t);
  };
  const get = (u, v) => {
    const [x, z] = map(u, v);
    return L.get(x, z);
  };
  for (let u = u0; u <= u1; u++) {
    set(u, cv0 - 1, T.WALL);
    set(u, cv1 + 1, T.WALL);
  }
  const corrRect = alongX ? [u0, cv0, u1, cv1] : [cv0, u0, cv1, u1];
  const corridor = makeRoom(W, L, b, corrRect[0], corrRect[1], corrRect[2], corrRect[3], 'corridor');
  const sides = [
    [v0, cv0 - 2, cv0 - 1],
    [cv1 + 2, v1, cv1 + 1],
  ];
  const rooms = [];
  for (const [sv0, sv1, wallV] of sides) {
    if (sv1 - sv0 + 1 < 3) continue;
    let u = u0;
    while (u <= u1) {
      let rw = rng.int(opt.roomMin, opt.roomMax);
      if (u1 - (u + rw) < opt.roomMin + 1) rw = u1 - u + 1;
      const ru1 = Math.min(u1, u + rw - 1);
      if (ru1 < u1) for (let v = sv0; v <= sv1; v++) set(ru1 + 1, v, T.WALL);
      const rr = alongX ? [u, sv0, ru1, sv1] : [sv0, u, sv1, ru1];
      rooms.push({ rect: rr, wallV, du0: u, du1: ru1 });
      u = ru1 + 2;
    }
  }
  const pool = rng.shuffle(types.slice());
  rooms.forEach((r, i) => {
    const room = makeRoom(W, L, b, r.rect[0], r.rect[1], r.rect[2], r.rect[3], pool[i % pool.length]);
    const du = rng.int(r.du0 + (r.du1 > r.du0 + 1 ? 1 : 0), Math.max(r.du0, r.du1 - 1));
    const [dx, dz] = map(du, r.wallV);
    addDoor(W, L, dx, dz, alongX ? 'ns' : 'ew', { building: b.id, kind: b.kind === 'lab' ? 'metal' : b.kind === 'hospital' ? 'metal' : 'wood' });
    room.corridorDoor = W.doors.length - 1;
  });
  linkRoomDoors(W, L, b);
  b.corridor = corridor.id;
  b.alongX = alongX;
  void get;
}

// Kapıları odalara bağla
export function linkRoomDoors(W, L, b) {
  for (const d of W.doors) {
    if (d.building !== b.id || d.lvl !== L.idx) continue;
    const nb = d.dir === 'ns' ? [[d.x, d.z - 1], [d.x, d.z + 1]] : [[d.x - 1, d.z], [d.x + 1, d.z]];
    d.rooms = [];
    for (const [nx, nz] of nb) {
      const r = L.room[L.i(nx, nz)];
      if (r >= 0 && L.inb(nx, nz)) {
        d.rooms.push(r);
        if (!W.rooms[r].doors.includes(d.id)) W.rooms[r].doors.push(d.id);
      }
    }
  }
}

// Dış kapı: binanın belirtilen kenarında, iç tarafı zemin olan bir nokta seçer.
export function addExteriorDoor(W, L, b, side, rng, opts = {}) {
  const x1 = b.x + b.w - 1;
  const z1 = b.z + b.h - 1;
  const cands = [];
  if (side === 'N' || side === 'S') {
    const z = side === 'N' ? b.z : z1;
    const inZ = side === 'N' ? z + 1 : z - 1;
    for (let x = b.x + 2; x <= x1 - 2; x++) {
      const ii = L.i(x, inZ);
      if (L.get(x, inZ) !== T.WALL && L.door[ii] < 0 && L.room[ii] >= 0 && (opts.room === undefined || L.room[ii] === opts.room) && L.door[L.i(x, z)] < 0 && L.door[L.i(x - 1, z)] < 0 && L.door[L.i(x + 1, z)] < 0) cands.push([x, z]);
    }
  } else {
    const x = side === 'W' ? b.x : x1;
    const inX = side === 'W' ? x + 1 : x - 1;
    for (let z = b.z + 2; z <= z1 - 2; z++) {
      const ii = L.i(inX, z);
      if (L.get(inX, z) !== T.WALL && L.door[ii] < 0 && L.room[ii] >= 0 && (opts.room === undefined || L.room[ii] === opts.room) && L.door[L.i(x, z)] < 0 && L.door[L.i(x, z - 1)] < 0 && L.door[L.i(x, z + 1)] < 0) cands.push([x, z]);
    }
  }
  if (!cands.length) return null;
  // ortaya yakın olanları tercih et
  const ns = side === 'N' || side === 'S';
  const midC = ns ? b.x + b.w / 2 : b.z + b.h / 2;
  cands.sort((a, c) => Math.abs((ns ? a[0] : a[1]) - midC) - Math.abs((ns ? c[0] : c[1]) - midC));
  const pickFrom = cands.slice(0, Math.max(1, Math.ceil(cands.length * (opts.central ? 0.35 : 1))));
  const [x, z] = rng.pick(pickFrom);
  const d = addDoor(W, L, x, z, side === 'N' || side === 'S' ? 'ns' : 'ew', { ...opts, exterior: true, building: b.id });
  const outside = side === 'N' ? [x, z - 1] : side === 'S' ? [x, z + 1] : side === 'W' ? [x - 1, z] : [x + 1, z];
  const inside = side === 'N' ? [x, z + 1] : side === 'S' ? [x, z - 1] : side === 'W' ? [x + 1, z] : [x - 1, z];
  d.outside = outside;
  d.inside = inside;
  d.side = side;
  b.entrances.push(d.id);
  const r = L.room[L.i(inside[0], inside[1])];
  if (r >= 0) {
    W.rooms[r].doors.push(d.id);
    d.rooms = [r];
  }
  return d;
}

// Pencereler (yüzeydeki binaların dış duvarlarında)
export function addWindows(L, b, rng, chance) {
  const x1 = b.x + b.w - 1;
  const z1 = b.z + b.h - 1;
  const tryWin = (x, z, inX, inZ) => {
    const i = L.i(x, z);
    if (L.door[i] >= 0) return;
    if (L.get(inX, inZ) === T.WALL) return;
    if (L.door[L.i(x + (inZ !== z ? 1 : 0), z + (inX !== x ? 1 : 0))] >= 0) return;
    if (L.door[L.i(x - (inZ !== z ? 1 : 0), z - (inX !== x ? 1 : 0))] >= 0) return;
    if (rng.chance(chance)) L.win[i] = 1;
  };
  for (let x = b.x + 2; x <= x1 - 2; x += 1) {
    tryWin(x, b.z, x, b.z + 1);
    tryWin(x, z1, x, z1 - 1);
  }
  for (let z = b.z + 2; z <= z1 - 2; z += 1) {
    tryWin(b.x, z, b.x + 1, z);
    tryWin(x1, z, x1 - 1, z);
  }
  // bitişik pencereleri seyrelt
  for (let z = b.z; z <= z1; z++) for (let x = b.x; x <= x1; x++) {
    const i = L.i(x, z);
    if (L.win[i] && (L.win[L.i(x + 1, z)] || L.win[L.i(x, z + 1)])) L.win[i] = 0;
  }
}

// Oda grafiği: bir oda kaldırılınca kalan odalar bağlı mı?
export function roomGraph(W, b) {
  const adj = new Map();
  for (const rid of b.rooms) adj.set(rid, new Set());
  for (const d of W.doors) {
    if (d.building !== b.id || !d.rooms || d.rooms.length < 2) continue;
    const [a, c] = d.rooms;
    if (adj.has(a) && adj.has(c)) {
      adj.get(a).add(c);
      adj.get(c).add(a);
    }
  }
  return adj;
}

export function isLeafSafe(W, b, rid, startRid) {
  const adj = roomGraph(W, b);
  const seen = new Set([startRid]);
  const q = [startRid];
  while (q.length) {
    const c = q.pop();
    for (const n of adj.get(c) || []) {
      if (n === rid || seen.has(n)) continue;
      seen.add(n);
      q.push(n);
    }
  }
  return seen.size === b.rooms.length - 1;
}
