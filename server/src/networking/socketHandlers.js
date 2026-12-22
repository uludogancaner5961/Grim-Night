// Socket.io olay işleyicileri: kimlik, lobi, oyun, envanter, sesli sohbet sinyalleşmesi.
import crypto from 'node:crypto';
import { EV, GAME } from '@grim/shared';
import { cleanName, cleanCode, obj, RateLimiter } from './guards.js';
import { verifyAccessToken, supabaseEnabled, areFriends } from '../database/supabase.js';
import { GameSession } from '../game/GameSession.js';
import { ChatService } from '../chat/ChatService.js';
import { log } from '../config.js';

export function createNetworking(io, rooms, opts = {}) {
  const presence = new Map(); // userId -> Set(socketId)
  const debugAllowed = !!opts.debug;

  const broadcastRoom = (room) => {
    if (!room || !rooms.rooms.has(room.code)) return;
    io.to(room.code).emit(EV.ROOM_STATE, room.toJSON());
  };
  const chat = new ChatService(io);
  const identityOf = (id) => rooms.identityById(id);
  const SYSTEM_TEXT = {
    join: (n) => `${n} odaya katıldı.`,
    left: (n) => `${n} odadan ayrıldı.`,
    disconnect: (n) => `${n} bağlantısı koptu.`,
    reconnect: (n) => `${n} geri bağlandı.`,
  };
  const notify = (room, data) => {
    if (!rooms.rooms.has(room.code)) return;
    io.to(room.code).emit(EV.ROOM_NOTIFY, data);
    const t = SYSTEM_TEXT[data.kind];
    if (t) chat.system(room, t(data.name), identityOf);
  };

  setInterval(() => {
    rooms.sweep(Date.now(), GAME.LOBBY_RECONNECT_GRACE, GAME.RECONNECT_GRACE, (room, m) => {
      notify(room, { kind: 'left', name: m.name, reason: 'timeout' });
      broadcastRoom(room);
    });
  }, 5000).unref();

  io.on('connection', (socket) => {
    let identity = null;
    const rl = new RateLimiter();
    const ack = (fn, data) => typeof fn === 'function' && fn(data);
    const myRoom = () => (identity ? rooms.roomOf(identity.id) : null);
    const mySession = () => {
      const r = myRoom();
      return r && r.state === 'playing' ? r.session : null;
    };

    socket.on(EV.HELLO, async (raw, cb) => {
      if (!rl.allow('room')) return ack(cb, { ok: false, error: 'Çok hızlı.' });
      const msg = obj(raw);
      let auth = null;
      if (msg.token) auth = await verifyAccessToken(String(msg.token));
      identity = rooms.identify({
        resume: typeof msg.resume === 'string' ? msg.resume : null,
        name: cleanName(msg.name),
        userId: auth?.userId,
        username: auth?.username ? cleanName(auth.username) : null,
        skin: Number.isInteger(msg.skin) ? Math.max(0, Math.min(7, msg.skin)) : 0,
      });
      socket.data.pid = identity.id;
      if (identity.userId) {
        if (!presence.has(identity.userId)) presence.set(identity.userId, new Set());
        presence.get(identity.userId).add(socket.id);
      }
      ack(cb, { ok: true, id: identity.id, token: identity.token, name: identity.name, registered: !!identity.userId, supabase: supabaseEnabled(), muted: [...identity.muted] });
      // yeniden bağlanma: odadaysa geri ekle
      const room = myRoom();
      if (room) {
        const m = room.players.get(identity.id);
        if (m) {
          m.connected = true;
          m.socketId = socket.id;
          m.disconnectedAt = 0;
          socket.join(room.code);
          chat.sendHistory(room, m, identityOf);
          notify(room, { kind: 'reconnect', name: m.name });
          broadcastRoom(room);
          if (room.state === 'playing' && room.session) room.session.attach(identity.id);
        }
      }
    });

    const need = (cb) => {
      if (!identity) {
        ack(cb, { ok: false, error: 'Önce bağlantı kurulmalı.' });
        return false;
      }
      return true;
    };

    socket.on(EV.ROOM_CREATE, (raw, cb) => {
      if (!need(cb) || !rl.allow('room')) return;
      const msg = obj(raw);
      if (myRoom()) leave();
      const room = rooms.create(identity, socket.id);
      room.difficulty = msg.difficulty === 'hard' ? 'hard' : 'normal';
      if (debugAllowed && msg.debug) room.debug = obj(msg.debug);
      socket.join(room.code);
      ack(cb, { ok: true, room: room.toJSON() });
      broadcastRoom(room);
      log.info(`oda oluşturuldu ${room.code} (${identity.name})`);
    });

    socket.on(EV.ROOM_JOIN, (raw, cb) => {
      if (!need(cb) || !rl.allow('room')) return;
      const code = cleanCode(obj(raw).code);
      const res = rooms.join(code, identity, socket.id);
      if (res.error) return ack(cb, { ok: false, error: res.error });
      socket.join(res.room.code);
      ack(cb, { ok: true, room: res.room.toJSON() });
      chat.sendHistory(res.room, res.member, identityOf);
      notify(res.room, { kind: res.rejoined ? 'reconnect' : 'join', name: identity.name, id: identity.id });
      broadcastRoom(res.room);
      if (res.room.state === 'playing' && res.room.session) res.room.session.attach(identity.id);
    });

    function leave() {
      const room = myRoom();
      if (!room) return;
      rooms.leave(identity.id);
      socket.leave(room.code);
      notify(room, { kind: 'left', name: identity.name, id: identity.id });
      broadcastRoom(room);
    }
    socket.on(EV.ROOM_LEAVE, (_raw, cb) => {
      if (!need(cb)) return;
      leave();
      ack(cb, { ok: true });
    });

    socket.on(EV.ROOM_READY, (raw) => {
      const room = myRoom();
      if (!room || room.state !== 'lobby' || !rl.allow('room')) return;
      const m = room.players.get(identity.id);
      m.ready = !!obj(raw).ready;
      broadcastRoom(room);
    });

    socket.on(EV.ROOM_DIFFICULTY, (raw) => {
      const room = myRoom();
      if (!room || room.state !== 'lobby' || room.hostId !== identity.id) return;
      room.difficulty = obj(raw).difficulty === 'hard' ? 'hard' : 'normal';
      broadcastRoom(room);
    });

    socket.on(EV.ROOM_APPEARANCE, (raw) => {
      const room = myRoom();
      if (!room || room.state !== 'lobby') return;
      const skin = obj(raw).skin | 0;
      if (skin < 0 || skin > 7) return;
      room.players.get(identity.id).skin = skin;
      identity.skin = skin;
      broadcastRoom(room);
    });

    socket.on(EV.ROOM_START, (_raw, cb) => {
      const room = myRoom();
      if (!room) return ack(cb, { ok: false, error: 'Odada değilsin.' });
      if (room.hostId !== identity.id) return ack(cb, { ok: false, error: 'Oyunu yalnızca oda sahibi başlatabilir.' });
      if (room.state !== 'lobby') return ack(cb, { ok: false, error: 'Oyun zaten başladı.' });
      if (!room.allReady()) return ack(cb, { ok: false, error: 'Bütün oyuncular hazır olmalı.' });
      // hata ayıklama odalarında seed seçilebilir (yalnızca GRIM_DEBUG=1 sunucuda)
      const seed = Number.isInteger(room.debug?.seed) && room.debug.seed > 0 ? room.debug.seed : crypto.randomInt(1, 2 ** 31);
      let session;
      try {
        session = new GameSession(room, io, { seed, debug: room.debug || null });
      } catch (e) {
        log.error('oturum başlatılamadı', e);
        return ack(cb, { ok: false, error: 'Dünya oluşturulamadı.' });
      }
      if (room.debug) {
        if (room.debug.noAI) {
          session.creatures = [];
          session.threat.pending = [];
        }
        if (room.debug.god) for (const p of session.players.values()) p.maxHealth = p.health = 99999;
        session.debug = true;
      }
      room.session = session;
      room.state = 'playing';
      room.lastResult = null;
      session.onFinish = (summary) => {
        room.state = 'lobby';
        room.session = null;
        room.lastResult = summary;
        for (const m of room.players.values()) m.ready = false;
        setTimeout(() => broadcastRoom(room), 50);
      };
      for (const m of room.players.values()) session.attach(m.id);
      broadcastRoom(room);
      ack(cb, { ok: true });
      log.info(`oyun başladı ${room.code} (${room.players.size} oyuncu, ${room.difficulty})`);
    });

    socket.on(EV.ROOM_INVITE, async (raw, cb) => {
      if (!need(cb) || !rl.allow('room')) return;
      const room = myRoom();
      const target = String(obj(raw).userId || '');
      if (!room || !identity.userId) return ack(cb, { ok: false, error: 'Davet için giriş yapmış olmalısın.' });
      if (!(await areFriends(identity.userId, target))) return ack(cb, { ok: false, error: 'Yalnızca arkadaşlarını davet edebilirsin.' });
      const socks = presence.get(target);
      if (!socks || !socks.size) return ack(cb, { ok: false, error: 'Arkadaşın şu an çevrimdışı.' });
      for (const sid of socks) io.to(sid).emit(EV.INVITE_RECEIVED, { from: identity.name, code: room.code });
      ack(cb, { ok: true });
    });

    // ---------------- yazılı sohbet ----------------
    socket.on(EV.CHAT_SEND, (raw, cb) => {
      if (!need(cb)) return;
      if (!rl.allow('chat')) return ack(cb, { ok: false, error: 'Çok hızlı yazıyorsun. Biraz bekle.' });
      const res = chat.send(myRoom(), identity, obj(raw), identityOf);
      ack(cb, res.ok ? { ok: true, id: res.msg.id } : res);
    });

    socket.on(EV.CHAT_MUTE, (raw, cb) => {
      if (!need(cb) || !rl.allow('mute')) return;
      const msg = obj(raw);
      const target = String(msg.target || '');
      const room = myRoom();
      if (!target || target === identity.id) return ack(cb, { ok: false, error: 'Kendini susturamazsın.' });
      if (!room || !room.players.has(target)) return ack(cb, { ok: false, error: 'Bu oyuncu odanda değil.' });
      if (msg.muted) identity.muted.add(target);
      else identity.muted.delete(target);
      ack(cb, { ok: true, muted: [...identity.muted] });
    });

    socket.on(EV.PRESENCE, (raw, cb) => {
      const ids = Array.isArray(obj(raw).ids) ? obj(raw).ids.slice(0, 200).map(String) : [];
      ack(cb, { online: ids.filter((id) => presence.has(id) && presence.get(id).size > 0) });
    });

    // ---------------- oyun ----------------
    socket.on(EV.GAME_INPUT, (raw) => {
      if (!rl.allow('input')) return;
      const s = mySession();
      if (s) s.onInput(identity.id, obj(raw));
    });
    socket.on(EV.GAME_INTERACT, (raw) => {
      if (!rl.allow('interact')) return;
      const s = mySession();
      if (s) s.onInteract(identity.id, obj(raw));
    });
    socket.on(EV.GAME_HOLD, (raw) => {
      if (!rl.allow('interact')) return;
      const s = mySession();
      if (s) s.onHold(identity.id, obj(raw));
    });
    socket.on(EV.GAME_KEYPAD, (raw) => {
      if (!rl.allow('interact')) return;
      const s = mySession();
      if (s) s.onKeypad(identity.id, obj(raw));
    });
    socket.on(EV.GAME_SPECTATE, (raw) => {
      if (!rl.allow('inv')) return;
      const s = mySession();
      if (s) s.onSpectate(identity.id, obj(raw));
    });
    socket.on(EV.GAME_HINT, () => {
      if (!rl.allow('hint')) return;
      const s = mySession();
      if (s) s.onHint(identity.id);
    });
    socket.on(EV.INV_MOVE, (raw) => {
      if (!rl.allow('inv')) return;
      const s = mySession();
      if (s) s.onInvMove(identity.id, obj(raw));
    });
    socket.on(EV.INV_SELECT, (raw) => {
      if (!rl.allow('inv')) return;
      const s = mySession();
      if (s) s.onInvSelect(identity.id, obj(raw));
    });
    socket.on(EV.INV_USE, (raw) => {
      if (!rl.allow('inv')) return;
      const s = mySession();
      if (s) s.onInvUse(identity.id, obj(raw));
    });
    socket.on(EV.INV_DROP, (raw) => {
      if (!rl.allow('inv')) return;
      const s = mySession();
      if (s) s.onInvDrop(identity.id, obj(raw));
    });
    socket.on(EV.INV_GIVE, (raw) => {
      if (!rl.allow('inv')) return;
      const s = mySession();
      if (s) s.onInvGive(identity.id, obj(raw));
    });
    socket.on(EV.INV_CANCEL, () => {
      const s = mySession();
      if (s) s.onCancel(identity.id);
    });
    socket.on('debug:teleport', (raw) => {
      const s = mySession();
      if (!s || !s.debug) return;
      const p = s.players.get(identity.id);
      const m = obj(raw);
      p.lvl = m.lvl | 0;
      p.x = +m.x;
      p.z = +m.z;
      p.moveBudget = 0;
      s.correct(p);
    });

    // test: sahte yaratık saldırısı (jumpscare + hasar/ölüm). Yalnızca hata ayıklama oturumlarında.
    socket.on('debug:kill', (raw) => {
      const s = mySession();
      if (!s || !s.debug) return;
      const m = obj(raw);
      const p = s.players.get(String(m.pid || identity.id));
      if (!p || !p.alive) return;
      const type = ['warden', 'crawler', 'mannequin', 'hollow'].includes(m.creature) ? m.creature : 'warden';
      p.invulnT = 0;
      if (Number.isFinite(m.dmg) && m.dmg < p.health) p.maxHealth = Math.max(p.maxHealth, p.health);
      s.damagePlayer(p, Number.isFinite(m.dmg) ? m.dmg : 99999, { type, id: -1, x: p.x, z: p.z });
    });

    // ---------------- sesli sohbet sinyalleşmesi (WebRTC) ----------------
    socket.on(EV.VOICE_SIGNAL, (raw) => {
      if (!rl.allow('voice')) return;
      const room = myRoom();
      const msg = obj(raw);
      if (!room) return;
      const target = room.players.get(String(msg.to || ''));
      if (!target || !target.connected) return;
      io.to(target.socketId).emit(EV.VOICE_SIGNAL, { from: identity.id, data: msg.data });
    });

    socket.on('disconnect', () => {
      if (!identity) return;
      if (identity.userId && presence.has(identity.userId)) {
        presence.get(identity.userId).delete(socket.id);
        if (!presence.get(identity.userId).size) presence.delete(identity.userId);
      }
      const room = myRoom();
      if (!room) return;
      const m = room.players.get(identity.id);
      if (!m || m.socketId !== socket.id) return;
      m.connected = false;
      m.disconnectedAt = Date.now();
      if (room.session) room.session.detach(identity.id);
      notify(room, { kind: 'disconnect', name: m.name, id: m.id });
      broadcastRoom(room);
    });
  });

  return { presence };
}
