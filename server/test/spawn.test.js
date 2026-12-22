// Doğma / takılma güvenliği: gerçek Socket.io istemcileri + sunucu oturumu.
// - iki oyuncu aynı anda başlar: hiçbiri bir şeyin içinde değildir, aralarında güvenli mesafe vardır, ileri yürüyebilirler
// - bir oyuncu bir engelin içinde kalırsa (geçersiz ışınlanma, kapı üstüne kapanma...) sunucu onu en yakın güvenli noktaya alır
// - kapı, eşiğinde duran oyuncunun üstüne kapanmaz
// - ev içinde ölen arkadaşın yanında yeniden doğan oyuncu duvara gömülmez
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { EV, GE, GAME, generateWorld, positionFree, isBlocked, lineOfSight } from '@grim/shared';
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
async function until(fn, ms = 8000, step = 40) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = fn();
    if (v) return v;
    await sleep(step);
  }
  return fn();
}
function bot(name) {
  const s = connect(`http://localhost:${srv.port}`, { transports: ['websocket'], forceNew: true, reconnection: false });
  s.events = [];
  s.onAny((ev, data) => s.events.push([ev, data]));
  s.call = (ev, data) => new Promise((res) => s.emit(ev, data, res));
  s.last = (ev) => [...s.events].reverse().find(([e]) => e === ev)?.[1];
  return s;
}
async function startRoom(names, debug) {
  const bots = names.map(bot);
  for (const [i, b] of bots.entries()) await b.call(EV.HELLO, { name: names[i] });
  const r = await bots[0].call(EV.ROOM_CREATE, { difficulty: 'normal', debug });
  for (const b of bots.slice(1)) assert.ok((await b.call(EV.ROOM_JOIN, { code: r.room.code })).ok);
  for (const b of bots.slice(1)) b.emit(EV.ROOM_READY, { ready: true });
  await sleep(150);
  const st = await bots[0].call(EV.ROOM_START, {});
  assert.ok(st.ok, st.error);
  await until(() => bots.every((b) => b.last(EV.GAME_START)));
  const room = srv.rooms.get(r.room.code);
  return { bots, session: room.session };
}
const close = (bots) => bots.forEach((b) => b.close());
const free = (s, p) => positionFree(s.W.levels[p.lvl], s.doors, p.x, p.z, GAME.PLAYER_RADIUS);
const FWD = { N: [0, 1], S: [0, -1], W: [1, 0], E: [-1, 0] };

// Kısa adımlarla ileri yürüt (istemcinin yaptığı gibi): sunucunun kabul ettiği konumu döndürür.
async function walk(s, b, p, dir, secs) {
  const steps = Math.round(secs / 0.066);
  for (let i = 0; i < steps; i++) {
    b.emit(EV.GAME_INPUT, { x: p.x + dir[0] * GAME.WALK_SPEED * 0.066, z: p.z + dir[1] * GAME.WALK_SPEED * 0.066, lvl: p.lvl, yaw: 0, pitch: 0 });
    await sleep(66);
  }
  return { x: p.x, z: p.z };
}

