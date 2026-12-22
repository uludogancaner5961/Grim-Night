// Yazılı sohbet testi: gerçek Socket.io istemcileriyle oda kapsamı, temizleme, hız sınırı, susturma, geçmiş,
// hızlı mesajlar (konumlu) ve ölü oyuncu kanalı.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { EV, CHAT } from '@grim/shared';
import { startServer } from '../src/index.js';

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
  s.msgs = [];
  s.histories = [];
  s.on(EV.CHAT_MSG, (m) => s.msgs.push(m));
  s.on(EV.CHAT_HISTORY, (h) => s.histories.push(h.messages));
  s.call = (ev, data) => new Promise((res) => s.emit(ev, data, res));
  s.hello = (extra = {}) => s.call(EV.HELLO, { name, ...extra });
  return s;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const said = (s, text) => s.msgs.some((m) => m.text === text);

test('sohbet: yalnızca aynı oda, temizleme, sınırlar, susturma, geçmiş', async () => {
  const a = bot('Ayla');
  const b = bot('Burak');
  const c = bot('Cem');
  const hellos = [];
  for (const s of [a, b, c]) {
    const h = await s.hello();
    assert.ok(h.ok);
    hellos.push(h);
  }
  // odada değilken mesaj gönderilemez
  const no = await a.call(EV.CHAT_SEND, { text: 'kimse yok mu' });
  assert.equal(no.ok, false);

  const r1 = await a.call(EV.ROOM_CREATE, {});
  const r2 = await c.call(EV.ROOM_CREATE, {});
  assert.ok(r1.ok && r2.ok);
  assert.ok((await a.call(EV.CHAT_SEND, { text: 'Burak gelmeden önceki mesaj' })).ok);
  const j = await b.call(EV.ROOM_JOIN, { code: r1.room.code });
  assert.ok(j.ok);
  await sleep(150);
  // geç katılan oyuncu oda geçmişini alır
  assert.ok(b.histories.length >= 1);
  assert.ok(b.histories[0].some((m) => m.text === 'Burak gelmeden önceki mesaj'));
  // katılma sistem satırı herkese gider
  assert.ok(a.msgs.some((m) => m.kind === 'system' && m.text.includes('Burak')));

  // oda kapsamı
  assert.ok((await a.call(EV.CHAT_SEND, { text: 'merhaba oda' })).ok);
  assert.ok((await c.call(EV.CHAT_SEND, { text: 'başka oda' })).ok);
  await sleep(150);
  assert.ok(said(b, 'merhaba oda'));
  assert.ok(said(a, 'merhaba oda'), 'gönderen kendi mesajını da alır');
  assert.ok(!said(c, 'merhaba oda'), 'başka odadaki oyuncu mesajı görmemeli');
  assert.ok(!said(a, 'başka oda') && !said(b, 'başka oda'));
  const m = b.msgs.find((x) => x.text === 'merhaba oda');
  assert.equal(m.name, 'Ayla');
  assert.equal(m.from, r1.room.hostId);
  assert.equal(m.scope, 'lobby');

  // temizleme ve sınırlar
  assert.equal((await a.call(EV.CHAT_SEND, { text: '   \n\t ' })).ok, false);
  await sleep(1300);
  assert.ok((await a.call(EV.CHAT_SEND, { text: '  çok\n\nsatırlı \u0007 mesaj  ' })).ok);
  assert.ok((await a.call(EV.CHAT_SEND, { text: 'x'.repeat(500) })).ok);
  await sleep(150);
  assert.ok(said(b, 'çok satırlı mesaj'));
  assert.ok(b.msgs.some((x) => x.text === 'x'.repeat(CHAT.MAX_LEN)));
  const bad = await a.call(EV.CHAT_SEND, { quick: 'yok_boyle' });
  assert.equal(bad.ok, false);

  // hız sınırı: ard arda çok mesaj
  let refused = 0;
  for (let i = 0; i < 12; i++) if (!(await a.call(EV.CHAT_SEND, { text: 'spam ' + i })).ok) refused++;
  assert.ok(refused > 0, 'hız sınırı bazı mesajları reddetmeli');

  // susturma (sunucuda uygulanır)
  await sleep(2500);
  assert.equal((await b.call(EV.CHAT_MUTE, { target: j.room.players.find((p) => p.name === 'Burak').id, muted: true })).ok, false, 'kendini susturamaz');
  assert.equal((await b.call(EV.CHAT_MUTE, { target: r2.room.hostId, muted: true })).ok, false, 'başka odadakini susturamaz');
  const mu = await b.call(EV.CHAT_MUTE, { target: r1.room.hostId, muted: true });
  assert.ok(mu.ok && mu.muted.includes(r1.room.hostId));
  assert.ok((await a.call(EV.CHAT_SEND, { text: 'susturulmuş mesaj' })).ok);
  await sleep(150);
  assert.ok(!said(b, 'susturulmuş mesaj'));
  assert.ok(said(a, 'susturulmuş mesaj'));
  await b.call(EV.CHAT_MUTE, { target: r1.room.hostId, muted: false });
  assert.ok((await a.call(EV.CHAT_SEND, { text: 'susturma kalktı' })).ok);
  await sleep(150);
  assert.ok(said(b, 'susturma kalktı'));
  // susturma listesi yeniden bağlanmada korunur (oturum jetonuyla yeni bağlantı)
  await b.call(EV.CHAT_MUTE, { target: r1.room.hostId, muted: true });
  b.close();
  const b2 = bot('Burak');
  const again = await b2.hello({ resume: hellos[1].token });
  assert.equal(again.id, hellos[1].id);
  assert.ok(again.muted.includes(r1.room.hostId));
  await sleep(150);
  assert.ok(b2.histories.length >= 1, 'geri bağlanan oyuncu sohbet geçmişini alır');
  await sleep(1500); // hız sınırı kotası dolsun
  assert.ok((await a.call(EV.CHAT_SEND, { text: 'yeniden bağlanınca' })).ok);
  await sleep(150);
  assert.ok(!said(b2, 'yeniden bağlanınca'), 'susturma yeniden bağlanınca da geçerli');
  for (const s of [a, b2, c]) s.close();
});

