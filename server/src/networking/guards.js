// Girdi temizleme ve basit hız sınırlama (token bucket)
export function cleanName(v) {
  const s = String(v ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
  return s.length >= 2 ? s : 'Oyuncu' + Math.floor(Math.random() * 900 + 100);
}

export function cleanCode(v) {
  return String(v ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function obj(v) {
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

const LIMITS = {
  input: [40, 40],
  interact: [12, 8],
  inv: [20, 10],
  voice: [80, 60],
  room: [10, 3],
  hint: [4, 1],
  chat: [5, 0.8],
  mute: [10, 4],
  misc: [20, 10],
};

export class RateLimiter {
  constructor() {
    this.b = new Map();
  }
  allow(cat) {
    const [cap, rate] = LIMITS[cat] || LIMITS.misc;
    const now = Date.now() / 1000;
    let e = this.b.get(cat);
    if (!e) {
      e = { t: cap, at: now };
      this.b.set(cat, e);
    }
    e.t = Math.min(cap, e.t + (now - e.at) * rate);
    e.at = now;
    if (e.t < 1) return false;
    e.t -= 1;
    return true;
  }
}
