// Deterministik, motor bağımsız (yalnızca tamsayı ve temel aritmetik) rastgele sayı üreteci.
// Sunucu ve bütün istemciler aynı seed ile birebir aynı dünyayı üretir.

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function hash2(x, z, seed) {
  let h = (seed ^ Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h;
}

export class RNG {
  constructor(seed) {
    this.s = (seed >>> 0) || 0x9e3779b9;
  }
  nextU32() {
    // mulberry32
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
  next() {
    return this.nextU32() / 4294967296;
  }
  int(a, b) {
    // [a, b] dahil
    return a + (this.nextU32() % (b - a + 1));
  }
  float(a, b) {
    return a + this.next() * (b - a);
  }
  chance(p) {
    return this.next() < p;
  }
  pick(arr) {
    return arr[this.nextU32() % arr.length];
  }
  weighted(arr, weightFn) {
    let total = 0;
    for (const a of arr) total += weightFn(a);
    let r = this.next() * total;
    for (const a of arr) {
      r -= weightFn(a);
      if (r <= 0) return a;
    }
    return arr[arr.length - 1];
  }
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.nextU32() % (i + 1);
      const t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    }
    return arr;
  }
  fork(label) {
    return new RNG((this.s ^ hashString(label)) >>> 0);
  }
}

// Değer gürültüsü (yalnızca + - * / kullanır, bütün JS motorlarında aynı sonucu verir)
export function valueNoise(x, z, seed) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(xi, zi, seed) / 4294967296;
  const b = hash2(xi + 1, zi, seed) / 4294967296;
  const c = hash2(xi, zi + 1, seed) / 4294967296;
  const d = hash2(xi + 1, zi + 1, seed) / 4294967296;
  const ab = a + (b - a) * sx;
  const cd = c + (d - c) * sx;
  return ab + (cd - ab) * sz;
}

export function fbm(x, z, seed, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(x * freq, z * freq, seed + o * 1013) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

export function randomSeed() {
  return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
}
