// Socket.io istemcisi: kimlik (Supabase jetonu veya misafir), otomatik yeniden bağlanma ve oturum sürdürme.
import { io } from 'socket.io-client';
import { EV } from '@grim/shared';
import { settings } from '../core/Settings.js';

const TOKEN_KEY = 'grimnight.session';

export class Net {
  constructor() {
    this.socket = null;
    this.handlers = new Map();
    this.identity = null;
    this.connected = false;
    this.getAuthToken = async () => null;
  }

  connect() {
    if (this.socket) return Promise.resolve(this.identity);
    this.socket = io({ transports: ['websocket', 'polling'], reconnection: true, reconnectionDelay: 800, reconnectionDelayMax: 4000 });
    this.socket.onAny((ev, data) => {
      const hs = this.handlers.get(ev);
      if (hs) for (const h of hs) h(data);
    });
    return new Promise((resolve) => {
      let first = true;
      this.socket.on('connect', async () => {
        this.connected = true;
        const id = await this.hello();
        this.emitLocal('net:status', { connected: true, reconnected: !first });
        if (first) {
          first = false;
          resolve(id);
        }
      });
      this.socket.on('disconnect', (reason) => {
        this.connected = false;
        this.emitLocal('net:status', { connected: false, reason });
      });
      this.socket.on('connect_error', () => this.emitLocal('net:status', { connected: false, error: true }));
    });
  }

  async hello() {
    let token = null;
    try {
      token = await this.getAuthToken();
    } catch {
      token = null;
    }
    const resume = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
    const res = await this.call(EV.HELLO, { name: settings.get('name') || '', token, resume, skin: settings.get('skin') });
    if (res && res.ok) {
      this.identity = res;
      sessionStorage.setItem(TOKEN_KEY, res.token);
      localStorage.setItem(TOKEN_KEY, res.token);
    }
    return res;
  }

  on(ev, fn) {
    if (!this.handlers.has(ev)) this.handlers.set(ev, new Set());
    this.handlers.get(ev).add(fn);
    return () => this.handlers.get(ev)?.delete(fn);
  }

  emitLocal(ev, data) {
    const hs = this.handlers.get(ev);
    if (hs) for (const h of hs) h(data);
  }

  emit(ev, data) {
    if (this.socket && this.connected) this.socket.emit(ev, data);
  }

  call(ev, data, timeout = 8000) {
    return new Promise((resolve) => {
      if (!this.socket) return resolve({ ok: false, error: 'Bağlantı yok' });
      const t = setTimeout(() => resolve({ ok: false, error: 'Sunucu yanıt vermedi' }), timeout);
      this.socket.emit(ev, data, (res) => {
        clearTimeout(t);
        resolve(res);
      });
    });
  }

  get id() {
    return this.identity?.id;
  }
}

export const net = new Net();
