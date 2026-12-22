// Tehdit yöneticisi: oyunun aşamalarını (Keşif, İlk Tehdit, Artan Tehlike, Av) sunucuda yönetir.
//
// - Yaratıklar oyun başında uykudadır ve seed tabanlı bir takvime göre tek tek ortaya çıkar.
// - Ortaya çıkış noktaları dünya üretiminde seed ile belirlenen adaylardır. O an bir oyuncuya 25 m'den yakın
//   ya da 45 m içinde görüş hattındaki adaylar atlanır (oyuncunun burnunun dibinde canavar belirmez).
// - Yaratıkların zorluk değerleri (duyma, görme, hız, takip hafızası, arama süresi, saklanma yeri kontrolü,
//   kovalama eşikleri, ses yeri tahmin hatası, binalara girme) aşamaya göre ayarlanır.
// - Keşif aşamasında canavar görünmez ama varlığı uzaktan gelen seslerle hissettirilir; bu sesler yaratık
//   yapay zekâsına gürültü olarak gitmez.
import { THREAT_PHASES, PHASE_MODS, HARD_SHIFT, SPAWN_PLAN, phaseAt, GE, lineOfSight } from '@grim/shared';
import { log } from '../config.js';

const FAR_SOUNDS = {
  0: ['warden_step', 'wood_creak', 'knock', 'metal_groan', 'warden_breath', 'distant_scream'],
  1: ['warden_step', 'metal_groan', 'warden_breath', 'wood_creak'],
  2: ['warden_breath', 'metal_groan'],
  3: [],
};

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Bir aşamanın çarpanları (zor modda bir sonraki aşamaya doğru kaydırılır)
export function phaseMods(phase, difficulty) {
  const a = PHASE_MODS[phase];
  if (difficulty !== 'hard') return a;
  const b = PHASE_MODS[Math.min(3, phase + 1)];
  const out = {};
  for (const k of Object.keys(a)) out[k] = typeof a[k] === 'number' ? lerp(a[k], b[k], phase === 3 ? 0 : HARD_SHIFT) : a[k] || (phase >= 1 && b[k]);
  if (phase === 3) {
    out.hear = a.hear * 1.08;
    out.speed = a.speed * 1.03;
  }
  return out;
}

export class ThreatDirector {
  constructor(session, makeCreature) {
    this.s = session;
    this.make = makeCreature;
    this.phase = 0;
    this.diff = session.difficulty;
    this.setMods();
    // seed tabanlı takvim
    const rng = mulberry(session.seed ^ 0x7417);
    const plan = SPAWN_PLAN[this.diff] || SPAWN_PLAN.normal;
    const W = session.W;
    // dünya üretimindeki yaratıklar türe göre sırayla takvime bağlanır; '+' ile bitenler takviyedir
    const byType = new Map();
    W.creatures.forEach((c, i) => byType.set(c.type, [...(byType.get(c.type) || []), i]));
    this.pending = [];
    let nextId = W.creatures.length;
    for (const [rawType, phase, lo, hi] of plan) {
      const extra = rawType.endsWith('+');
      const type = extra ? rawType.slice(0, -1) : rawType;
      let specIdx = -1;
      if (!extra) {
        const list = byType.get(type) || [];
        if (!list.length) continue;
        specIdx = list.shift();
      }
      const at = THREAT_PHASES[phase].at + lo + rng() * (hi - lo);
      this.pending.push({ type, id: extra ? nextId++ : specIdx, at, phase, extra, tries: 0 });
    }
    this.pending.sort((a, b) => a.at - b.at);
    this.farT = 25 + rng() * 20;
    this.rng = rng;
    this.banishedTypes = new Set();
  }

  setMods() {
    this.mods = phaseMods(this.phase, this.diff);
    const D = this.s.D;
    const m = this.mods;
    // Yaratıkların okuduğu etkin zorluk değerleri
    this.D = {
      ...D,
      creatureSpeedWalk: D.creatureSpeedWalk * m.speed,
      creatureSpeedRun: D.creatureSpeedRun * m.speed,
      hearingMult: D.hearingMult * m.hear,
      visionRange: D.visionRange * m.vision,
      visionRangeLit: D.visionRangeLit * m.vision,
      chaseMemory: D.chaseMemory * m.chase,
      searchTime: D.searchTime * m.search,
      hideCheckChance: Math.min(0.95, D.hideCheckChance * m.hide),
      stalkChance: Math.min(0.95, D.stalkChance * m.stalk),
      chaseDist: m.chaseDist,
      chaseSusp: m.chaseSusp,
      noiseErr: m.noiseErr,
      huntLoud: m.huntLoud,
    };
  }

