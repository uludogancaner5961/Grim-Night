// Ek yaratıklar: Sürüngen (kör, sese duyarlı), Soluk Hemşire (bakılınca donar), Oyuk (ışığa çekilir).
import { Creature, yawTo, angleDiff } from './Creature.js';
import { AREA } from '@grim/shared';

// ---------------- SÜRÜNGEN ----------------
// Tünellerde yaşar. Görmez; yalnızca duyar ve çok yakındakileri hisseder. Eğilerek sessiz kalan oyuncuyu fark edemez.
export class Crawler extends Creature {
  constructor(s, id, spec) {
    super(s, id, spec);
    this.radius = 0.4;
    this.hearing = 1.55;
  }

  feel() {
    for (const p of this.s.players.values()) {
      if (!p.alive || p.escaped || !p.connected || p.lvl !== this.lvl || p.hidden >= 0) continue;
      const d = this.dist(p);
      if (d < 1.6 && !(p.crouch && !p.moving)) return p;
      if (d < 3.2 && p.running) return p;
    }
    return null;
  }

  update(dt) {
    this.stateT += dt;
    if (this.stunT > 0) {
      this.stunT -= dt;
      this.anim = 'stunned';
      this.speed = 0;
      return;
    }
    const D = this.D;
    const heard = this.listen();
    const felt = this.feel();
    if (felt && this.state !== 'attack') {
      this.target = felt;
      this.setState('lunge');
      this.s.onCreatureSpotted(this, felt);
    } else if (heard && this.state !== 'attack' && this.state !== 'lunge') {
      const n = heard.noise;
      const g = this.guess(n);
      this.stimulus = g;
      this.setState(heard.loud > (D.huntLoud ?? 0.35) ? 'hunt' : 'investigate');
      this.setGoal(g.x, g.z);
    }
    switch (this.state) {
      case 'patrol': {
        this.anim = 'crawl';
        if (!this.path || this.atGoal()) {
          const pt = this.randomPoint(24, null, 40);
          if (pt) this.setGoal(pt.x, pt.z);
        }
        this.follow(dt, D.creatureSpeedWalk * 0.8);
        break;
      }
      case 'investigate':
      case 'hunt': {
        this.anim = this.state === 'hunt' ? 'scuttle' : 'crawl';
        const done = this.follow(dt, this.state === 'hunt' ? D.creatureSpeedRun * 1.05 : D.creatureSpeedWalk * 1.3);
        if (done || this.atGoal(0.9)) {
          this.anim = 'sniff';
          this.speed = 0;
          this.waitT = (this.waitT || 0) + dt;
          if (this.waitT > 3.5) {
            this.waitT = 0;
            this.setState('patrol');
          }
        }
        if (this.stateT > 25) this.setState('patrol');
        break;
      }
      case 'lunge': {
        const p = this.target;
        this.anim = 'scuttle';
        if (!p || !p.alive || p.lvl !== this.lvl || p.hidden >= 0) {
          this.setState('patrol');
          break;
        }
        const d = this.dist(p);
        if (d < 1.4) {
          this.setState('attack');
          this.attackT = 0.35;
          this.s.creatureAttackStart(this, p);
          break;
        }
        this.repathT -= dt;
        if (this.repathT <= 0 || !this.path) {
          this.repathT = 0.3;
          this.setGoal(p.x, p.z);
        }
        this.follow(dt, D.creatureSpeedRun * 1.2);
        if (this.stateT > 4 && d > 5) this.setState('hunt');
        break;
      }
      case 'attack': {
        this.anim = 'attack';
        this.speed = 0;
        this.attackT -= dt;
        const p = this.target;
        if (p) this.face(p.x, p.z, dt, 10);
        if (this.attackT <= 0) {
          if (p && p.alive && this.dist(p) < 1.9 && p.hidden < 0) this.s.damagePlayer(p, Math.round(D.attackDamage * 0.75), this);
          this.setState('retreat');
          this.path = null;
        }
        break;
      }
      case 'retreat': {
        this.anim = 'crawl';
        if (!this.path) {
          const pt = this.randomPoint(25, null, 30);
          if (pt) this.setGoal(pt.x, pt.z);
        }
        this.follow(dt, D.creatureSpeedWalk);
        if (this.stateT > 7) this.setState('patrol');
        break;
      }
      default:
        this.setState('patrol');
    }
  }
}

// ---------------- SOLUK HEMŞİRE ----------------
// Hastanede dolaşır. Bir oyuncu ona (ışıkla ya da yakından) bakarken hareket edemez.
export class Mannequin extends Creature {
  constructor(s, id, spec) {
    super(s, id, spec);
    this.radius = 0.3;
    this.building = s.W.meta.hospital;
    this.frozen = false;
    this.poseSeed = 0;
  }

  tileAllowed(i) {
    return this.L.building[i] === this.building;
  }

