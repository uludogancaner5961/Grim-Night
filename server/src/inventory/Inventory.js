// Sunucu otoriter envanter: 5 hızlı yuva + 10 çanta yuvası, istiflenebilir eşyalar.
import { ITEMS, GAME } from '@grim/shared';

export const SLOT_COUNT = GAME.INVENTORY_QUICK + GAME.INVENTORY_BAG;

export class Inventory {
  constructor() {
    this.slots = new Array(SLOT_COUNT).fill(null);
  }

  static makeStack(type, count = 1, data = null) {
    const def = ITEMS[type];
    const s = { type, count, data: data || null };
    if (def.charges) s.charges = data?.charges ?? def.charges;
    return s;
  }

  canStack(slot, type, data) {
    if (!slot || slot.type !== type) return false;
    const def = ITEMS[type];
    if (slot.count >= def.stack) return false;
    if (data || slot.data) return false; // veri taşıyan eşyalar (not, günlük) istiflenmez
    return true;
  }

  // Eşyayı ekle. Önce mevcut yığınlar, sonra hızlı yuvalar, sonra çanta. Başarıda yuva indeksi döner.
  add(type, data = null, count = 1) {
    if (!ITEMS[type]) return -1;
    let remaining = count;
    let lastSlot = -1;
    for (let i = 0; i < SLOT_COUNT && remaining > 0; i++) {
      const s = this.slots[i];
      if (this.canStack(s, type, data)) {
        const room = ITEMS[type].stack - s.count;
        const n = Math.min(room, remaining);
        s.count += n;
        remaining -= n;
        lastSlot = i;
      }
    }
    while (remaining > 0) {
      const empty = this.slots.indexOf(null);
      if (empty < 0) break;
      const n = Math.min(ITEMS[type].stack, remaining);
      this.slots[empty] = Inventory.makeStack(type, n, data);
      remaining -= n;
      lastSlot = empty;
    }
    if (remaining === count) return -1;
    return remaining > 0 ? -2 : lastSlot;
  }

  hasSpaceFor(type, data = null) {
    if (this.slots.some((s) => this.canStack(s, type, data))) return true;
    return this.slots.includes(null);
  }

  capacityFor(type, data = null) {
    const def = ITEMS[type];
    if (!def) return 0;
    let cap = 0;
    for (const s of this.slots) {
      if (!s) cap += def.stack;
      else if (this.canStack(s, type, data)) cap += def.stack - s.count;
    }
    return cap;
  }

  count(type) {
    let n = 0;
    for (const s of this.slots) if (s && s.type === type) n += s.count;
    return n;
  }

  has(type, n = 1) {
    return this.count(type) >= n;
  }

  find(type) {
    return this.slots.findIndex((s) => s && s.type === type);
  }

  // Belirli türden n adet tüket
  consume(type, n = 1) {
    let left = n;
    for (let i = SLOT_COUNT - 1; i >= 0 && left > 0; i--) {
      const s = this.slots[i];
      if (!s || s.type !== type) continue;
      const k = Math.min(s.count, left);
      s.count -= k;
      left -= k;
      if (s.count <= 0) this.slots[i] = null;
    }
    return n - left;
  }

  takeFromSlot(i, n = 1) {
    const s = this.slots[i];
    if (!s) return null;
    const k = Math.min(n, s.count);
    const out = { type: s.type, count: k, data: s.data, charges: s.charges };
    s.count -= k;
    if (s.count <= 0) this.slots[i] = null;
    return out;
  }

  // Sürükle-bırak: taşı / birleştir / yer değiştir
  move(from, to) {
    if (from === to || from < 0 || to < 0 || from >= SLOT_COUNT || to >= SLOT_COUNT) return false;
    const a = this.slots[from];
    const b = this.slots[to];
    if (!a) return false;
    if (b && this.canStack(b, a.type, a.data) && !a.data) {
      const room = ITEMS[a.type].stack - b.count;
      const n = Math.min(room, a.count);
      b.count += n;
      a.count -= n;
      if (a.count <= 0) this.slots[from] = null;
      return true;
    }
    this.slots[from] = b;
    this.slots[to] = a;
    return true;
  }

  // Bir yığını ikiye böl
  split(from, to) {
    const a = this.slots[from];
    if (!a || a.count < 2 || this.slots[to]) return false;
    const half = Math.floor(a.count / 2);
    a.count -= half;
    this.slots[to] = { ...a, count: half };
    return true;
  }

  all() {
    return this.slots.filter(Boolean);
  }

  clear() {
    const out = this.all();
    this.slots.fill(null);
    return out;
  }

  toJSON() {
    return this.slots.map((s) => (s ? { type: s.type, count: s.count, data: s.data, charges: s.charges } : null));
  }
}
