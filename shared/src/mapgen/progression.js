// Kilit-anahtar ilerleme grafiği: kilitleri atar, anahtar/araç/görev eşyalarını her zaman
// kilitten ÖNCE erişilebilen bölgelere yerleştirir (yapı gereği çözülebilir). Görev zincirini üretir.
import { T, AREA, ZONE } from '../../constants/tiles.js';
import { ITEMS } from '../../constants/items.js';
import { machineSpot } from './furnish.js';
import { isReserved } from './underground.js';

function lockDoorsOfRoom(W, room, lock, kind) {
  for (const did of room.doors) {
    const d = W.doors[did];
    d.lock = { ...lock };
    if (kind) d.kind = kind;
  }
  return room.doors.slice();
}

export function buildEdges(W, rng) {
  const M = W.meta;
  const E = [];
  const edge = (a, b, req, kind, refs, label) => E.push({ id: E.length, a, b, req, kind, refs, label });
  const front = W.doors[M.mansionFront];
  front.lock = { type: 'key', item: 'mansion_key' };
  front.kind = 'grand';
  edge(AREA.OUTDOOR, AREA.MANSION, [{ item: 'mansion_key' }], 'door', [front.id], 'mansion_front');
  if (M.mansionBack >= 0) {
    const back = W.doors[M.mansionBack];
    back.lock = { type: 'tool', item: 'hammer', look: 'boards' };
    back.kind = 'boards';
    edge(AREA.OUTDOOR, AREA.MANSION, [{ item: 'hammer' }], 'door', [back.id], 'mansion_back');
  }
  const secretDoors = lockDoorsOfRoom(W, W.rooms[M.mansionSecretRoom], { type: 'key', item: 'secret_key' }, 'ornate');
  edge(AREA.MANSION, AREA.MANSION_SECRET, [{ item: 'secret_key' }], 'door', secretDoors, 'mansion_secret');
  const stairDoors = lockDoorsOfRoom(W, W.rooms[M.mansionStairsRoom], { type: 'key', item: 'basement_key' }, 'wood');
  edge(AREA.MANSION, AREA.BASEMENT, [{ item: 'basement_key' }], 'door', stairDoors, 'basement');
  const wa = W.doors[M.warehouseADoor];
  wa.lock = { type: 'key', item: 'storage_key' };
  edge(AREA.OUTDOOR, AREA.WAREHOUSE_A, [{ item: 'storage_key' }], 'door', [wa.id], 'warehouse_a');
  const wb = W.doors[M.warehouseBDoor];
  wb.lock = { type: 'tool', item: 'pliers', look: 'chain' };
  edge(AREA.OUTDOOR, AREA.WAREHOUSE_B, [{ item: 'pliers' }], 'door', [wb.id], 'warehouse_b');
  const hf = W.doors[M.hospitalFront];
  const hTool = rng.chance(0.5) ? 'hammer' : 'pliers';
  hf.lock = { type: 'tool', item: hTool, look: hTool === 'hammer' ? 'boards' : 'chain' };
  edge(AREA.OUTDOOR, AREA.HOSPITAL, [{ item: hTool }], 'door', [hf.id], 'hospital');
  const hsDoors = lockDoorsOfRoom(W, W.rooms[M.hospitalStairsRoom], { type: 'power' }, 'security');
  edge(AREA.HOSPITAL, AREA.HOSPITAL_LOWER, [{ power: true }], 'door', hsDoors, 'hospital_lower');
  if (M.lockedHouseDoor !== undefined) {
    const hd = W.doors[M.lockedHouseDoor];
    hd.lock = { type: 'tool', item: 'hammer', look: 'boards' };
    hd.kind = 'boards';
    edge(AREA.OUTDOOR, AREA.VILLAGE_LOCKED, [{ item: 'hammer' }], 'door', [hd.id], 'village_house');
  }
  const hatch = W.portals.find((p) => p.kind === 'hatch');
  edge(AREA.WAREHOUSE_A, AREA.TUNNELS, [{ item: 'pliers' }], 'portal', [hatch.id], 'hatch');
  const well = W.portals.find((p) => p.kind === 'well');
  edge(AREA.OUTDOOR, AREA.TUNNELS, [{ item: 'rope' }], 'portal', [well.id], 'well');
  edge(AREA.BASEMENT, AREA.TUNNELS, [], 'free', [], 'basement_tunnels');
  edge(AREA.HOSPITAL_LOWER, AREA.TUNNELS, [], 'free', [], 'morgue_tunnels');
  const labDoor = W.doors[M.labDoor];
  labDoor.lock = { type: 'card', power: true };
  edge(AREA.TUNNELS, AREA.LAB, [{ item: 'lab_card' }, { power: true }], 'door', [labDoor.id], 'lab');
  const coreDoor = W.doors[M.labCoreDoor];
  coreDoor.lock = { type: 'code' };
  edge(AREA.LAB, AREA.LAB_CORE, [{ code: true }], 'door', [coreDoor.id], 'lab_core');
  const sd = W.doors[M.secretDoor];
  sd.lock = { type: 'tool', item: 'screwdriver', look: 'vent' };
  edge(AREA.TUNNELS, AREA.SECRET, [{ item: 'screwdriver' }], 'door', [sd.id], 'secret');
  return E;
}

