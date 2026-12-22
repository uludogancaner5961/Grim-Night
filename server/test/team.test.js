// Takım hakkı, seyirci modu, yeniden doğma ve tehdit aşamaları: gerçek Socket.io istemcileri + sunucu oturumu.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { EV, GE, GAME, TEAM_LIVES, THREAT_PHASES, generateWorld, getDifficulty, isBlocked } from '@grim/shared';
import { startServer } from '../src/index.js';
import { ThreatDirector } from '../src/game/ThreatDirector.js';

let srv;
before(async () => {
  process.env.LOG_LEVEL = 'silent';
  srv = await startServer({ port: 0, debug: true, quiet: true });
});
after(async () => {
  await srv.close();
});

function bot(name) {
  const s = connect(`http://localhost:${srv.port}`, { transports: ['websocket'], forceNew: true, reconnection: false });
  s.events = [];
  s.onAny((ev, data) => s.events.push([ev, data]));
  s.call = (ev, data) => new Promise((res) => s.emit(ev, data, res));
  s.hello = () => s.call(EV.HELLO, { name });
  s.ge = (type) => s.events.filter(([e, d]) => e === EV.GAME_EVENT && d.type === type).map(([, d]) => d);
  s.last = (ev) => [...s.events].reverse().find(([e]) => e === ev)?.[1];
  return s;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 50) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = fn();
    if (v) return v;
    await sleep(step);
  }
  return fn();
}

async function startRoom(names, debug, difficulty = 'normal') {
  const bots = names.map(bot);
  for (const b of bots) await b.hello();
  const r = await bots[0].call(EV.ROOM_CREATE, { difficulty, debug });
  for (const b of bots.slice(1)) assert.ok((await b.call(EV.ROOM_JOIN, { code: r.room.code })).ok);
  for (const b of bots.slice(1)) b.emit(EV.ROOM_READY, { ready: true });
  await sleep(150);
  const st = await bots[0].call(EV.ROOM_START, {});
  assert.ok(st.ok, st.error);
  await until(() => bots.every((b) => b.last(EV.GAME_START)));
  const room = srv.rooms.get(r.room.code);
  return { bots, room, session: room.session, code: r.room.code };
}

