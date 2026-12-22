// Uçtan uca sunucu testi: gerçek Socket.io istemcileriyle oda, oyun, envanter, kilitler, makineler ve kaçış.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { EV, GE, generateWorld, isBlocked, GAME } from '@grim/shared';
import { startServer } from '../src/index.js';

let srv;
const url = () => `http://localhost:${srv.port}`;
before(async () => {
  process.env.LOG_LEVEL = 'silent';
  srv = await startServer({ port: 0, debug: true, quiet: true });
});
after(async () => {
  await srv.close();
});

function bot(name) {
  const s = connect(url(), { transports: ['websocket'], forceNew: true, reconnection: false });
  s.events = [];
  s.onAny((ev, data) => s.events.push([ev, data]));
  s.call = (ev, data) => new Promise((res) => s.emit(ev, data, res));
  s.hello = async (extra = {}) => s.call(EV.HELLO, { name, ...extra });
  return s;
}

function waitFor(s, ev, pred = () => true, timeout = 8000) {
  return new Promise((res, rej) => {
    const found = s.events.find(([e, d]) => e === ev && pred(d));
    if (found) return res(found[1]);
    const t = setTimeout(() => {
      s.offAny(h);
      rej(new Error('timeout waiting ' + ev + ' @ ' + (globalThis.STEP || '') + ' :: ' + (globalThis.DUMP ? globalThis.DUMP() : '')));
    }, timeout);
    const h = (e, d) => {
      if (e === ev && pred(d)) {
        clearTimeout(t);
        s.offAny(h);
        res(d);
      }
    };
    s.onAny(h);
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freeTileNear(W, lvl, x, z, doors) {
  const L = W.levels[lvl];
  const tx = Math.floor(x);
  const tz = Math.floor(z);
  for (let r = 0; r <= 3; r++)
    for (let dz = -r; dz <= r; dz++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const nx = tx + dx;
        const nz = tz + dz;
        if (!L.inb(nx, nz)) continue;
        if (isBlocked(L, doors, nx, nz)) continue;
        return { x: nx + 0.5, z: nz + 0.5 };
      }
  return null;
}

test('lobi: oda oluştur, katıl, hazır ol, dolu oda engeli', async () => {
  const host = bot('Ev Sahibi');
  const r1 = await host.hello();
  assert.ok(r1.ok && r1.token);
  const c = await host.call(EV.ROOM_CREATE, { difficulty: 'hard' });
  assert.ok(c.ok);
  assert.equal(c.room.difficulty, 'hard');
  const code = c.room.code;
  const guests = [];
  for (let i = 0; i < 7; i++) {
    const g = bot('Misafir' + i);
    await g.hello();
    const j = await g.call(EV.ROOM_JOIN, { code });
    assert.ok(j.ok, j.error);
    guests.push(g);
  }
  const extra = bot('Fazla');
  await extra.hello();
  const full = await extra.call(EV.ROOM_JOIN, { code });
  assert.equal(full.ok, false);
  assert.match(full.error, /dolu/i);
  const bad = await extra.call(EV.ROOM_JOIN, { code: 'ZZZZZZ' });
  assert.equal(bad.ok, false);
  // hazır olmadan başlatılamaz
  const st = await host.call(EV.ROOM_START, {});
  assert.equal(st.ok, false);
  // biri ayrılınca yer açılır
  await guests[0].call(EV.ROOM_LEAVE, {});
  const j2 = await extra.call(EV.ROOM_JOIN, { code });
  assert.ok(j2.ok);
  // misafir oyunu başlatamaz
  const gs = await guests[1].call(EV.ROOM_START, {});
  assert.equal(gs.ok, false);
  for (const g of [...guests, extra, host]) g.close();
});

test('oyun: hareket doğrulama, eşya, kilitler, elektrik, şifre, kollar, kaçış (kazanma) ve yeniden bağlanma', { timeout: 120000 }, async () => {
  const A = bot('Ayla');
  const B = bot('Burak');
  await A.hello();
  const hb = await B.hello();
  const c = await A.call(EV.ROOM_CREATE, { difficulty: 'normal', debug: { noAI: true, god: true } });
  const code = c.room.code;
  await B.call(EV.ROOM_JOIN, { code });
  B.emit(EV.ROOM_READY, { ready: true });
  await waitFor(A, EV.ROOM_STATE, (r) => r.players.length === 2 && r.players.every((p) => p.host || p.ready));
  const st = await A.call(EV.ROOM_START, {});
  assert.ok(st.ok, st.error);
  const gA = await waitFor(A, EV.GAME_START);
  const gB = await waitFor(B, EV.GAME_START);
  assert.equal(gA.seed, gB.seed);
  const W = generateWorld(gA.seed, gA.difficulty);
  const doors = W.doors.map(() => ({ open: false }));
  const me = gA.selfId;

  // --- hareket doğrulama: ışınlanma hilesi reddedilir ---
  await sleep(300);
  const sp = W.spawnPoints[0];
  A.emit(EV.GAME_INPUT, { x: sp.x + 40, z: sp.z, lvl: 0, yaw: 0, pitch: 0 });
  const corr = await waitFor(A, EV.GAME_CORRECT);
  assert.ok(Math.abs(corr.x - (sp.x + 40)) > 30, 'hız hilesi düzeltilmeli');

  // --- yürüme kabul edilir ---
  const inv0 = await waitFor(A, EV.INV_STATE);
  assert.equal(inv0.slots[0].type, 'flashlight');

  const tp = async (s, lvl, x, z) => {
    s.emit('debug:teleport', { lvl, x, z });
    await sleep(120);
    s.emit(EV.GAME_INPUT, { x, z, lvl, yaw: 0, pitch: 0 });
    await sleep(60);
  };
  const invOf = (s) => {
    const all = s.events.filter(([e]) => e === EV.INV_STATE);
    return all[all.length - 1][1].slots;
  };
  const has = (s, t) => invOf(s).some((x) => x && x.type === t);

  // --- ilerleme eşyalarını topla ---
  const wanted = new Set(['mansion_key', 'basement_key', 'storage_key', 'secret_key', 'lab_card', 'pliers', 'hammer', 'screwdriver', 'rope', 'fuse', 'gate_part', 'code_note', 'mystic_symbol']);
  const targets = gA.dynamic.items.filter((it) => wanted.has(it.type));
  for (const it of targets) {
    globalThis.STEP = 'pickup ' + it.type + ' lvl' + it.lvl + ' ' + it.x.toFixed(1) + ',' + it.z.toFixed(1) + ' y' + it.y;
    const f = freeTileNear(W, it.lvl, it.x, it.z, doors);
    await tp(A, it.lvl, f.x, f.z);
    A.emit(EV.GAME_INTERACT, { kind: 'item', id: it.id });
    await waitFor(A, EV.GAME_EVENT, (e) => e.type === GE.ITEM_REMOVE && e.id === it.id, 3000);
  }
  for (const t of ['fuse', 'gate_part', 'lab_card', 'pliers', 'hammer', 'screwdriver']) assert.ok(has(A, t), 'envanterde ' + t);

  // --- envanter: taşı ve bırak + düşme sesi gürültüsü ---
  A.emit(EV.INV_MOVE, { from: 0, to: 14 });
  await sleep(150);
  assert.equal(invOf(A)[14].type, 'flashlight');
  A.emit(EV.INV_MOVE, { from: 14, to: 0 });
  await sleep(100);

  // --- kilitleri aç ---
  const tryDoor = async (d) => {
    const L = W.levels[d.lvl];
    const sides = d.dir === 'ns' ? [[d.x, d.z - 1], [d.x, d.z + 1]] : [[d.x - 1, d.z], [d.x + 1, d.z]];
    const [sx, sz] = sides.find(([x, z]) => !L.staticSolid(x, z)) || sides[0];
    await tp(A, d.lvl, sx + 0.5, sz + 0.5);
    A.emit(EV.GAME_INTERACT, { kind: 'door', id: d.id });
    return waitFor(A, EV.GAME_EVENT, (e) => e.type === GE.DOOR && e.id === d.id && e.open, 6000);
  };
  // önce elektrik: sigorta kutusu
  const fb = W.machines.find((m) => m.type === 'fusebox');
  const fbF = freeTileNear(W, fb.lvl, fb.x + 0.5, fb.z + 0.5, doors);
  await tp(A, fb.lvl, fbF.x, fbF.z);
  globalThis.STEP = 'fusebox';
  for (let k = 0; k < fb.count; k++) {
    A.emit(EV.GAME_INTERACT, { kind: 'machine', id: fb.id });
    await waitFor(A, EV.GAME_EVENT, (e) => e.type === GE.MACHINE && e.id === fb.id && e.progress === k + 1, 4000);
  }
  await waitFor(A, EV.GAME_EVENT, (e) => e.type === GE.POWER && e.on);

  const lockTypes = new Set();
  for (const d of W.doors) {
    if (!d.lock || d.lock.type === 'escape' || d.lock.type === 'code') continue;
    globalThis.DUMP = () => { const ss = srv.rooms.get(code).session; const pp = ss.players.get(me); return JSON.stringify({ p: [pp.x, pp.z, pp.lvl, pp.hidden, !!pp.channel, pp.alive], d: [d.x, d.z, d.lvl, d.dir], ds: ss.doors[d.id], toasts: A.events.filter(([e, x]) => e === EV.GAME_EVENT && x.type === 'toast').slice(-3) }); };
    globalThis.STEP = 'door ' + d.id + ' ' + JSON.stringify(d.lock) + ' hidden=' + d.hidden + ' kind=' + d.kind;
    await tryDoor(d);
    lockTypes.add(d.lock.type + (d.hidden ? ':hidden' : ''));
  }
  assert.ok(lockTypes.has('key') && lockTypes.has('tool') && lockTypes.has('power') && lockTypes.has('card') && lockTypes.has('tool:hidden'), [...lockTypes].join(','));

  // --- şifre: önce yanlış, sonra doğru ---
  const kp = W.machines.find((m) => m.type === 'keypad');
  const kpF = freeTileNear(W, kp.lvl, kp.x + 0.5, kp.z + 0.5, doors);
  await tp(A, kp.lvl, kpF.x, kpF.z);
  A.emit(EV.GAME_KEYPAD, { machine: kp.id, code: '0000'.slice(0, W.code.length) === W.code ? '1111' : '0'.repeat(W.code.length) });
  const bad = await waitFor(A, EV.GAME_EVENT, (e) => e.type === 'keypad_result');
  assert.equal(bad.ok, false);
  A.emit(EV.GAME_KEYPAD, { machine: kp.id, code: W.code });
  await waitFor(A, EV.GAME_EVENT, (e) => e.type === 'keypad_result' && e.ok);

  // --- geçitler (kuyu: halat, kapak: pense) ---
  for (const P of W.portals) {
    if (!P.lock) continue;
    const f = freeTileNear(W, P.a.lvl, P.a.x + 0.5, P.a.z + 0.5, doors);
    await tp(A, P.a.lvl, f.x, f.z);
    A.emit(EV.GAME_INTERACT, { kind: 'portal', id: P.id });
    await waitFor(A, EV.GAME_EVENT, (e) => e.type === GE.PORTAL && e.id === P.id, 5000);
  }
  // merdivenden in: ışınlanma olayı
  const stairs = W.portals.find((p) => p.kind === 'stairs');
  const sf = freeTileNear(W, stairs.a.lvl, stairs.a.x + 0.5, stairs.a.z + 0.5, doors);
  await tp(A, 0, sf.x, sf.z);
  A.emit(EV.GAME_INTERACT, { kind: 'portal', id: stairs.id });
  const tel = await waitFor(A, EV.GAME_EVENT, (e) => e.type === GE.TELEPORT);
  assert.equal(tel.lvl, 1);

  // --- yeniden bağlanma ---
  B.close();
  await sleep(300);
  const B2 = bot('Burak');
  const rr = await B2.hello({ resume: hb.token });
  assert.equal(rr.id, hb.id);
  const again = await waitFor(B2, EV.GAME_START);
  assert.equal(again.seed, gA.seed);

  // --- mekanizma parçaları ---
  const mech = W.machines.find((m) => m.type === 'gate_mech');
  const mf = freeTileNear(W, mech.lvl, mech.x + 0.5, mech.z + 0.5, doors);
  await tp(A, mech.lvl, mf.x, mf.z);
  for (let k = 0; k < 2; k++) {
    A.emit(EV.GAME_INTERACT, { kind: 'machine', id: mech.id });
    await waitFor(A, EV.GAME_EVENT, (e) => e.type === GE.MACHINE && e.id === mech.id && e.progress === k + 1, 4000);
  }

  // --- iki oyuncu iki kolu aynı anda çeker (iş birliği) ---
  const [l1, l2] = W.machines.filter((m) => m.type === 'lever');
  const f1 = freeTileNear(W, l1.lvl, l1.x + 0.5, l1.z + 0.5, doors);
  const f2 = freeTileNear(W, l2.lvl, l2.x + 0.5, l2.z + 0.5, doors);
  await tp(A, l1.lvl, f1.x, f1.z);
  await tp(B2, l2.lvl, f2.x, f2.z);
  A.emit(EV.GAME_HOLD, { id: l1.id, on: true });
  B2.emit(EV.GAME_HOLD, { id: l2.id, on: true });
  await waitFor(A, EV.GAME_EVENT, (e) => e.type === GE.TOAST && /Kaçış kapısı açıldı/.test(e.text), 8000);

  // --- herkes kaçış bölgesine ---
  const [ex, ez] = W.escape.tiles[Math.floor(W.escape.tiles.length / 2)];
  await tp(A, W.escape.lvl, ex + 0.5, ez + 0.5);
  await tp(B2, W.escape.lvl, ex + 0.5, ez + 0.5);
  const over = await waitFor(A, EV.GAME_OVER, () => true, 8000);
  assert.equal(over.result, 'win');
  assert.ok(over.players.every((p) => p.escaped));
  const room = await waitFor(A, EV.ROOM_STATE, (r) => r.state === 'lobby' && r.lastResult, 3000);
  assert.equal(room.lastResult.result, 'win');
  A.close();
  B2.close();
});

test('oyun: yaratık saldırısı ve ölüm -> kaybetme', { timeout: 60000 }, async () => {
  const A = bot('Kurban');
  await A.hello();
  // tek hak + bütün yaratıklar uyanık + Av aşaması: ilk ölümde takım hakkı biter
  const c = await A.call(EV.ROOM_CREATE, { difficulty: 'hard', debug: { allCreatures: true, teamLives: 1, startTime: 600 } });
  await A.call(EV.ROOM_START, {});
  const g = await waitFor(A, EV.GAME_START);
  const W = generateWorld(g.seed, g.difficulty);
  // Bekçi'nin yanına ışınlan, feneri aç ve koş -> saldırı beklenir
  const room = srv.rooms.get(c.room.code);
  const warden = room.session.creatures.find((cr) => cr.type === 'warden');
  const doors = room.session.doors;
  const f = freeTileNear(W, warden.lvl, warden.x + 1.2, warden.z, doors);
  A.emit('debug:teleport', { lvl: warden.lvl, x: f.x, z: f.z });
  let hurt = null;
  for (let t = 0; t < 120 && !hurt; t++) {
    const p = room.session.players.get(g.selfId);
    A.emit(EV.GAME_INPUT, { x: p.x, z: p.z, lvl: p.lvl, yaw: Math.atan2(-(warden.x - p.x), -(warden.z - p.z)), pitch: 0, fl: true, r: true });
    await sleep(70);
    hurt = A.events.find(([e, d]) => e === EV.GAME_EVENT && d.type === GE.PLAYER_HURT);
  }
  assert.ok(hurt, 'bekçi saldırmalı');
  const p = room.session.players.get(g.selfId);
  p.invulnT = 0;
  room.session.damagePlayer(p, 9999, warden);
  const over = await waitFor(A, EV.GAME_OVER);
  assert.equal(over.result, 'lose');
  assert.equal(over.teamLives, 0);
  A.close();
});