  get indoorAllowed() {
    return !!this.mods.indoor;
  }

  banish(type) {
    this.banishedTypes.add(type);
    this.pending = this.pending.filter((p) => p.type !== type);
  }

  publicState() {
    const ph = THREAT_PHASES[this.phase];
    const next = THREAT_PHASES[this.phase + 1];
    return { phase: this.phase, name: ph.name, at: ph.at, next: next ? next.at : null, active: this.s.creatures.length };
  }

  update(dt) {
    const s = this.s;
    const ph = phaseAt(s.time);
    if (ph.id !== this.phase) {
      this.phase = ph.id;
      this.setMods();
      s.event({ type: GE.THREAT, ...this.publicState() });
      log.info(`oda ${s.code}: tehdit aşaması ${ph.name}`);
    }
    // ortaya çıkışlar
    while (this.pending.length && this.pending[0].at <= s.time) {
      const p = this.pending[0];
      if (this.spawn(p)) this.pending.shift();
      else {
        // uygun nokta yok (oyuncular çok yakın): biraz sonra yeniden dene
        p.at = s.time + 4;
        p.tries++;
        this.pending.sort((a, b) => a.at - b.at);
        break;
      }
    }
    // uzaktan gelen varlık sesleri
    this.farT -= dt;
    if (this.farT <= 0) {
      this.farT = (this.phase === 0 ? 22 : 40) + this.rng() * 25;
      this.farSound();
    }
  }

  candidateOk(c) {
    const s = this.s;
    const L = s.W.levels[c.lvl];
    for (const p of s.players.values()) {
      if (!p.alive || p.escaped || p.lvl !== c.lvl) continue;
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      if (d < 25) return false;
      if (d < 45 && lineOfSight(L, s.doors, p.x, p.z, c.x, c.z)) return false;
    }
    return true;
  }

  spawn(p) {
    const s = this.s;
    if (this.banishedTypes.has(p.type)) return true;
    const cands = s.W.threatSpawns?.[p.type] || [];
    // aynı türden aktif yaratıklardan uzak, sıradaki ilk uygun aday (deterministik sıra)
    const start = p.extra ? 1 : 0;
    let pick = null;
    for (let k = 0; k < cands.length; k++) {
      const c = cands[(start + k) % cands.length];
      if (s.creatures.some((x) => x.type === p.type && x.lvl === c.lvl && Math.hypot(x.x - c.x, x.z - c.z) < 20)) continue;
      if (this.candidateOk(c)) {
        pick = c;
        break;
      }
    }
    if (!pick) {
      if (p.tries < 20) return false;
      pick = cands[0]; // uzun süre uygun nokta yoksa ilk adaya (seed noktası) çık
      if (!pick) return true;
    }
    const spec = { type: p.type, lvl: pick.lvl, x: pick.x, z: pick.z };
    const c = this.make(p.id, spec);
    c.spawnedAt = s.time;
    s.creatures.push(c);
    // ortaya çıkış yerinden belli belirsiz bir ses (yalnızca aynı kattakiler duyar)
    const sound = { warden: 'warden_breath', crawler: 'crawler_skitter', mannequin: 'mannequin_creak', hollow: 'hollow_drone' }[p.type];
    s.event({ type: GE.SOUND, sound, lvl: c.lvl, x: c.x, z: c.z, far: true });
    s.event({ type: GE.THREAT, ...this.publicState() });
    return true;
  }

  farSound() {
    const s = this.s;
    const list = FAR_SOUNDS[this.phase];
    if (!list.length) return;
    const alive = [...s.players.values()].filter((p) => p.alive && !p.escaped && p.connected);
    if (!alive.length) return;
    const p = alive[Math.floor(this.rng() * alive.length)];
    const a = this.rng() * Math.PI * 2;
    const d = 32 + this.rng() * 26;
    const sound = list[Math.floor(this.rng() * list.length)];
    // yalnızca o oyuncunun bulunduğu kattakiler duyar; yapay zekâya gürültü gönderilmez
    s.event({ type: GE.SOUND, sound, lvl: p.lvl, x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d, far: true });
  }
}

function mulberry(a) {
  a >>>= 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

