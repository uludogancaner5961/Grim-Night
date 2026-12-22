// Yaratık tabanı: A* ile yol izleme, kapı açma, görme ve duyma algıları.
import { findPath, moveBox, lineOfSight, countWalls, isBlocked } from '@grim/shared';

export const TAU = Math.PI * 2;
export function yawTo(dx, dz) {
  return Math.atan2(-dx, -dz);
}
export function angleDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export class Creature {
  constructor(session, id, spec) {
    this.s = session;
    this.id = id;
    this.type = spec.type;
    this.lvl = spec.lvl;
    this.x = spec.x;
    this.z = spec.z;
    this.home = { lvl: spec.lvl, x: spec.x, z: spec.z };
    this.yaw = 0;
    this.state = 'patrol';
    this.stateT = 0;
    this.path = null;
    this.pathI = 0;
    this.goal = null;
    this.repathT = 0;
    this.stuckT = 0;
    this.doorWait = 0;
    this.speed = 0;
    this.anim = 'idle';
    this.radius = 0.33;
    this.stunT = 0;
    this.banished = false;
    this.target = null;
    this.lastKnown = null;
    this.memoryT = 0;
    this.suspicion = 0;
    this.stimulus = null;
    this.noiseSeq = session.noiseSeq;
    this.hearing = 1;
    this.visible = true;
    this.silent = false;
    this.flags = 0;
    this.attackT = 0;
  }

  get L() {
    return this.s.W.levels[this.lvl];
  }
  // Etkin zorluk değerleri: oda zorluğu x tehdit aşaması çarpanları (ThreatDirector)
  get D() {
    return this.s.threat ? this.s.threat.D : this.s.D;
  }

  // Duyulan sesin yerini tahmin et: aşamaya ve uzaklığa göre hata payı (yaratık yanlış yöne gidebilir)
  guess(n) {
    const err = (this.D.noiseErr || 0) * Math.min(1, Math.hypot(n.x - this.x, n.z - this.z) / 25);
    if (err <= 0.2) return { x: n.x, z: n.z };
    const L = this.L;
    for (let k = 0; k < 6; k++) {
      const x = n.x + (Math.random() * 2 - 1) * err;
      const z = n.z + (Math.random() * 2 - 1) * err;
      const tx = Math.floor(x);
      const tz = Math.floor(z);
      if (tx > 0 && tz > 0 && tx < L.w - 1 && tz < L.h - 1 && !L.staticSolid(tx, tz)) return { x, z };
    }
    return { x: n.x, z: n.z };
  }

  // Tür bazlı geçilebilirlik (alt sınıflar daraltabilir)
  tileAllowed(i, x, z) {
    return true;
  }

  passable(i, x, z) {
    const L = this.L;
    if (L.staticSolid(x, z)) return false;
    const d = L.door[i];
    if (d >= 0) {
      const ds = this.s.doors[d];
      if (ds.hidden || (ds.lock && !ds.open)) return false;
      if (!this.canOpenDoors && !ds.open) return false;
    }
    // erken aşamalarda yaratıklar yüzeydeki binalara girmez
    if (this.lvl === 0 && this.s.threat && !this.s.threat.indoorAllowed && L.building && L.building[i] >= 0) return false;
    return this.tileAllowed(i, x, z);
  }

  get canOpenDoors() {
    return true;
  }

  setGoal(x, z, maxNodes = 9000) {
    const sx = Math.floor(this.x);
    const sz = Math.floor(this.z);
    const gx = Math.floor(x);
    const gz = Math.floor(z);
    this.goal = { x, z };
    if (sx === gx && sz === gz) {
      this.path = [[gx, gz]];
      this.pathI = 0;
      return true;
    }
    const p = findPath(this.L, sx, sz, gx, gz, (i, tx, tz) => this.passable(i, tx, tz), maxNodes);
    if (!p) {
      this.path = null;
      return false;
    }
    this.path = p;
    this.pathI = Math.min(1, p.length - 1);
    this.stuckT = 0;
    return true;
  }

  atGoal(tol = 0.7) {
    if (!this.goal) return true;
    return Math.hypot(this.goal.x - this.x, this.goal.z - this.z) < tol || !this.path;
  }

  // Yolu izle. true => hedefe ulaşıldı
  follow(dt, speed) {
    if (!this.path) return true;
    if (this.doorWait > 0) {
      this.doorWait -= dt;
      this.speed = 0;
      return false;
    }
    if (this.pathI >= this.path.length) {
      this.path = null;
      return true;
    }
    const [tx, tz] = this.path[this.pathI];
    const L = this.L;
    const di = L.door[L.i(tx, tz)];
    if (di >= 0) {
      const ds = this.s.doors[di];
      if (!ds.open) {
        if (ds.lock || ds.hidden || !this.canOpenDoors) {
          this.path = null;
          return true;
        }
        this.s.creatureOpenDoor(this, di);
        this.doorWait = 0.7;
        return false;
      }
    }
    const isLast = this.pathI === this.path.length - 1;
    const gx = isLast && this.goal ? this.goal.x : tx + 0.5;
    const gz = isLast && this.goal ? this.goal.z : tz + 0.5;
    const dx = gx - this.x;
    const dz = gz - this.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.25) {
      this.pathI++;
      if (this.pathI >= this.path.length) {
        this.path = null;
        return true;
      }
      return false;
    }
    const step = Math.min(dist, speed * dt);
    const ox = this.x;
    const oz = this.z;
    const [nx, nz] = moveBox(L, this.s.doors, this.x, this.z, (dx / dist) * step, (dz / dist) * step, this.radius);
    this.x = nx;
    this.z = nz;
    const moved = Math.hypot(nx - ox, nz - oz);
    this.speed = moved / dt;
    const want = yawTo(dx, dz);
    this.yaw += angleDiff(this.yaw, want) * Math.min(1, dt * 7);
    if (moved < step * 0.2) {
      this.stuckT += dt;
      if (this.stuckT > 1.2) {
        this.stuckT = 0;
        if (this.goal) this.setGoal(this.goal.x, this.goal.z);
        else this.path = null;
      }
    } else this.stuckT = 0;
    return false;
  }

  face(x, z, dt, rate = 5) {
    const want = yawTo(x - this.x, z - this.z);
    this.yaw += angleDiff(this.yaw, want) * Math.min(1, dt * rate);
  }

  dist(o) {
    return Math.hypot(o.x - this.x, o.z - this.z);
  }

  los(x, z) {
    return lineOfSight(this.L, this.s.doors, this.x, this.z, x, z);
  }

  // Oyuncunun görünürlüğü (ışık, eğilme, saklanma dikkate alınır)
  canSee(p, fovDeg = 130) {
    if (!p.alive || p.escaped || !p.connected || p.lvl !== this.lvl) return false;
    const d = this.dist(p);
    if (p.hidden >= 0) {
      const h = this.s.hides[p.hidden];
      if (h.type === 'bush' || h.type === 'corner') {
        if (d > 1.6 || p.flashlight) return d < 6 && p.flashlight && this.los(p.x, p.z);
      } else return false;
    }
    let range = this.D.visionRange;
    if (p.flashlight) range = this.D.visionRangeLit;
    else if (p.lighterOn || this.s.litNear(p.lvl, p.x, p.z)) range *= 1.15;
    else range *= 0.55;
    if (p.crouch && !p.flashlight) range *= 0.6;
    if (d > range) return false;
    if (d > 2.5) {
      const want = yawTo(p.x - this.x, p.z - this.z);
      if (Math.abs(angleDiff(this.yaw, want)) > (fovDeg * Math.PI) / 360) return false;
    }
    return this.los(p.x, p.z);
  }

  bestVisible(fov) {
    let best = null;
    let bd = Infinity;
    for (const p of this.s.players.values()) {
      if (!this.canSee(p, fov)) continue;
      const d = this.dist(p);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  // Yeni gürültüleri dinle -> en yüksek algılanan { noise, loud }
  listen() {
    let best = null;
    const list = this.s.noises;
    for (let k = list.length - 1; k >= 0; k--) {
      const n = list[k];
      if (n.seq <= this.noiseSeq) break;
      if (n.lvl !== this.lvl || n.src === this.id) continue;
      const d = Math.hypot(n.x - this.x, n.z - this.z);
      let eff = n.r * this.D.hearingMult * this.hearing;
      if (d > eff) continue;
      const walls = countWalls(this.L, this.s.doors, this.x, this.z, n.x, n.z, 3);
      eff *= 1 - 0.22 * walls;
      if (d > eff) continue;
      const loud = 1 - d / eff;
      if (!best || loud > best.loud) best = { noise: n, loud };
    }
    if (list.length) this.noiseSeq = list[list.length - 1].seq;
    return best;
  }

  randomPoint(radius, near = null, tries = 30) {
    const L = this.L;
    const cx = near ? near.x : this.x;
    const cz = near ? near.z : this.z;
    for (let t = 0; t < tries; t++) {
      const x = Math.floor(cx + (Math.random() * 2 - 1) * radius);
      const z = Math.floor(cz + (Math.random() * 2 - 1) * radius);
      if (!L.inb(x, z)) continue;
      const i = L.i(x, z);
      if (!this.passable(i, x, z)) continue;
      if (isBlocked(L, this.s.doors, x, z) && L.door[i] < 0) continue;
      return { x: x + 0.5, z: z + 0.5 };
    }
    return null;
  }

  stun(sec) {
    this.stunT = Math.max(this.stunT, sec);
    this.path = null;
    this.anim = 'stunned';
  }

  setState(s) {
    if (this.state !== s) {
      this.state = s;
      this.stateT = 0;
    }
  }

  snapshot() {
    return [
      this.id,
      this.type,
      this.lvl,
      Math.round(this.x * 100) / 100,
      Math.round(this.z * 100) / 100,
      Math.round(this.yaw * 100) / 100,
      this.state,
      this.anim,
      (this.silent ? 1 : 0) | (this.visible ? 2 : 0) | (this.stunT > 0 ? 4 : 0),
      Math.round(this.speed * 10) / 10,
    ];
  }
}