  observed() {
    for (const p of this.s.players.values()) {
      if (!p.alive || p.escaped || !p.connected || p.lvl !== this.lvl || p.hidden >= 0) continue;
      const d = this.dist(p);
      if (d > 28) continue;
      const lit = p.flashlight || p.lighterOn || this.s.litNear(this.lvl, this.x, this.z) || d < 3.5;
      if (!lit) continue;
      const look = yawTo(this.x - p.x, this.z - p.z);
      if (Math.abs(angleDiff(p.yaw, look)) > 0.62) continue;
      if (!this.los(p.x, p.z)) continue;
      return true;
    }
    return false;
  }

  update(dt) {
    this.stateT += dt;
    if (this.stunT > 0) {
      this.stunT -= dt;
      this.anim = 'frozen';
      this.speed = 0;
      this.frozen = true;
      return;
    }
    this.frozen = this.observed();
    if (this.frozen) {
      if (this.anim !== 'frozen') this.poseSeed = (this.poseSeed + 1) % 6;
      this.anim = 'frozen';
      this.speed = 0;
      return;
    }
    // en yakın hastanedeki oyuncu
    let target = null;
    let bd = Infinity;
    for (const p of this.s.players.values()) {
      if (!p.alive || p.escaped || !p.connected || p.lvl !== this.lvl || p.hidden >= 0) continue;
      const i = this.L.i(Math.floor(p.x), Math.floor(p.z));
      const inside = this.L.building[i] === this.building;
      const d = this.dist(p);
      if ((inside || d < 6) && d < bd) {
        bd = d;
        target = p;
      }
    }
    if (target) {
      this.anim = 'glide';
      if (bd < 1.3) {
        this.s.damagePlayer(target, Math.round(this.D.attackDamage * 0.85), this);
        this.stun(2.5);
        const pt = this.randomPoint(12, null, 20);
        if (pt) {
          this.x = pt.x;
          this.z = pt.z;
        }
        return;
      }
      this.repathT -= dt;
      if (this.repathT <= 0 || !this.path) {
        this.repathT = 0.35;
        this.setGoal(target.x, target.z);
      }
      this.follow(dt, this.D.creatureSpeedRun * 0.92);
    } else {
      this.anim = 'drift';
      if (!this.path || this.atGoal()) {
        const pt = this.randomPoint(14, null, 30);
        if (pt) this.setGoal(pt.x, pt.z);
      }
      this.follow(dt, this.D.creatureSpeedWalk * 0.7);
    }
  }

  snapshot() {
    const s = super.snapshot();
    s[8] |= (this.frozen ? 8 : 0) | (this.poseSeed << 4);
    return s;
  }
}

// ---------------- OYUK ----------------
// Ormanda süzülür. El feneri açık oyunculara doğru çekilir; temas sağlığı ve pili tüketir.
// Binalara giremez. Sunağa konan madalyonla sonsuza dek kovulur.
export class Hollow extends Creature {
  constructor(s, id, spec) {
    super(s, id, spec);
    this.radius = 0.3;
    this.interest = null;
    this.loseT = 0;
  }

  get canOpenDoors() {
    return false;
  }

  tileAllowed(i) {
    const L = this.L;
    return L.area[i] === AREA.OUTDOOR && L.building[i] < 0;
  }

  update(dt) {
    if (this.banished) {
      this.visible = false;
      return;
    }
    this.stateT += dt;
    if (this.stunT > 0) {
      this.stunT -= dt;
      this.anim = 'recoil';
      this.speed = 0;
      return;
    }
    // ışık kaynağı olan en yakın oyuncu
    let lightP = null;
    let bd = Infinity;
    for (const p of this.s.players.values()) {
      if (!p.alive || p.escaped || !p.connected || p.lvl !== 0 || p.hidden >= 0) continue;
      const i = this.L.i(Math.floor(p.x), Math.floor(p.z));
      if (this.L.building[i] >= 0) continue;
      const d = this.dist(p);
      const glowing = p.flashlight || p.lighterOn;
      if (glowing && d < 46 && d < bd) {
        bd = d;
        lightP = p;
      }
    }
    if (lightP) {
      this.interest = lightP;
      this.loseT = 4.5;
    } else if (this.interest) {
      this.loseT -= dt;
      if (this.loseT <= 0) this.interest = null;
    }
    const p = this.interest;
    if (p && p.alive && p.lvl === 0) {
      this.setState('drawn');
      this.anim = 'float';
      const d = this.dist(p);
      if (d < 2.4) {
        this.anim = 'reach';
        this.s.drainPlayer(p, dt, this);
        this.face(p.x, p.z, dt, 4);
        this.speed = 0;
        return;
      }
      this.repathT -= dt;
      if (this.repathT <= 0 || !this.path) {
        this.repathT = 0.8;
        if (!this.setGoal(p.x, p.z, 6000)) this.path = null;
      }
      this.follow(dt, lightP ? 2.35 : 1.2);
    } else {
      this.setState('wander');
      this.anim = 'float';
      if (!this.path || this.atGoal()) {
        const pt = this.randomPoint(30, null, 40);
        if (pt) this.setGoal(pt.x, pt.z, 6000);
      }
      this.follow(dt, 0.9);
    }
  }
}
