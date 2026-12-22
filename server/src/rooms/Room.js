// Tek bir oda: lobi durumu + (başladıysa) bağımsız bir oyun oturumu.
import { GAME } from '@grim/shared';

export class Room {
  constructor(code, host) {
    this.code = code;
    this.hostId = host.id;
    this.difficulty = 'normal';
    this.state = 'lobby'; // lobby | playing | ended
    this.players = new Map(); // id -> member
    this.session = null;
    this.createdAt = Date.now();
    this.lastResult = null;
  }

  get size() {
    return this.players.size;
  }

  isFull() {
    return this.players.size >= GAME.MAX_PLAYERS;
  }

  addMember(identity, socketId) {
    const used = new Set([...this.players.values()].map((p) => p.skin));
    let skin = identity.skin ?? 0;
    if (used.has(skin)) for (let k = 0; k < 8; k++) if (!used.has(k)) { skin = k; break; }
    const m = {
      id: identity.id,
      name: identity.name,
      userId: identity.userId || null,
      ready: false,
      skin,
      connected: true,
      socketId,
      disconnectedAt: 0,
      joinedAt: Date.now(),
    };
    this.players.set(m.id, m);
    return m;
  }

  removeMember(id) {
    this.players.delete(id);
    if (this.hostId === id) {
      const next = [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt)[0];
      this.hostId = next ? next.id : null;
    }
  }

  allReady() {
    for (const p of this.players.values()) {
      if (p.id === this.hostId) continue;
      if (!p.ready || !p.connected) return false;
    }
    return true;
  }

  toJSON() {
    return {
      code: this.code,
      hostId: this.hostId,
      difficulty: this.difficulty,
      state: this.state,
      max: GAME.MAX_PLAYERS,
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        ready: p.ready,
        skin: p.skin,
        connected: p.connected,
        host: p.id === this.hostId,
        registered: !!p.userId,
      })),
      lastResult: this.lastResult,
    };
  }
}