export function tokenKey(t) {
  if (t.item) return 'item:' + t.item;
  if (t.power) return 'power';
  if (t.code) return 'code';
  return '?';
}

export function placeProgression(W, rng, D) {
  const E = buildEdges(W, rng);
  W.edges = E;
  const reach = new Set([AREA.OUTDOOR]);
  const newness = new Map([[AREA.OUTDOOR, 0]]);
  const openedBy = new Map();
  const placed = new Set();
  const order = [];
  const roomLoad = new Map();
  W.placements = {}; // tokenKey -> [{area, room}]
  let step = 0;

  const areaRooms = (area) => W.rooms.filter((r) => r.area === area && r.type !== 'corridor' && r.type !== 'stairs');
  const allRoomsIn = (areas) => W.rooms.filter((r) => areas.has(r.area) && r.type !== 'stairs');

  const pickRoom = (areas, opts = {}) => {
    let rooms = allRoomsIn(areas).filter((r) => (roomLoad.get(r.id) || 0) < (opts.maxLoad || 2));
    if (opts.exclude) rooms = rooms.filter((r) => !opts.exclude.includes(r.id));
    if (!rooms.length) rooms = allRoomsIn(areas);
    const maxN = step;
    return rng.weighted(rooms, (r) => {
      const n = newness.get(r.area) ?? 0;
      return 1 + (maxN > 0 ? (n / maxN) * 3 : 0) + (r.type === 'corridor' ? -0.7 : 0);
    });
  };

  const placeItemToken = (item, count = 1, data = null) => {
    const out = [];
    const usedRooms = [];
    for (let k = 0; k < count; k++) {
      let room = null;
      const outdoorOk = reach.has(AREA.OUTDOOR) && rng.chance(0.18) && !['lab_card', 'code_note'].includes(item);
      if (!outdoorOk) room = pickRoom(reach, { exclude: usedRooms });
      const it = room ? placeItemInRoom(W, room, item, rng, data ? data(k) : null) : placeItemOutdoor(W, item, rng, data ? data(k) : null);
      if (!it) throw new Error('progression: could not place ' + item);
      it.progression = true;
      if (room) {
        usedRooms.push(room.id);
        roomLoad.set(room.id, (roomLoad.get(room.id) || 0) + 1);
      }
      out.push({ area: it.area, room: room ? room.id : -1, item: it.id });
    }
    const key = 'item:' + item;
    W.placements[key] = (W.placements[key] || []).concat(out);
    placed.add(key);
  };

  const powerAreas = [AREA.WAREHOUSE_A, AREA.WAREHOUSE_B, AREA.BASEMENT, AREA.MANSION, AREA.HOSPITAL, AREA.TUNNELS];
  const canPlace = (tok) => {
    if (tok.power) return powerAreas.some((a) => reach.has(a) && areaRooms(a).length);
    return true;
  };
  const placeToken = (tok) => {
    const key = tokenKey(tok);
    if (placed.has(key)) return;
    if (tok.item) placeItemToken(tok.item);
    else if (tok.power) {
      const areas = powerAreas.filter((a) => reach.has(a) && areaRooms(a).length);
      let spot = null;
      let room = null;
      for (let t = 0; t < 20 && !spot; t++) {
        const a = rng.pick(areas);
        room = rng.pick(areaRooms(a));
        spot = machineSpot(W, W.levels[room.lvl], room, rng);
      }
      if (!spot) throw new Error('progression: no fusebox spot');
      W.machines.push({ id: W.machines.length, type: 'fusebox', lvl: room.lvl, x: spot.x, z: spot.z, face: spot.face, need: 'fuse', count: D.fuseCount, progress: 0, room: room.id, area: room.area, label: 'Sigorta kutusu' });
      W.meta.fusebox = W.machines.length - 1;
      W.placements.fusebox = [{ area: room.area, room: room.id }];
      placeItemToken('fuse', D.fuseCount);
      placed.add('power');
    } else if (tok.code) {
      const digits = [];
      for (let k = 0; k < D.codeLength; k++) digits.push(rng.int(0, 9));
      W.code = digits.join('');
      const parts = [];
      if (D.codeNotes === 1) parts.push(digits.map((_, i) => i));
      else {
        const half = Math.ceil(D.codeLength / 2);
        parts.push(digits.slice(0, half).map((_, i) => i));
        parts.push(digits.slice(half).map((_, i) => i + half));
      }
      placeItemToken('code_note', parts.length, (k) => ({ positions: parts[k], symbols: D.needsSymbol }));
      if (D.needsSymbol) placeItemToken('mystic_symbol');
      placed.add('code');
    }
  };

  const satisfied = (e) => e.req.every((t) => placed.has(tokenKey(t)));
  for (let guard = 0; guard < 80; guard++) {
    let changed = true;
    while (changed) {
      changed = false;
      for (const e of E) {
        const ra = reach.has(e.a);
        const rb = reach.has(e.b);
        if (ra === rb) continue;
        if (!satisfied(e)) continue;
        const nw = ra ? e.b : e.a;
        reach.add(nw);
        newness.set(nw, ++step);
        openedBy.set(nw, e);
        order.push(e);
        changed = true;
      }
    }
    const frontier = E.filter((e) => reach.has(e.a) !== reach.has(e.b) && e.req.every(canPlace));
    if (!frontier.length) break;
    // kilit seçimi rastgele -> her oyunda farklı görev sırası
    const e = rng.pick(frontier);
    for (const t of e.req) placeToken(t);
  }
  for (const a of [AREA.MANSION, AREA.BASEMENT, AREA.TUNNELS, AREA.LAB, AREA.LAB_CORE, AREA.SECRET, AREA.HOSPITAL]) {
    if (!reach.has(a)) throw new Error('progression: unreachable area ' + a);
  }
  if (!placed.has('power')) placeToken({ power: true });
  // Alternatif yollarla açılan alanların kilitleri de açılabilir olmalı (anahtarı hiç yerleştirilmemiş kapı kalmasın)
  for (const e of E) {
    for (const t of e.req) if (!placed.has(tokenKey(t))) placeToken(t);
  }

  // --- Kaçış ---
  const esc = W.escape;
  const partRooms = [];
  const core = W.rooms[W.meta.labCore];
  const p1 = placeItemInRoom(W, core, 'gate_part', rng);
  p1.progression = true;
  partRooms.push({ area: core.area, room: core.id, item: p1.id });
  const secRoom = W.rooms.find((r) => r.area === AREA.SECRET);
  const lateAreas = new Set([AREA.SECRET]);
  const p2room = secRoom && rng.chance(0.65) ? secRoom : pickRoom(new Set([AREA.LAB, AREA.HOSPITAL_LOWER, AREA.TUNNELS, AREA.WAREHOUSE_B, AREA.MANSION]));
  const p2 = placeItemInRoom(W, p2room, 'gate_part', rng);
  p2.progression = true;
  partRooms.push({ area: p2room.area, room: p2room.id, item: p2.id });
  W.placements['item:gate_part'] = partRooms;
  void lateAreas;

  W.openOrder = order.map((e) => e.id);
  W.openedBy = Object.fromEntries([...openedBy].map(([a, e]) => [a, e.id]));

  // --- Gerekli zinciri hesapla (geriye doğru) ---
  const neededEdges = new Set();
  const neededAreas = new Set();
  const markArea = (a) => {
    if (neededAreas.has(a) || a === AREA.OUTDOOR) return;
    neededAreas.add(a);
    const e = openedBy.get(a);
    if (!e) return;
    neededEdges.add(e.id);
    markArea(e.a === a ? e.b : e.a);
    for (const t of e.req) markToken(t);
  };
  const markToken = (t) => {
    const key = tokenKey(t);
    if (key === 'power') {
      for (const p of W.placements.fusebox || []) markArea(p.area);
      for (const p of W.placements['item:fuse'] || []) markArea(p.area);
      return;
    }
    if (key === 'code') {
      for (const p of W.placements['item:code_note'] || []) markArea(p.area);
      for (const p of W.placements['item:mystic_symbol'] || []) markArea(p.area);
      return;
    }
    for (const p of W.placements[key] || []) markArea(p.area);
  };
  for (const p of partRooms) markArea(p.area);
  markToken({ power: true });
  if (esc.lvl === 1) markArea(AREA.LAB_CORE);
  W.neededEdges = [...neededEdges];

  buildObjectives(W, D, order, neededEdges);
}

