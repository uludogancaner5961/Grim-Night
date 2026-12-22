// Yeni eşyaların gerçek işlevleri: enerji içeceği, maymuncuk, harita parçası, fotoğraf, jeneratör (kablo + yakıt
// bidonu + vana kolu) ve yakıt bidonuyla çakmak doldurma. Gerçek Socket.io istemcisiyle oynanır.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { EV, GE, GAME, isBlocked } from '@grim/shared';
import { startServer } from '../src/index.js';

let srv;
before(async () => {
  process.env.LOG_LEVEL = 'silent';
  srv = await startServer({ port: 0, debug: true, quiet: true });
});
after(async () => {
  await srv.close();
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = fn();
    if (v) return v;
    await sleep(50);
  }
  return fn();
}

async function solo(name) {
  const s = connect(`http://localhost:${srv.port}`, { transports: ['websocket'], forceNew: true, reconnection: false });
  s.events = [];
  s.onAny((ev, data) => s.events.push([ev, data]));
  s.call = (ev, d) => new Promise((r) => s.emit(ev, d, r));
  s.ge = (type) => s.events.filter(([e, d]) => e === EV.GAME_EVENT && d.type === type).map(([, d]) => d);
  await s.call(EV.HELLO, { name });
  const r = await s.call(EV.ROOM_CREATE, { debug: { noAI: true, god: true } });
  await s.call(EV.ROOM_START, {});
  await until(() => s.events.find(([e]) => e === EV.GAME_START));
  const session = srv.rooms.get(r.room.code).session;
  const p = [...session.players.values()][0];
  // ışınla ve yönünü sunucuya bildir
  s.place = async (x, z, lvl, yaw) => {
    s.emit('debug:teleport', { lvl, x, z });
    await sleep(120);
    p.x = x;
    p.z = z;
    p.lvl = lvl;
    p.yaw = yaw;
    s.emit(EV.GAME_INPUT, { x, z, lvl, yaw, pitch: 0 });
    await sleep(80);
  };
  s.give = (type, data) => {
    p.inv.add(type, data || null);
    session.sendInv(p);
    return p.inv.slots.findIndex((x) => x && x.type === type);
  };
  return { s, session, p };
}
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

test('enerji içeceği, harita parçası, fotoğraf, yakıt bidonu (çakmak)', { timeout: 30000 }, async () => {
  const { s, p } = await solo('Deneme');
  // enerji içeceği
  p.stamina = 5;
  p.exhausted = true;
  s.emit(EV.INV_USE, { slot: s.give('energy_drink') });
  await until(() => p.stamina >= 99, 4000);
  assert.equal(p.stamina, 100);
  assert.equal(p.exhausted, false);
  assert.ok(p.energyT > 25, 'koşu yorgunluğu 30 sn azalır');
  assert.equal(p.inv.count('energy_drink'), 0, 'içecek tükenir');
  // harita parçası: yalnızca kendi bölgelerini açar
  s.emit(EV.INV_USE, { slot: s.give('map_piece', { zones: [2, 1] }) });
  const mp = await until(() => s.ge(GE.MAP).at(-1));
  assert.deepEqual(mp.zones, [2, 1]);
  assert.ok(!mp.full);
  // fotoğraf: önemli bir eşyanın bölgesine dair ipucu
  s.emit(EV.INV_USE, { slot: s.give('photo') });
  const note = await until(() => s.ge(GE.NOTE).find((n) => n.kind === 'photo'));
  assert.ok(note.clue && note.clue.length > 10);
  // yakıt bidonu: çakmağı doldurur
  s.give('lighter');
  p.lighterFuel = 12;
  s.emit(EV.INV_USE, { slot: s.give('fuel_can') });
  await until(() => p.lighterFuel === 150, 4000);
  assert.equal(p.lighterFuel, 150);
  s.close();
});