for (const seed of [2, 6, 17]) {
  test(`iki oyuncu başlangıcı (tohum ${seed}): kimse bir şeyin içinde değil, aralarında mesafe var, ileri yürüyebiliyorlar`, { timeout: 40000 }, async () => {
    const { bots, session } = await startRoom(['Ayla', 'Burak'], { noAI: true, seed });
    try {
      const ps = [...session.players.values()];
      assert.equal(ps.length, 2);
      for (const p of ps) {
        assert.equal(p.lvl, 0);
        assert.ok(free(session, p), `oyuncu (${p.x.toFixed(2)}, ${p.z.toFixed(2)}) bir engelin içinde`);
        assert.equal(session.W.levels[0].building[session.W.levels[0].i(Math.floor(p.x), Math.floor(p.z))], -1, 'dışarıda doğmalı');
      }
      assert.ok(Math.hypot(ps[0].x - ps[1].x, ps[0].z - ps[1].z) >= 1.2, 'oyuncular üst üste doğmamalı');
      // başlangıç bakış yönüne yürü: araba/duvar önünü kesmemeli
      const dir = FWD[session.W.spawn.side];
      const [A, B] = bots;
      const pa = session.players.get(A.last(EV.GAME_START).selfId);
      const pb = session.players.get(B.last(EV.GAME_START).selfId);
      const a0 = { x: pa.x, z: pa.z };
      const b0 = { x: pb.x, z: pb.z };
      await Promise.all([walk(session, A, pa, dir, 1.2), walk(session, B, pb, dir, 1.2)]);
      const da = Math.hypot(pa.x - a0.x, pa.z - a0.z);
      const db = Math.hypot(pb.x - b0.x, pb.z - b0.z);
      assert.ok(da > 2.5 && db > 2.5, `ileri yürüme engellendi: A ${da.toFixed(2)} m, B ${db.toFixed(2)} m`);
      assert.ok(free(session, pa) && free(session, pb));
    } finally {
      close(bots);
    }
  });
}

test('takılma bekçisi: duvarın içine düşen oyuncu en yakın güvenli noktaya alınır ve bilgilendirilir', { timeout: 30000 }, async () => {
  const { bots, session } = await startRoom(['Ayla'], { noAI: true, seed: 6 });
  const [A] = bots;
  try {
    const p = session.players.get(A.last(EV.GAME_START).selfId);
    const L = session.W.levels[0];
    // oyuncuya en yakın duvar/engel karosunu bul
    let wall = null;
    for (let R = 1; R < 40 && !wall; R++)
      for (let dz = -R; dz <= R && !wall; dz++)
        for (let dx = -R; dx <= R && !wall; dx++) {
          const tx = Math.floor(p.x) + dx;
          const tz = Math.floor(p.z) + dz;
          if (L.inb(tx, tz) && isBlocked(L, session.doors, tx, tz)) wall = { x: tx + 0.5, z: tz + 0.5 };
        }
    assert.ok(wall);
    const nCorr = A.events.filter(([e]) => e === EV.GAME_CORRECT).length;
    A.emit('debug:teleport', { lvl: 0, x: wall.x, z: wall.z });
    await until(() => p.x === wall.x && p.z === wall.z, 2000, 5);
    assert.ok(!free(session, p), 'test kurgusu: oyuncu şu an engelin içinde');
    await until(() => free(session, p), 4000);
    assert.ok(free(session, p), 'oyuncu güvenli noktaya alınmalı');
    assert.ok(Math.hypot(p.x - wall.x, p.z - wall.z) < 3, 'en yakın güvenli noktaya alınmalı');
    await until(() => A.events.filter(([e]) => e === EV.GAME_CORRECT).length >= nCorr + 2);
    const c = A.last(EV.GAME_CORRECT);
    assert.ok(Math.abs(c.x - p.x) < 1e-6 && Math.abs(c.z - p.z) < 1e-6, 'istemciye düzeltme gönderilmeli');
    assert.ok(A.events.some(([e, d]) => e === EV.GAME_EVENT && d.type === GE.TOAST && /güvenli bir noktaya/.test(d.text)));
    // duvara doğru yürümek takılma sayılmaz: serbest konumdaki oyuncu yerinden oynatılmaz
    const x0 = p.x;
    const z0 = p.z;
    await sleep(1200);
    assert.equal(p.x, x0);
    assert.equal(p.z, z0);
  } finally {
    close(bots);
  }
});