test('iki oyuncu: biri ölür, hak 5 -> 4, diğeri devam eder, ölen seyirci olur ve yeniden doğar', { timeout: 60000 }, async () => {
  const { bots: [A, B], session } = await startRoom(['Ayla', 'Burak'], { noAI: true, respawnDelay: 3 });
  const gA = A.last(EV.GAME_START);
  assert.equal(gA.dynamic.team.lives, TEAM_LIVES);
  assert.equal(gA.dynamic.team.max, 5);
  const pA = session.players.get(gA.selfId);
  const pB = [...session.players.values()].find((p) => p !== pA);

  // birinci oyuncuyu öldür
  session.damagePlayer(pA, 9999, null);
  const dead = await until(() => B.ge(GE.PLAYER_DEAD).find((d) => d.pid === pA.id));
  assert.ok(dead, 'herkese ölüm olayı gitmeli');
  assert.equal(dead.lives, 4);
  assert.ok(dead.respawnIn > 0);
  const tl = await until(() => A.ge(GE.TEAM_LIVES).at(-1));
  assert.deepEqual([tl.lives, tl.max], [4, 5], 'takım hakkı 5ten 4e düşmeli');
  assert.equal(session.teamLives, 4);
  assert.equal(session.over, false, 'oyun bitmemeli');

  // ikinci oyuncu oyuna devam eder (hareketi kabul edilir)
  const x0 = pB.x;
  for (let k = 0; k < 6; k++) {
    B.emit(EV.GAME_INPUT, { x: pB.x + 0.15, z: pB.z, lvl: pB.lvl, yaw: 0, pitch: 0 });
    await sleep(80);
  }
  assert.ok(pB.alive && pB.x > x0, 'hayatta kalan oyuncu hareket edebilmeli');

  // ölen oyuncu seyirci: hareket edemez, eşya alamaz, envanteri boş, izlediği kişi B
  const before = { x: pA.x, z: pA.z };
  A.emit(EV.GAME_INPUT, { x: pA.x + 2, z: pA.z, lvl: pA.lvl, yaw: 0, pitch: 0 });
  await sleep(150);
  assert.deepEqual({ x: pA.x, z: pA.z }, before, 'ölü oyuncu hareket edemez');
  const anyItem = [...session.items.values()][0];
  A.emit(EV.GAME_INTERACT, { kind: 'item', id: anyItem.id });
  await sleep(150);
  assert.ok(session.items.has(anyItem.id), 'ölü oyuncu eşya alamaz');
  assert.equal(pA.inv.toJSON().filter(Boolean).length, 0, 'ölünce eşyalar yere düşer');
  const snap = await until(() => A.last(EV.GAME_SNAPSHOT));
  const rowA = snap.p.find((r) => r[0] === pA.id);
  assert.ok(rowA[6] & 64, 'snapshot ölü bayrağı');
  assert.equal(rowA[11], pB.id, 'seyirci otomatik olarak hayatta kalan takım arkadaşını izler (senkron)');
  const self = await until(() => A.events.filter(([e]) => e === EV.GAME_SELF).map(([, d]) => d).find((d) => d.alive === false && d.rs != null));
  assert.ok(self.rs > 0 && self.rs <= 3, 'kalan dirilme süresi bildirilir');
  // geçersiz izleme hedefi reddedilir
  A.emit(EV.GAME_SPECTATE, { target: pA.id });
  await sleep(120);
  assert.notEqual(pA.spectating, pA.id);

  // yeniden doğma: süre dolunca güvenli noktada, normal kontrol geri gelir
  const resp = await until(() => B.ge(GE.PLAYER_RESPAWN).find((d) => d.pid === pA.id), 8000);
  assert.ok(resp, 'yeniden doğma olayı');
  assert.ok(pA.alive);
  assert.equal(pA.health, 60);
  assert.ok(pA.inv.count('flashlight') >= 1, 'yeniden doğan oyuncuya fener verilir');
  assert.ok(!isBlocked(session.W.levels[pA.lvl], session.doors, Math.floor(pA.x), Math.floor(pA.z)));
  assert.ok(Math.hypot(pA.x - pB.x, pA.z - pB.z) < 4, 'hayatta kalan arkadaşının yanında doğar');
  assert.equal(session.teamLives, 4, 'yeniden doğma ek hak harcamaz');
  // dört yönden en az birinde hareket edebilmeli (dirilme noktası bir duvarın dibinde olabilir)
  const start = { x: pA.x, z: pA.z };
  for (const [dx, dz] of [[0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]]) {
    for (let k = 0; k < 5; k++) {
      A.emit(EV.GAME_INPUT, { x: pA.x + dx, z: pA.z + dz, lvl: pA.lvl, yaw: 0, pitch: 0 });
      await sleep(80);
    }
    if (Math.hypot(pA.x - start.x, pA.z - start.z) > 0.2) break;
  }
  assert.ok(Math.hypot(pA.x - start.x, pA.z - start.z) > 0.2, 'dirilen oyuncu yeniden hareket edebilir');
  A.close();
  B.close();
});

test('eşzamanlı ölümler: haklar doğru düşer, hak bitince oyun bir kez kaybedilir', { timeout: 30000 }, async () => {
  const { bots, session } = await startRoom(['C1', 'C2', 'C3'], { noAI: true, teamLives: 2 });
  const ps = [...session.players.values()];
  // aynı tick içinde üç ölüm
  for (const p of ps) session.damagePlayer(p, 9999, null);
  assert.equal(session.teamLives, 0, 'hak 0 altına inmez');
  const over = await until(() => bots[0].last(EV.GAME_OVER));
  assert.equal(over.result, 'lose');
  assert.equal(over.teamLives, 0);
  await sleep(200);
  assert.equal(bots[1].events.filter(([e]) => e === EV.GAME_OVER).length, 1, 'oyun sonu bir kez gönderilir');
  const deaths = bots[1].ge(GE.PLAYER_DEAD);
  assert.equal(deaths.length, 2, 'hak bittikten sonra ölüm sayılmaz (oyun bitti)');
  assert.deepEqual(deaths.map((d) => d.lives), [1, 0]);
  for (const b of bots) b.close();
});

test('tek oyuncu ölünce hak varsa oyun sürer ve yeniden doğar', { timeout: 30000 }, async () => {
  const { bots: [A], session } = await startRoom(['Yalnız'], { noAI: true, respawnDelay: 1.5 });
  const p = [...session.players.values()][0];
  session.damagePlayer(p, 9999, null);
  assert.equal(session.over, false);
  await until(() => A.ge(GE.PLAYER_RESPAWN).length, 6000);
  assert.ok(p.alive);
  assert.equal(session.teamLives, 4);
  A.close();
});