const EDGE_TEXT = {
  mansion_front: 'Malikânenin anahtarını bul ve ön kapıyı aç',
  mansion_back: 'Malikânenin tahtalarla kapatılmış arka kapısını bir çekiçle kır',
  mansion_secret: 'Gizli oda anahtarını bul ve malikânedeki gizli odayı aç',
  basement: 'Bodrum anahtarını bul ve malikânenin bodrumuna in',
  warehouse_a: 'Depo anahtarını bul ve büyük depoya gir',
  warehouse_b: 'Zincirli depoyu açmak için bir pense bul',
  hospital: 'Hastanenin kapatılmış girişini aç',
  hospital_lower: 'Elektrik gelince hastanenin servis merdiveninden aşağı in',
  village_house: 'Tahtalarla kapatılmış köy evine gir',
  hatch: 'Depodaki zincirli zemin kapağını keserek tünellere in',
  well: 'Bir halat bul ve kuyudan tünellere in',
  lab: 'Laboratuvar erişim kartını bul ve laboratuvara gir',
  lab_core: 'Şifre notlarını bul ve laboratuvar çekirdeğinin kilidini çöz',
  secret: 'Tünellerdeki gizli geçidi keşfet',
};

function buildObjectives(W, D, order, neededEdges) {
  const objs = [];
  let powerAdded = false;
  const powerNeeded = order.some((e) => e.req.some((t) => t.power));
  for (const e of order) {
    if (!e.req.length) continue;
    if (e.req.some((t) => t.power) && !powerAdded) {
      objs.push({ id: 'power', kind: 'power', text: `Elektriği geri getir: sigortaları kutuya tak`, count: D.fuseCount, progress: 0, required: true, done: false });
      powerAdded = true;
    }
    if (e.label === 'hospital') {
      const tool = W.doors[e.refs[0]].lock.item === 'hammer' ? 'çekiçle kır' : 'zincirini pense ile kes';
      objs.push({ id: 'edge:' + e.id, kind: 'edge', edge: e.id, text: `Hastanenin girişini aç (${tool})`, required: neededEdges.has(e.id), done: false });
      continue;
    }
    objs.push({ id: 'edge:' + e.id, kind: 'edge', edge: e.id, text: EDGE_TEXT[e.label] || e.label, required: neededEdges.has(e.id), done: false });
  }
  if (!powerAdded && powerNeeded) objs.push({ id: 'power', kind: 'power', text: 'Elektriği geri getir: sigortaları kutuya tak', count: D.fuseCount, progress: 0, required: true, done: false });
  if (!powerAdded && !powerNeeded) objs.push({ id: 'power', kind: 'power', text: 'Elektriği geri getir: sigortaları kutuya tak', count: D.fuseCount, progress: 0, required: true, done: false });
  objs.push({ id: 'gate_parts', kind: 'gate_parts', text: W.escape.lvl === 0 ? 'Kaçış kapısının mekanizmasına parçaları tak' : 'Acil çıkış mekanizmasına parçaları tak', count: 2, progress: 0, required: true, done: false });
  objs.push({ id: 'levers', kind: 'levers', text: 'Kaçış kollarını aynı anda çek (ya da birini sabitle)', required: true, done: false });
  objs.push({ id: 'escape', kind: 'escape', text: 'Bütün oyuncularla kaçış noktasına ulaş', required: true, done: false });
  W.objectives = objs;
}

