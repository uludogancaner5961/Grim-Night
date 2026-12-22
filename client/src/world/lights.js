// Işık havuzu: sahnedeki ışık sayısı sabit kalır (shader yeniden derlenmez); en yakın/en önemli kaynaklara atanır.
import * as THREE from 'three';

export class LightPool {
  constructor(scene, count) {
    this.lights = [];
    for (let i = 0; i < 12; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 2);
      l.visible = i < count;
      scene.add(l);
      this.lights.push(l);
    }
    this.count = count;
    this.sources = new Set();
    this.timer = 0;
    this.assigned = [];
  }

  setCount(n) {
    this.count = Math.max(1, Math.min(12, n));
    // Görünürlüğü değiştirmek yerine yoğunluğu sıfırla: ışık sayısı sabit kalır
    this.lights.forEach((l, i) => {
      if (i >= this.count) l.intensity = 0;
    });
  }

  add(src) {
    this.sources.add(src);
    return src;
  }
  remove(src) {
    this.sources.delete(src);
  }

  // src: { x, y, z, lvl, color, intensity, distance, active():bool, factor(t):number, priority }
  update(dt, t, cam, lvl, levelY) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.15;
      const cands = [];
      for (const s of this.sources) {
        if (s.lvl !== lvl || !s.active()) continue;
        const dx = s.x - cam.x;
        const dz = s.z - cam.z;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d > 38) continue;
        cands.push({ s, score: d - (s.priority || 0) * 6 - s.intensity * 0.3 });
      }
      cands.sort((a, b) => a.score - b.score);
      this.assigned = cands.slice(0, this.count).map((c) => c.s);
    }
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i];
      const s = i < this.count ? this.assigned[i] : null;
      if (!s || !s.active()) {
        l.intensity = 0;
        continue;
      }
      l.position.set(s.x, s.y + levelY, s.z);
      l.color.setHex(s.color);
      l.distance = s.distance;
      l.intensity = s.intensity * (s.factor ? s.factor(t) : 1);
    }
  }
}

// Titreme fonksiyonları
export function flickerFn(seed, strength = 1) {
  return (t) => {
    const a = Math.sin(t * 13.1 + seed) * Math.sin(t * 7.3 + seed * 2.1);
    const b = Math.sin(t * 31.7 + seed * 3.3);
    let v = 0.85 + a * 0.12 * strength + b * 0.05 * strength;
    // ara sıra kısa sönme
    if (Math.sin(t * 0.7 + seed) > 0.985 - strength * 0.01) v *= 0.1;
    return Math.max(0, v);
  };
}

export function fireFn(seed) {
  return (t) => 0.8 + Math.sin(t * 9 + seed) * 0.1 + Math.sin(t * 23 + seed * 1.7) * 0.08 + Math.sin(t * 3 + seed) * 0.05;
}