test('tehdit aşamaları: başta yaratık yok, sonra seed takvimiyle tek tek ve adil noktalarda ortaya çıkar', { timeout: 60000 }, async () => {
  const { bots: [A], session } = await startRoom(['Kaşif'], {});
  const g = A.last(EV.GAME_START);
  assert.equal(g.dynamic.threat.phase, 0);
  assert.equal(g.dynamic.threat.name, 'Keşif');
  await sleep(300);
  assert.equal(session.creatures.length, 0, 'Keşif aşamasında hiçbir yaratık yok');
  assert.equal((A.last(EV.GAME_SNAPSHOT)?.c || []).length, 0);
  // 1. aşamada yaratıkların algısı düşüktür
  const baseHear = session.D.hearingMult;
  // zamanı ileri al: İlk Tehdit
  session.time = THREAT_PHASES[1].at - 0.2;
  const ph1 = await until(() => A.ge(GE.THREAT).find((d) => d.phase === 1));
  assert.equal(ph1.name, 'İlk Tehdit');
  assert.ok(session.threat.D.hearingMult < baseHear, 'erken aşamada duyma azaltılmış');
  assert.equal(session.threat.indoorAllowed, false, 'İlk Tehdit: binalara girmez');
  session.time = 300;
  await until(() => session.creatures.length >= 2);
  const types = session.creatures.map((c) => c.type).sort();
  assert.deepEqual(types, ['crawler', 'hollow'], 'ilk aşamada yalnızca hafif yaratıklar');
  assert.ok(!types.includes('warden'), 'ana canavar henüz yok');
  const p = [...session.players.values()][0];
  for (const c of session.creatures) if (c.lvl === p.lvl) assert.ok(Math.hypot(c.x - p.x, c.z - p.z) >= 25, 'oyuncunun dibinde doğmaz');
  // bina karosu 1. aşamada yasak
  const L0 = session.W.levels[0];
  const hollow = session.creatures.find((c) => c.type === 'hollow');
  let bTile = -1;
  for (let i = 0; i < L0.w * L0.h && bTile < 0; i++) if (L0.building[i] >= 0 && !L0.staticSolid(i % L0.w, Math.floor(i / L0.w))) bTile = i;
  assert.equal(hollow.passable(bTile, bTile % L0.w, Math.floor(bTile / L0.w)), false);
  // Artan Tehlike: Bekçi ve Hemşire gelir, binalara girebilir
  session.time = 470;
  await until(() => session.creatures.some((c) => c.type === 'warden') && session.creatures.some((c) => c.type === 'mannequin'));
  assert.equal(session.threat.phase, 2);
  assert.equal(session.threat.indoorAllowed, true);
  // Av: takviye ve daha keskin algı
  session.time = 690;
  await until(() => session.threat.phase === 3 && session.creatures.length >= 5, 6000);
  assert.equal(A.ge(GE.THREAT).filter((d) => d.phase === 3).length >= 1, true);
  assert.ok(session.threat.D.hearingMult > baseHear, 'Av aşamasında duyma artmış');
  assert.ok(session.creatures.filter((c) => c.type === 'crawler').length >= 2, 'takviye sürüngen');
  const snap = await until(() => A.last(EV.GAME_SNAPSHOT));
  assert.ok(snap.c.length >= 5, 'yaratıklar bütün oyunculara senkron');
  A.close();
});

test('tehdit takvimi ve doğma adayları seed ile deterministik, zorlukla yoğunlaşır', () => {
  const seed = 424242;
  const mk = (diff) => {
    const W = generateWorld(seed, diff);
    return new ThreatDirector({ seed, difficulty: diff, W, D: getDifficulty(diff), creatures: [], players: new Map() }, () => null);
  };
  const a = mk('normal');
  const b = mk('normal');
  assert.deepEqual(a.pending, b.pending);
  assert.deepEqual(generateWorld(seed, 'normal').threatSpawns, generateWorld(seed, 'normal').threatSpawns);
  const h = mk('hard');
  assert.ok(h.pending.length > a.pending.length, 'zor modda daha fazla yaratık');
  // her yaratık farklı zamanda gelir
  const times = a.pending.map((p) => p.at);
  assert.equal(new Set(times.map((t) => t.toFixed(2))).size, times.length);
  assert.ok(Math.min(...times) >= THREAT_PHASES[1].at, 'Keşif aşamasında yaratık gelmez');
  // zor modda aynı aşamada algı daha yüksek
  a.phase = h.phase = 1;
  a.setMods();
  h.setMods();
  assert.ok(h.D.hearingMult > a.D.hearingMult);
  void GAME;
});