// ---------------- Eşya yerleştirme yardımcıları ----------------
export function placeItemInRoom(W, room, type, rng, data = null) {
  const L = W.levels[room.lvl];
  const props = W.props.filter((p) => p.room === room.id && p.surf > 0.3);
  const taken = (x, z) => W.items.some((it) => it.lvl === room.lvl && Math.abs(it.x - x) < 0.45 && Math.abs(it.z - z) < 0.45);
  if (props.length && rng.chance(0.65)) {
    for (let t = 0; t < 8; t++) {
      const p = rng.pick(props);
      const x = p.cx + (rng.next() - 0.5) * Math.max(0.2, p.fw - 0.6);
      const z = p.cz + (rng.next() - 0.5) * Math.max(0.2, p.fd - 0.6);
      if (taken(x, z)) continue;
      return addItem(W, type, room.lvl, x, p.surf + 0.02, z, room.area, room.id, data);
    }
  }
  const tiles = [];
  for (let z = room.z0; z <= room.z1; z++)
    for (let x = room.x0; x <= room.x1; x++) {
      const i = L.i(x, z);
      if (L.room[i] !== room.id || L.tiles[i] === T.WALL || L.block[i] || L.door[i] >= 0) continue;
      if (isReserved(W, room.lvl, x, z)) continue;
      tiles.push([x, z]);
    }
  if (!tiles.length) return null;
  for (let t = 0; t < 10; t++) {
    const [x, z] = rng.pick(tiles);
    const px = x + 0.5 + (rng.next() - 0.5) * 0.5;
    const pz = z + 0.5 + (rng.next() - 0.5) * 0.5;
    if (taken(px, pz)) continue;
    return addItem(W, type, room.lvl, px, 0.03, pz, room.area, room.id, data);
  }
  const [x, z] = tiles[0];
  return addItem(W, type, room.lvl, x + 0.5, 0.03, z + 0.5, room.area, room.id, data);
}

