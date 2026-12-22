// BEKÇİ – ana yaratık. Durumlar: devriye, sinsi takip, şüphelenme, araştırma, kovalama, arama, saldırı, geri çekilme.
import { Creature, yawTo, angleDiff } from './Creature.js';

export class Warden extends Creature {
  constructor(s, id, spec) {
    super(s, id, spec);
    this.radius = 0.36;
    this.hearing = 1;
    this.doorMemory = new Map();
    this.hideQueue = [];
    this.checkingHide = null;
    this.portalPlan = null;
    this.stalkTarget = null;
    this.breathT = 0;
  }

  // Oyuncular arasındaki dağılımı değerlendir: takımdan en uzak (yalnız) oyuncuyu bul
  isolatedPlayer() {
    let best = null;
    let bestScore = -1;
    const alive = [...this.s.players.values()].filter((p) => p.alive && !p.escaped && p.connected);
    for (const p of alive) {
      let minD = 999;
      for (const q of alive) if (q !== p) minD = Math.min(minD, q.lvl === p.lvl ? Math.hypot(q.x - p.x, q.z - p.z) : 200);
      const score = (alive.length === 1 ? 50 : minD) + (p.lvl === this.lvl ? 30 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  }

  watchDoors(dt) {
    // Kapı durum hafızası: gördüğü kapı başkası tarafından açılmış/kapanmışsa şüphelenir
    const L = this.L;
    for (const d of this.s.W.doors) {
      if (d.lvl !== this.lvl) continue;
      const dist = Math.hypot(d.x + 0.5 - this.x, d.z + 0.5 - this.z);
      if (dist > 14) continue;
      const ds = this.s.doors[d.id];
      const prev = this.doorMemory.get(d.id);
      if (!this.los(d.x + 0.5, d.z + 0.5)) continue;
      if (prev !== undefined && prev !== ds.open && ds.lastBy !== this.id && this.s.time - ds.changedAt < 60) {
        this.stimulate(d.x + 0.5, d.z + 0.5, 0.55);
      }
      this.doorMemory.set(d.id, ds.open);
    }
    void L;
  }

  stimulate(x, z, amount) {
    this.suspicion = Math.min(1.5, this.suspicion + amount);
    this.stimulus = { x, z };
    if (this.state === 'patrol' || this.state === 'stalk' || this.state === 'retreat') this.setState('suspicious');
  }

  queueHides(cx, cz, radius) {
    const chance = this.D.hideCheckChance;
    this.hideQueue = this.s.hides
      .filter((h) => h.lvl === this.lvl && Math.hypot(h.x - cx, h.z - cz) < radius)
      .filter((h) => Math.random() < chance || this.s.hideState[h.id].knownBy === this.id)
      .sort((a, b) => Math.hypot(a.x - this.x, a.z - this.z) - Math.hypot(b.x - this.x, b.z - this.z))
      .slice(0, 3);
  }

  update(dt) {
    if (this.banished) return;
    this.stateT += dt;
    this.silent = false;
    if (this.stunT > 0) {
      this.stunT -= dt;
      this.anim = 'stunned';
      this.speed = 0;
      if (this.stunT <= 0) this.setState('retreat');
      return;
    }
    const D = this.D;
    const seen = this.bestVisible(130);
    const heard = this.listen();
    this.watchDoors(dt);
    this.suspicion = Math.max(0, this.suspicion - dt * 0.12);

    if (seen) {
      const d = this.dist(seen);
      if (this.state !== 'chase' && this.state !== 'attack') {
        // yakından görürse kovalar; uzaktan görürse önce şüphelenir ve araştırır (eşikler aşamaya bağlı)
        if (d < (D.chaseDist ?? 11) || this.state === 'investigate' || this.state === 'search' || this.suspicion > (D.chaseSusp ?? 0.6)) {
          this.target = seen;
          this.setState('chase');
          this.s.onCreatureSpotted(this, seen);
        } else this.stimulate(seen.x, seen.z, dt * 1.4);
      }
      if (this.target === seen) {
        this.lastKnown = { x: seen.x, z: seen.z };
        this.memoryT = D.chaseMemory;
      }
    }
    if (heard && this.state !== 'chase' && this.state !== 'attack') {
      const n = heard.noise;
      if (heard.loud > 0.45 || n.type === 'toy' || n.type === 'recorder' || n.type === 'jam') {
        const g = this.guess(n);
        this.stimulus = g;
        this.suspicion = Math.min(1.5, this.suspicion + 0.6);
        this.setState('investigate');
        this.setGoal(g.x, g.z);
      } else {
        const g = this.guess(n);
        this.stimulate(g.x, g.z, 0.25 + heard.loud);
      }
    }

    switch (this.state) {
      case 'patrol':
        return this.doPatrol(dt);
      case 'stalk':
        return this.doStalk(dt);
      case 'suspicious':
        return this.doSuspicious(dt);
      case 'investigate':
        return this.doInvestigate(dt);
      case 'chase':
        return this.doChase(dt);
      case 'search':
        return this.doSearch(dt);
      case 'attack':
        return this.doAttack(dt);
      case 'retreat':
        return this.doRetreat(dt);
      default:
        this.setState('patrol');
    }
  }

  doPatrol(dt) {
    this.anim = 'walk';
    if (!this.path || this.atGoal()) {
      // yeni hedef
      if (Math.random() < this.D.stalkChance) {
        const p = this.isolatedPlayer();
        if (p && p.lvl === this.lvl) {
          this.stalkTarget = p;
          this.setState('stalk');
          return;
        }
      }
      const players = [...this.s.players.values()].filter((p) => p.alive && !p.escaped && p.connected);
      // oyuncular başka katta ise geçide yönel
      const sameLvl = players.filter((p) => p.lvl === this.lvl);
      if (!sameLvl.length && players.length && Math.random() < 0.5) {
        const portal = this.s.nearestPortal(this.lvl, this.x, this.z);
        if (portal) {
          this.portalPlan = portal;
          this.setGoal(portal.x + 0.5, portal.z + 0.5);
          return;
        }
      }
      let pt = null;
      if (sameLvl.length && Math.random() < 0.6) {
        const p = sameLvl[Math.floor(Math.random() * sameLvl.length)];
        pt = this.randomPoint(22, p, 40);
      }
      if (!pt) pt = this.randomPoint(35, null, 40);
      if (pt) this.setGoal(pt.x, pt.z);
      this.idleT = 1 + Math.random() * 2.5;
    }
    if (this.portalPlan && this.atGoal(1.6)) {
      this.s.creatureUsePortal(this, this.portalPlan);
      this.portalPlan = null;
      this.path = null;
      return;
    }
    if (this.idleT > 0 && this.atGoal()) {
      this.idleT -= dt;
      this.anim = 'idle';
      this.speed = 0;
      return;
    }
    this.follow(dt, this.D.creatureSpeedWalk);
  }

  // Oyuncunun yakınında, görüş alanının dışında sessizce dolaşır
  doStalk(dt) {
    const p = this.stalkTarget;
    this.silent = true;
    this.anim = 'sneak';
    if (!p || !p.alive || p.lvl !== this.lvl || this.stateT > 28) {
      this.setState('patrol');
      return;
    }
    // oyuncu ona bakıyorsa karanlığa çekil
    const look = yawTo(this.x - p.x, this.z - p.z);
    const d = this.dist(p);
    if (Math.abs(angleDiff(p.yaw, look)) < 0.45 && d < 16 && p.flashlight && this.los(p.x, p.z)) {
      this.setState('retreat');
      return;
    }
    if (d < 6 && this.canSee(p)) {
      this.target = p;
      this.setState('chase');
      this.s.onCreatureSpotted(this, p);
      return;
    }
    this.repathT -= dt;
    if (this.repathT <= 0 || !this.path) {
      this.repathT = 2.5;
      // arkasında 11-15 m'lik bir nokta
      const bx = p.x + Math.sin(p.yaw) * 13;
      const bz = p.z + Math.cos(p.yaw) * 13;
      const pt = this.randomPoint(4, { x: bx, z: bz }, 20) || this.randomPoint(14, p, 20);
      if (pt) this.setGoal(pt.x, pt.z);
    }
    if (this.atGoal()) {
      this.face(p.x, p.z, dt, 2);
      this.speed = 0;
      this.anim = 'idle';
    } else this.follow(dt, this.D.creatureSpeedWalk * 0.75);
  }

  doSuspicious(dt) {
    this.anim = 'look';
    this.speed = 0;
    if (this.stimulus) this.face(this.stimulus.x, this.stimulus.z, dt, 3);
    if (this.suspicion > 0.85 && this.stimulus) {
      this.setState('investigate');
      this.setGoal(this.stimulus.x, this.stimulus.z);
      return;
    }
    if (this.stateT > 3.2) this.setState(this.suspicion > 0.4 && this.stimulus ? 'investigate' : 'patrol');
    if (this.state === 'investigate' && this.stimulus) this.setGoal(this.stimulus.x, this.stimulus.z);
  }

  doInvestigate(dt) {
    this.anim = 'walk';
    if (this.path && !this.atGoal(1.0)) {
      this.follow(dt, this.D.creatureSpeedWalk * 1.45);
      if (this.stateT > 30) this.setState('patrol');
      return;
    }
    // vardı: etrafa bak, saklanma yerlerini kontrol et
    if (!this.lookT) {
      this.lookT = 2.5;
      this.queueHides(this.x, this.z, 7);
    }
    this.lookT -= dt;
    this.anim = 'look';
    this.speed = 0;
    this.yaw += dt * 1.2;
    if (this.lookT <= 0) {
      this.lookT = 0;
      if (this.hideQueue.length) this.setState('search');
      else this.setState('patrol');
      this.path = null;
    }
  }

  doChase(dt) {
    const p = this.target;
    if (!p || !p.alive || p.escaped || !p.connected) {
      this.setState('search');
      return;
    }
    this.anim = 'run';
    if (p.lvl !== this.lvl) {
      // geçitten takip et
      const used = this.s.lastPortalUse.get(p.id);
      if (used && this.s.time - used.t < 20 && used.from.lvl === this.lvl) {
        if (!this.portalPlan) {
          this.portalPlan = used.from;
          this.setGoal(used.from.x + 0.5, used.from.z + 0.5);
        }
        if (this.atGoal(1.6)) {
          this.s.creatureUsePortal(this, this.portalPlan);
          this.portalPlan = null;
          this.lastKnown = { x: p.x, z: p.z };
          this.setState('search');
          return;
        }
        this.follow(dt, this.D.creatureSpeedRun);
        return;
      }
      this.setState('search');
      return;
    }
    const sees = this.canSee(p, 200);
    if (sees) {
      this.lastKnown = { x: p.x, z: p.z };
      this.memoryT = this.D.chaseMemory;
    } else {
      this.memoryT -= dt;
      if (p.hidden >= 0 && this.s.hideState[p.hidden].seenEnterBy === this.id && this.s.time - this.s.hideState[p.hidden].seenAt < 4) {
        // saklandığını gördü: doğruca o noktaya git
        const h = this.s.hides[p.hidden];
        this.checkingHide = h;
        this.setState('search');
        this.hideQueue = [h];
        return;
      }
      if (this.memoryT <= 0) {
        this.queueHides(this.lastKnown.x, this.lastKnown.z, 8);
        this.setState('search');
        return;
      }
    }
    const d = this.dist(p);
    if (d < 1.55 && sees && p.hidden < 0) {
      this.setState('attack');
      this.attackT = 0.55;
      this.s.creatureAttackStart(this, p);
      return;
    }
    this.repathT -= dt;
    if (this.repathT <= 0 || !this.path) {
      this.repathT = 0.45;
      const tgt = sees ? p : this.lastKnown;
      if (!this.setGoal(tgt.x, tgt.z)) this.path = null;
    }
    if (sees && d < 2.2) {
      // son metrelerde doğrudan yönel
      this.face(p.x, p.z, dt, 9);
    }
    this.follow(dt, this.D.creatureSpeedRun);
  }

  doSearch(dt) {
    this.anim = 'walk';
    if (this.stateT > this.D.searchTime) {
      this.setState('patrol');
      this.hideQueue = [];
      return;
    }
    if (this.hideQueue.length) {
      const h = this.hideQueue[0];
      if (!this.path || !this.goal || Math.hypot(this.goal.x - h.entry.x, this.goal.z - h.entry.z) > 0.3) {
        if (!this.setGoal(h.entry.x, h.entry.z)) {
          this.hideQueue.shift();
          return;
        }
      }
      if (this.atGoal(1.1)) {
        this.anim = 'check';
        this.speed = 0;
        this.face(h.x, h.z, dt, 6);
        this.checkT = (this.checkT || 0) + dt;
        if (this.checkT > 1.1) {
          this.checkT = 0;
          this.hideQueue.shift();
          const occupant = this.s.hideOccupant(h.id);
          if (occupant) {
            this.s.revealHidden(occupant, this);
            this.target = occupant;
            this.setState('attack');
            this.attackT = 0.45;
            this.s.creatureAttackStart(this, occupant);
          }
        }
        return;
      }
      this.follow(dt, this.D.creatureSpeedWalk * 1.4);
      return;
    }
    if (!this.path || this.atGoal()) {
      const pt = this.randomPoint(9, this.lastKnown || this, 30);
      if (pt) this.setGoal(pt.x, pt.z);
      if (Math.random() < 0.3) this.queueHides(this.x, this.z, 6);
    }
    this.follow(dt, this.D.creatureSpeedWalk * 1.3);
  }

  doAttack(dt) {
    this.anim = 'attack';
    this.speed = 0;
    const p = this.target;
    if (p) this.face(p.x, p.z, dt, 10);
    this.attackT -= dt;
    if (this.attackT <= 0) {
      if (p && p.alive && p.lvl === this.lvl && this.dist(p) < 2.1 && p.hidden < 0) {
        this.s.damagePlayer(p, this.D.attackDamage, this);
      }
      this.setState('retreat');
      this.retreatT = 6 + Math.random() * 5;
      this.path = null;
    }
  }

  doRetreat(dt) {
    this.anim = 'walk';
    if (!this.path) {
      let pt = null;
      for (let k = 0; k < 8 && !pt; k++) {
        const c = this.randomPoint(30, null, 20);
        if (!c) continue;
        const near = [...this.s.players.values()].some((p) => p.lvl === this.lvl && Math.hypot(p.x - c.x, p.z - c.z) < 18);
        if (!near) pt = c;
      }
      if (pt) this.setGoal(pt.x, pt.z);
    }
    this.follow(dt, this.D.creatureSpeedWalk * 1.2);
    if (this.stateT > (this.retreatT || 8)) {
      this.setState('patrol');
      this.path = null;
    }
  }
}
