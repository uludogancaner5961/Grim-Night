// Grafik / ses / kontrol ayarları. localStorage'da saklanır.
const KEY = 'grimnight.settings.v1';

export const PRESETS = {
  low: { renderScale: 0.6, shadows: 'off', lights: 3, effects: 'low', bloom: false, fogDetail: 0, treeDensity: 0.6, drawDistance: 45 },
  medium: { renderScale: 0.8, shadows: 'low', lights: 5, effects: 'medium', bloom: true, fogDetail: 1, treeDensity: 0.85, drawDistance: 60 },
  high: { renderScale: 1, shadows: 'medium', lights: 8, effects: 'high', bloom: true, fogDetail: 2, treeDensity: 1, drawDistance: 75 },
  ultra: { renderScale: 1, shadows: 'high', lights: 12, effects: 'ultra', bloom: true, fogDetail: 2, treeDensity: 1, drawDistance: 95 },
};

const DEFAULTS = {
  preset: 'medium',
  ...PRESETS.medium,
  fpsCap: 60,
  motionBlur: false,
  sensitivity: 1.0,
  invertY: false,
  fov: 72,
  master: 0.85,
  sfx: 0.9,
  ambience: 0.75,
  voice: 1.0,
  micEnabled: true,
  pushToTalk: false,
  micDevice: '',
  name: '',
  skin: 0,
  showFps: false,
  scareIntensity: 1,
  brightness: 1,
  reduceFlashes: false,
};

class SettingsStore {
  constructor() {
    this.listeners = new Set();
    this.v = { ...DEFAULTS };
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) Object.assign(this.v, JSON.parse(raw));
    } catch {
      /* localStorage yoksa varsayılanlar */
    }
    this.sanitize();
  }

  // Tarayıcıda kayıtlı eski ya da bozuk değerler oyunu bozmasın: sayılar geçerli aralığa sıkıştırılır,
  // türü yanlış olanlar varsayılana döner (ör. çok küçük bir görüş açısı kamerayı aşırı yakınlaştırırdı).
  sanitize() {
    const RANGES = {
      fov: [60, 95], sensitivity: [0.2, 3], renderScale: [0.5, 1], drawDistance: [35, 110], fpsCap: [0, 240],
      lights: [1, 12], treeDensity: [0.3, 1], master: [0, 1], sfx: [0, 1], ambience: [0, 1], voice: [0, 1.5],
      scareIntensity: [0, 1], brightness: [0.6, 1.6], skin: [0, 7], fogDetail: [0, 2],
    };
    for (const [k, [lo, hi]] of Object.entries(RANGES)) {
      const v = Number(this.v[k]);
      this.v[k] = Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : DEFAULTS[k];
    }
    for (const [k, d] of Object.entries(DEFAULTS)) if (typeof d === 'boolean' && typeof this.v[k] !== 'boolean') this.v[k] = d;
  }
  get(k) {
    return this.v[k];
  }
  set(k, val) {
    this.v[k] = val;
    if (k in PRESETS.low && k !== 'preset') this.v.preset = 'custom';
    this.save();
    this.emit(k);
  }
  applyPreset(name) {
    if (!PRESETS[name]) return;
    Object.assign(this.v, PRESETS[name], { preset: name });
    this.save();
    this.emit('preset');
  }
  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.v));
    } catch {
      /* yok say */
    }
  }
  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit(k) {
    for (const fn of this.listeners) fn(k, this.v);
  }
}

export const settings = new SettingsStore();