export function placeItemOutdoor(W, type, rng, data = null) {
  const L = W.levels[0];
  const N = L.w;
  for (let t = 0; t < 400; t++) {
    const x = rng.int(6, N - 7);
    const z = rng.int(6, N - 7);
    const i = L.i(x, z);
    if (L.area[i] !== AREA.OUTDOOR || L.building[i] >= 0 || L.block[i] || L.door[i] >= 0) continue;
    const t0 = L.tiles[i];
    if (t0 !== T.GRASS && t0 !== T.PATH) continue;
    // yola yakın (bulunabilir) ama tam üstünde değil
    let nearPath = false;
    for (let dz = -3; dz <= 3 && !nearPath; dz++) for (let dx = -3; dx <= 3; dx++) if (L.get(x + dx, z + dz) === T.PATH) { nearPath = true; break; }
    if (!nearPath) continue;
    if (W.levels[0].zone[i] === ZONE.ESCAPE) continue;
    return addItem(W, type, 0, x + 0.5, 0.03, z + 0.5, AREA.OUTDOOR, -1, data);
  }
  return null;
}

export function addItem(W, type, lvl, x, y, z, area, room, data) {
  if (!ITEMS[type]) throw new Error('unknown item ' + type);
  const it = { id: W.items.length, type, lvl, x, y, z, area, room, data: data || null, rot: ((x * 7919 + z * 104729) % 628) / 100 };
  W.items.push(it);
  return it;
}

export function placeLoot(W, rng, D) {
  const firstLoot = W.items.length;
  placeLootInner(W, rng, D);
  for (let k = firstLoot; k < W.items.length; k++) if (!W.items[k].keep) W.items[k].loot = true;
}