test('maymuncuk: anahtar kilidini açar, başarısız denemede kanca kırılır, kartlı kilitte işe yaramaz', { timeout: 60000 }, async () => {
  const { s, session, p } = await solo('Hırsız');
  const W = session.W;
  const keyDoor = W.doors.find((d) => session.doors[d.id].lock?.type === 'key' && d.lvl === 0);
  assert.ok(keyDoor, 'dünyada anahtarlı kapı var');
  const L = W.levels[keyDoor.lvl];
  // kapının önündeki boş karo
  let front = null;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = keyDoor.x + dx;
    const z = keyDoor.z + dz;
    if (!isBlocked(L, session.doors, x, z)) front = { x: x + 0.5, z: z + 0.5 };
  }
  await s.place(front.x, front.z, keyDoor.lvl, yawTo(keyDoor.x + 0.5 - front.x, keyDoor.z + 0.5 - front.z));
  const slot = s.give('lockpick');
  const real = Math.random;
  try {
    Math.random = () => 0.99; // başarısız deneme
    s.emit(EV.INV_USE, { slot });
    await until(() => p.inv.slots[slot]?.charges === 2, 9000);
    assert.equal(p.inv.slots[slot].charges, 2, 'kanca kırıldı, 2 deneme kaldı');
    assert.ok(session.doors[keyDoor.id].lock, 'kilit hâlâ kapalı');
    Math.random = () => 0.1; // başarılı deneme
    s.emit(EV.INV_USE, { slot });
    await until(() => !session.doors[keyDoor.id].lock, 9000);
  } finally {
    Math.random = real;
  }
  assert.equal(session.doors[keyDoor.id].lock, null, 'kilit maymuncukla açıldı');
  assert.equal(session.doors[keyDoor.id].open, true);
  assert.ok(s.ge(GE.DOOR).some((d) => d.id === keyDoor.id && d.unlocked), 'kapı herkes için açıldı (senkron)');
  // kartlı kapı: işe yaramaz
  const cardDoor = W.doors.find((d) => session.doors[d.id].lock?.type === 'card');
  if (cardDoor) {
    const L2 = W.levels[cardDoor.lvl];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!isBlocked(L2, session.doors, cardDoor.x + dx, cardDoor.z + dz)) front = { x: cardDoor.x + dx + 0.5, z: cardDoor.z + dz + 0.5 };
    await s.place(front.x, front.z, cardDoor.lvl, yawTo(cardDoor.x + 0.5 - front.x, cardDoor.z + 0.5 - front.z));
    s.emit(EV.INV_USE, { slot: p.inv.slots.findIndex((x) => x && x.type === 'lockpick') });
    const t = await until(() => s.ge(GE.TOAST).find((x) => x.text.includes('maymuncukla açılmaz')), 3000);
    assert.ok(t);
  }
  s.close();
});

test('jeneratör: kablo + yakıt + vana kolu ile çalışır, binanın ışıkları yanar, fener şarj noktası olur', { timeout: 60000 }, async () => {
  const { s, session, p } = await solo('Tamirci');
  const m = session.machines.find((x) => x.type === 'generator');
  assert.ok(m, 'dünyada jeneratör var');
  for (const t of ['cable', 'fuel_can', 'valve_handle']) assert.ok([...session.items.values()].some((i) => i.type === t), t + ' dünyada var');
  const front = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[m.face];
  const fx = m.x + front[0] + 0.5;
  const fz = m.z + front[1] + 0.5;
  await s.place(fx, fz, m.lvl, yawTo(m.x + 0.5 - fx, m.z + 0.5 - fz));
  // parça olmadan: eksik listesi
  s.emit(EV.GAME_INTERACT, { kind: 'machine', id: m.id });
  assert.ok(await until(() => s.ge(GE.TOAST).find((x) => x.text.startsWith('Jeneratör çalışmıyor')), 3000));
  for (const t of ['cable', 'fuel_can', 'valve_handle']) s.give(t);
  for (let k = 1; k <= 3; k++) {
    s.emit(EV.GAME_INTERACT, { kind: 'machine', id: m.id });
    await until(() => (m.progress || 0) >= k && !p.channel, 6000);
    assert.equal(m.progress, k);
  }
  const done = await until(() => s.ge(GE.MACHINE).find((e) => e.id === m.id && e.done), 8000);
  assert.ok(done && m.done, 'jeneratör çalıştı');
  assert.equal(done.building, m.building);
  assert.equal(p.inv.count('cable') + p.inv.count('fuel_can') + p.inv.count('valve_handle'), 0, 'parçalar takıldı');
  // şarj noktası
  p.battery = 10;
  s.emit(EV.GAME_INTERACT, { kind: 'machine', id: m.id });
  await until(() => p.battery === 100, 7000);
  assert.equal(p.battery, 100);
  void GAME;
  s.close();
});
