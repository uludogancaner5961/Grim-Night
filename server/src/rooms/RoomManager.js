// Odaları ve oyuncu kimliklerini (yeniden bağlanma jetonlarıyla) yönetir.
import crypto from 'node:crypto';
import { Room } from './Room.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomManager {
  constructor() {
    this.rooms = new Map(); // code -> Room
    this.identities = new Map(); // sessionToken -> identity
    this.byPlayer = new Map(); // playerId -> roomCode
    this.byId = new Map(); // playerId -> identity (susturma listesi vb. için)
  }

  identityById(id) {
    return this.byId.get(id) || null;
  }

  newCode() {
    for (;;) {
      let c = '';
      for (let i = 0; i < 6; i++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
      if (!this.rooms.has(c)) return c;
    }
  }

  // Kimlik: oturum jetonu bağlantılar arasında saklanır (yeniden bağlanma için)
  identify({ resume, name, userId, username, skin }) {
    if (resume && this.identities.has(resume)) {
      const id = this.identities.get(resume);
      if (userId) {
        id.userId = userId;
        id.name = username || id.name;
      } else if (name && !id.userId) id.name = name;
      id.lastSeen = Date.now();
      return id;
    }
    const identity = {
      id: 'p_' + crypto.randomBytes(5).toString('hex'),
      token: crypto.randomBytes(18).toString('base64url'),
      name: (username || name || 'Oyuncu').slice(0, 18),
      userId: userId || null,
      skin: Number.isInteger(skin) ? skin : 0,
      lastSeen: Date.now(),
      muted: new Set(),
    };
    this.identities.set(identity.token, identity);
    this.byId.set(identity.id, identity);
    return identity;
  }

  create(identity, socketId) {
    const room = new Room(this.newCode(), identity);
    room.addMember(identity, socketId);
    this.rooms.set(room.code, room);
    this.byPlayer.set(identity.id, room.code);
    return room;
  }

  get(code) {
    return this.rooms.get(String(code || '').toUpperCase().trim());
  }

  roomOf(playerId) {
    const code = this.byPlayer.get(playerId);
    return code ? this.rooms.get(code) : null;
  }

  join(code, identity, socketId) {
    const room = this.get(code);
    if (!room) return { error: 'Oda bulunamadı. Kodu kontrol et.' };
    const existing = room.players.get(identity.id);
    if (existing) {
      existing.connected = true;
      existing.socketId = socketId;
      existing.disconnectedAt = 0;
      return { room, member: existing, rejoined: true };
    }
    if (room.state !== 'lobby') return { error: 'Bu odada oyun zaten başladı.' };
    if (room.isFull()) return { error: 'Oda dolu (8/8).' };
    const prev = this.roomOf(identity.id);
    if (prev && prev !== room) this.leave(identity.id);
    const member = room.addMember(identity, socketId);
    this.byPlayer.set(identity.id, room.code);
    return { room, member, rejoined: false };
  }

  leave(playerId) {
    const room = this.roomOf(playerId);
    if (!room) return null;
    room.removeMember(playerId);
    this.byPlayer.delete(playerId);
    if (room.session) room.session.removePlayer(playerId, 'left');
    if (room.players.size === 0) this.destroy(room);
    return room;
  }

  destroy(room) {
    if (room.session) room.session.stop();
    for (const id of room.players.keys()) this.byPlayer.delete(id);
    this.rooms.delete(room.code);
  }

  // Bağlantısı kopmuş oyuncuların süresi dolunca odadan çıkarılması
  sweep(now, lobbyGrace, gameGrace, onRemoved) {
    for (const room of [...this.rooms.values()]) {
      for (const m of [...room.players.values()]) {
        if (m.connected) continue;
        const grace = room.state === 'playing' ? gameGrace : lobbyGrace;
        if (now - m.disconnectedAt > grace * 1000) {
          this.leave(m.id);
          onRemoved(room, m);
        }
      }
    }
    // eski kimlikleri temizle
    for (const [tok, id] of this.identities) {
      if (now - id.lastSeen > 6 * 3600 * 1000 && !this.byPlayer.has(id.id)) {
        this.identities.delete(tok);
        this.byId.delete(id.id);
      }
    }
  }
}