function placeLootInner(W, rng, D) {
  const allAreas = new Set(W.rooms.map((r) => r.area).filter((a) => a !== AREA.ESCAPE && a !== AREA.NONE));
  const rooms = W.rooms.filter((r) => allAreas.has(r.area) && r.type !== 'stairs');
  const put = (type, n, opts = {}) => {
    for (let k = 0; k < n; k++) {
      let it = null;
      if (opts.room) it = placeItemInRoom(W, opts.room, type, rng);
      else if (rng.chance(opts.outdoor ?? 0.18)) it = placeItemOutdoor(W, type, rng);
      if (!it) {
        const pool = opts.areas ? rooms.filter((r) => opts.areas.includes(r.area)) : rooms;
        it = placeItemInRoom(W, rng.pick(pool.length ? pool : rooms), type, rng);
      }
    }
  };
  put('battery', D.batteries, { outdoor: 0.2 });
  put('medkit', D.medkits, { outdoor: 0.05 });
  put('bandage', D.bandages, { outdoor: 0.15 });
  put('glowstick', D.glowsticks, { outdoor: 0.2 });
  put('candle', D.candles, { outdoor: 0.05 });
  put('lighter', D.id === 'hard' ? 1 : 2, { outdoor: 0.2 });
  put('radio', D.id === 'hard' ? 2 : 3, { outdoor: 0.1 });
  put('noise_toy', 2, { outdoor: 0.2 });
  put('sensor', 2, { outdoor: 0.1 });
  put('camera', 1, { outdoor: 0 });
  put('recorder', 1, { outdoor: 0.1 });
  put('charger', 1, { outdoor: 0 });
  put('old_map', 1, { outdoor: 0.3 });
  put('diary', 4, { outdoor: 0.25 });
  put('ritual_doll', 1, { outdoor: 0, areas: [AREA.SECRET, AREA.TUNNELS, AREA.HOSPITAL_LOWER, AREA.BASEMENT] });
  const secretRoom = W.rooms[W.meta.mansionSecretRoom];
  put('medallion', 1, { room: secretRoom });
  // hayatta kalma ve keşif eşyaları
  put('energy_drink', D.id === 'hard' ? rng.int(1, 2) : rng.int(2, 4), { outdoor: 0.15 });
  if (rng.chance(D.id === 'hard' ? 0.55 : 0.85)) put('lockpick', 1, { outdoor: 0.05 });
  put('photo', rng.int(1, 2), { outdoor: 0.1 });
  // harita parçaları: her biri bir ya da iki bölgeyi açar
  const zoneSets = rng.shuffle([[ZONE.VILLAGE, ZONE.FOREST], [ZONE.MANSION], [ZONE.HOSPITAL, ZONE.WAREHOUSE], [ZONE.TUNNELS, ZONE.BASEMENT], [ZONE.LAB]]);
  for (const zones of zoneSets.slice(0, D.id === 'hard' ? 2 : 3)) {
    const room = rng.pick(rooms);
    placeItemInRoom(W, room, 'map_piece', rng, { zones });
  }
  placeGenerator(W, rng, rooms, put);
  put('special_card', 1, { room: secretRoom });
  if (D.id !== 'hard') put('battery', 1, { room: secretRoom });
  // kilitli köy evi ödülü
  const lockedHouseRooms = W.rooms.filter((r) => r.area === AREA.VILLAGE_LOCKED);
  if (lockedHouseRooms.length) {
    put('medkit', 1, { room: rng.pick(lockedHouseRooms) });
    put('battery', 1, { room: rng.pick(lockedHouseRooms) });
  }
  // diary sayfa numaraları
  let page = 0;
  for (const it of W.items) if (it.type === 'diary') it.data = { page: page++ };
}

// İsteğe bağlı jeneratör: bir garajda (yoksa depoda). Parçaları (kablo, yakıt bidonu, vana kolu) başka binalara
// dağıtılır. Çalışan jeneratör binasının ışıklarını yakar ve fener şarj noktası olur.
function placeGenerator(W, rng, rooms, put) {
  const garages = (W.meta.extraBuildings || []).map((id) => W.buildings[id]).filter((b) => b.kind === 'garage');
  const b = garages.length ? rng.pick(garages) : W.buildings[W.meta.warehouseA];
  if (!b) return;
  const L = W.levels[b.lvl];
  let spot = null;
  for (const rid of rng.shuffle([...b.rooms])) {
    spot = machineSpot(W, L, W.rooms[rid], rng);
    if (spot) break;
  }
  if (!spot) return;
  W.machines.push({ id: W.machines.length, type: 'generator', lvl: b.lvl, x: spot.x, z: spot.z, face: spot.face, label: 'Jeneratör', building: b.id, count: 3 });
  const elsewhere = rooms.filter((r) => r.building !== b.id && r.area === AREA.OUTDOOR);
  // parçalar korunur: ulaşılamaz olurlarsa dünya geçersiz sayılır ve yeniden üretilir (jeneratör hep tamamlanabilir)
  for (const t of ['cable', 'fuel_can', 'valve_handle']) {
    const it = placeItemInRoom(W, rng.pick(elsewhere.length ? elsewhere : rooms), t, rng);
    if (it) it.keep = true;
  }
}