test('sohbet oyunda: hızlı mesaj konumu, ölü oyuncu kanalı', async () => {
  const a = bot('Deniz');
  const b = bot('Ece');
  const c = bot('Fikret');
  for (const s of [a, b, c]) await s.hello();
  const r = await a.call(EV.ROOM_CREATE, { debug: { noAI: true } });
  await b.call(EV.ROOM_JOIN, { code: r.room.code });
  await c.call(EV.ROOM_JOIN, { code: r.room.code });
  b.emit(EV.ROOM_READY, { ready: true });
  c.emit(EV.ROOM_READY, { ready: true });
  await sleep(200);
  const st = await a.call(EV.ROOM_START, {});
  assert.ok(st.ok, st.error);
  await sleep(300);
  const room = srv.rooms.get(r.room.code);
  const session = room.session;
  const pa = session.players.get(r.room.hostId);

  // hızlı mesaj: gönderenin konumunu taşır
  const q = await a.call(EV.CHAT_SEND, { quick: 'monster' });
  assert.ok(q.ok, q.error);
  await sleep(150);
  const qm = b.msgs.find((m) => m.kind === 'quick');
  assert.equal(qm.text, 'Canavar burada!');
  assert.equal(qm.scope, 'game');
  assert.equal(qm.pos.lvl, pa.lvl);
  assert.ok(Math.abs(qm.pos.x - pa.x) < 0.2 && Math.abs(qm.pos.z - pa.z) < 0.2);

  // ölü oyuncunun mesajı yalnızca ölülere gider
  const pc = [...session.players.values()].find((p) => p.name === 'Fikret');
  const pb = [...session.players.values()].find((p) => p.name === 'Ece');
  session.killPlayer(pc, 'test');
  await sleep(100);
  assert.ok((await c.call(EV.CHAT_SEND, { text: 'ben öldüm' })).ok);
  assert.equal((await c.call(EV.CHAT_SEND, { quick: 'help' })).ok, false, 'ölüler hızlı mesaj gönderemez');
  await sleep(150);
  assert.ok(!said(a, 'ben öldüm') && !said(b, 'ben öldüm'), 'canlılar ölünün mesajını görmemeli');
  session.killPlayer(pb, 'test');
  assert.ok((await c.call(EV.CHAT_SEND, { text: 'bekliyorum' })).ok);
  await sleep(150);
  assert.ok(said(b, 'bekliyorum'), 'ölü oyuncu diğer ölünün mesajını görür');
  // canlının mesajı herkese gider
  assert.ok((await a.call(EV.CHAT_SEND, { text: 'hala buradayım' })).ok);
  await sleep(150);
  assert.ok(said(b, 'hala buradayım') && said(c, 'hala buradayım'));
  void pa;
  for (const s of [a, b, c]) s.close();
});