test('kapı, eşiğinde duran oyuncunun üstüne kapanmaz', { timeout: 30000 }, async () => {
  const { bots, session } = await startRoom(['Ayla'], { noAI: true, seed: 2 });
  const [A] = bots;
  try {
    const p = session.players.get(A.last(EV.GAME_START).selfId);
    const d = session.W.doors.find((o) => o.lvl === 0 && o.group < 0 && !session.doors[o.id].lock && !session.doors[o.id].hidden);
    assert.ok(d);
    session.setDoor(d.id, true, null);
    A.emit('debug:teleport', { lvl: 0, x: d.x + 0.5, z: d.z + 0.5 });
    await until(() => Math.floor(p.x) === d.x && Math.floor(p.z) === d.z, 2000, 5);
    assert.equal(session.setDoor(d.id, false, 'scare', { slam: true }), false);
    assert.equal(session.doors[d.id].open, true, 'kapı oyuncunun üstüne kapanmamalı');
    A.emit(EV.GAME_INTERACT, { kind: 'door', id: d.id });
    await sleep(250);
    assert.equal(session.doors[d.id].open, true);
    assert.ok(free(session, p));
  } finally {
    close(bots);
  }
});

test('ev içinde yeniden doğma: arkadaşın yanında, gövde duvara/eşyaya değmeden', { timeout: 40000 }, async () => {
  const { bots, session } = await startRoom(['Ayla', 'Burak'], { noAI: true, respawnDelay: 1, seed: 17 });
  const [A, B] = bots;
  try {
    const pa = session.players.get(A.last(EV.GAME_START).selfId);
    const pb = session.players.get(B.last(EV.GAME_START).selfId);
    const L = session.W.levels[0];
    // küçük bir evde, duvara bitişik serbest bir karo seç (en zor durum)
    const rooms = session.W.rooms.filter((r) => r.lvl === 0 && (r.x1 - r.x0) * (r.z1 - r.z0) <= 30);
    let spot = null;
    for (const r of rooms) {
      for (let z = r.z0; z <= r.z1 && !spot; z++)
        for (let x = r.x0; x <= r.x1 && !spot; x++) {
          if (!positionFree(L, session.doors, x + 0.5, z + 0.5, GAME.PLAYER_RADIUS)) continue;
          if (L.door[L.i(x, z)] >= 0) continue;
          const nextToWall = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => isBlocked(L, session.doors, x + dx, z + dz));
          if (nextToWall) spot = { x: x + 0.5, z: z + 0.5 };
        }
      if (spot) break;
    }
    assert.ok(spot, 'test için ev içi nokta bulunamadı');
    B.emit('debug:teleport', { lvl: 0, x: spot.x, z: spot.z });
    await until(() => pb.x === spot.x && pb.z === spot.z, 2000, 5);
    A.emit('debug:kill', { creature: 'crawler' });
    await until(() => !pa.alive);
    await until(() => pa.alive, 8000);
    assert.ok(pa.alive, 'yeniden doğmalı');
    assert.ok(free(session, pa), `yeniden doğma noktası (${pa.x}, ${pa.z}) bir engelin içinde`);
    assert.ok(Math.hypot(pa.x - pb.x, pa.z - pb.z) < 4, 'arkadaşın yanında doğmalı');
    assert.ok(Math.hypot(pa.x - pb.x, pa.z - pb.z) >= 0.9, 'arkadaşın içinde doğmamalı');
    assert.ok(lineOfSight(L, session.doors, pb.x, pb.z, pa.x, pa.z), 'duvarın arkasına değil');
    // yeniden doğan oyuncu hareket edebilmeli (her yöne değil; açık bir yöne)
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let best = 0;
    for (const dir of dirs) {
      const x0 = pa.x;
      const z0 = pa.z;
      pa.lastMoveT = session.time; // önceki yönün bütçesi taşınmasın
      await walk(session, A, pa, dir, 0.4);
      best = Math.max(best, Math.hypot(pa.x - x0, pa.z - z0));
    }
    assert.ok(best > 0.5, `yeniden doğan oyuncu hareket edemiyor (${best.toFixed(2)} m)`);
  } finally {
    close(bots);
  }
});
