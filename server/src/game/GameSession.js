// Bir odanın otoriter oyun oturumu. Her oda kendi GameSession örneğine sahiptir; odalar birbirini etkilemez.
import {
  GAME, NOISE, EV, GE, ITEMS, SURFACE_OF, AREA, ZONE_NAME,
  generateWorld, getDifficulty, moveBox, isBlocked, positionFree, nearestFree, lineOfSight,
  TEAM_LIVES, RESPAWN_DELAY, RESPAWN_SAFE_DIST,
} from '@grim/shared';
import { PlayerState } from './PlayerState.js';
import { Warden } from '../ai/Warden.js';
import { Crawler, Mannequin, Hollow } from '../ai/Others.js';
import * as act from './interactions.js';
import * as fx from '../inventory/itemEffects.js';
import { computeHint } from './hints.js';
import { runScare } from './scares.js';
import { ThreatDirector } from './ThreatDirector.js';
import { recordMatch } from '../database/supabase.js';
import { log } from '../config.js';

const CREATURE_CLASSES = { warden: Warden, crawler: Crawler, mannequin: Mannequin, hollow: Hollow };

export class GameSession {
  constructor(room, io, opts = {}) {
    this.room = room;
    this.io = io;
    this.code = room.code;
    this.seed = opts.seed >>> 0;
    this.difficulty = room.difficulty;
    this.D = getDifficulty(this.difficulty);
    const t0 = Date.now();
    this.W = generateWorld(this.seed, this.difficulty);
    log.info(`oda ${room.code}: dünya üretildi seed=${this.seed} (${Date.now() - t0} ms, deneme ${this.W.attempt})`);
    this.time = 0;
    this.startedAt = Date.now();
    this.over = false;
    this.tickN = 0;

    const W = this.W;
    this.doors = W.doors.map((d) => ({ open: false, lock: d.lock ? { ...d.lock } : null, hidden: d.hidden, changedAt: -999, lastBy: null, group: d.group }));
    this.portals = W.portals.map((p) => ({ lock: p.lock ? { ...p.lock } : null }));
    this.machines = W.machines.map((m) => ({ ...m, progress: 0, done: false, holders: new Map(), jammed: false, lastHeld: -99 }));
    this.items = new Map(W.items.map((it) => [it.id, { ...it }]));
    this.nextItemId = W.items.length + 10000;
    this.hides = W.hides;
    this.hideState = W.hides.map(() => ({ occupant: null, seenEnterBy: null, seenAt: -99, knownBy: null }));
    this.lights = new Map();
    this.nextLightId = 1;
    this.sensors = new Map();
    this.emitters = [];
    this.power = false;
    this.objectives = W.objectives.map((o) => ({ ...o }));
    this.edgeByDoor = new Map();
    this.edgeByPortal = new Map();
    for (const e of W.edges) {
      if (e.kind === 'door') for (const d of e.refs) this.edgeByDoor.set(d, e.id);
      if (e.kind === 'portal') for (const p of e.refs) this.edgeByPortal.set(p, e.id);
    }
    this.noises = [];
    this.noiseSeq = 0;
    this.lastPortalUse = new Map();
    this.leverSimT = 0;
    this.escapeOpen = false;
    this.escapeT = 0;
    this.escapeTiles = new Set(W.escape.tiles.map(([x, z]) => z * W.levels[W.escape.lvl].w + x));
    this.keypadFails = 0;

    this.players = new Map();
    let k = 0;
    for (const m of room.players.values()) {
      const sp = W.spawnPoints[k++ % W.spawnPoints.length];
      const p = new PlayerState(m, sp, this.D, 0);
      p.yaw = spawnYaw(W);
      this.players.set(p.id, p);
    }
    // Takımın ortak dirilme hakkı (sunucu yönetir; eşzamanlı ölümlerde tek tek düşülür)
    this.teamLivesMax = TEAM_LIVES;
    this.teamLives = TEAM_LIVES;
    this.respawnDelay = RESPAWN_DELAY[this.difficulty] ?? RESPAWN_DELAY.normal;
    // Yaratıklar uykuda başlar; tehdit yöneticisi aşamalara göre tek tek ortaya çıkarır.
    this.creatures = [];
    this.threat = new ThreatDirector(this, (id, spec) => new CREATURE_CLASSES[spec.type](this, id, spec));
    // test/hata ayıklama: bütün yaratıkları hemen ortaya çıkar, takım hakkını değiştir
    if (opts.debug?.allCreatures) {
      for (const p of this.threat.pending.filter((q) => !q.extra)) this.threat.spawn({ ...p, tries: 99 });
      this.threat.pending = this.threat.pending.filter((q) => q.extra);
    }
    if (Number.isFinite(opts.debug?.respawnDelay)) this.respawnDelay = Math.max(0.5, opts.debug.respawnDelay);
    if (Number.isFinite(opts.debug?.startTime)) this.time = Math.max(0, opts.debug.startTime);
    if (Number.isInteger(opts.debug?.teamLives) && opts.debug.teamLives > 0) this.teamLives = this.teamLivesMax = opts.debug.teamLives;
    this.interval = setInterval(() => this.safeTick(), 1000 / GAME.TICK_RATE);
  }

  // ---------------- iletişim ----------------
  emitAll(ev, data) {
    this.io.to(this.code).emit(ev, data);
  }
  emitTo(pid, ev, data) {
    const m = this.room.players.get(pid);
    if (m && m.connected && m.socketId) this.io.to(m.socketId).emit(ev, data);
  }
  event(data) {
    this.emitAll(EV.GAME_EVENT, data);
  }
  eventTo(pid, data) {
    this.emitTo(pid, EV.GAME_EVENT, data);
  }
  toast(pid, text, tone = 'info') {
    this.eventTo(pid, { type: GE.TOAST, text, tone });
  }
  toastAll(text, tone = 'info') {
    this.event({ type: GE.TOAST, text, tone });
  }
  sendInv(p) {
    this.emitTo(p.id, EV.INV_STATE, { slots: p.inv.toJSON(), selected: p.selected });
  }

  // Oyun başlangıç verisi (tam durum) – yeni katılım ve yeniden bağlanma için
  startPayload(pid) {
    return {
      seed: this.seed,
      difficulty: this.difficulty,
      selfId: pid,
      time: this.time,
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, skin: p.skin })),
      dynamic: this.dynamicState(),
    };
  }

  dynamicState() {
    return {
      doors: this.doors.map((d, i) => [i, d.open ? 1 : 0, d.lock ? 1 : 0, d.hidden ? 1 : 0]),
      portals: this.portals.map((p, i) => [i, p.lock ? 1 : 0]),
      machines: this.machines.map((m) => [m.id, m.progress, m.done ? 1 : 0, m.jammed ? 1 : 0]),
      items: [...this.items.values()].map((it) => this.itemPublic(it)),
      lights: [...this.lights.values()],
      sensors: [...this.sensors.values()].map((s) => ({ id: s.id, lvl: s.lvl, x: s.x, z: s.z })),
      power: this.power,
      objectives: this.objectives,
      escapeOpen: this.escapeOpen,
      banished: this.creatures.filter((c) => c.banished).map((c) => c.id),
      team: this.teamState(),
      threat: this.threat.publicState(),
    };
  }

  itemPublic(it) {
    return { id: it.id, type: it.type, lvl: it.lvl, x: +it.x.toFixed(3), y: +it.y.toFixed(3), z: +it.z.toFixed(3), rot: it.rot || 0, data: it.data ? { page: it.data.page } : null };
  }

  // ---------------- oyuncu yönetimi ----------------
  attach(pid) {
    const p = this.players.get(pid);
    if (!p) return;
    p.connected = true;
    this.emitTo(pid, EV.GAME_START, this.startPayload(pid));
    this.sendInv(p);
    this.emitTo(pid, EV.GAME_SELF, p.selfState(this.time));
  }

  detach(pid) {
    const p = this.players.get(pid);
    if (!p) return;
    p.connected = false;
    p.flashlight = false;
    p.speaking = false;
    if (p.channel) p.channel = null;
    this.releaseLevers(p);
  }

  removePlayer(pid, reason) {
    const p = this.players.get(pid);
    if (!p) return;
    if (p.alive && !p.escaped) {
      this.dropAll(p);
      if (p.hidden >= 0) this.hideState[p.hidden].occupant = null;
    }
    this.releaseLevers(p);
    this.players.delete(pid);
    this.event({ type: GE.PLAYER_DEAD, pid, left: true, reason });
    this.checkEnd();
  }

  // ---------------- giriş (hareket) doğrulama ----------------
  onInput(pid, m) {
    const p = this.players.get(pid);
    if (!p || this.over) return;
    if (!m || typeof m !== 'object') return;
    const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
    p.yaw = num(m.yaw, p.yaw);
    p.pitch = Math.max(-1.5, Math.min(1.5, num(m.pitch, p.pitch)));
    p.speaking = !!m.sp && p.alive;
    p.radioTalk = !!m.rt && p.inv.has('radio') && p.alive;
    if (!p.alive || p.escaped) return;
    p.crouch = !!m.c;
    const wantFl = !!m.fl;
    p.flashlight = wantFl && p.inv.has('flashlight') && p.battery > 0 && !(p.channel && p.channel.kind === 'battery');
    p.lighterOn = !!m.lt && p.inv.has('lighter') && p.lighterFuel > 0;
    const L = this.W.levels[p.lvl];
    const now = this.time;
    const dtm = Math.max(0.01, Math.min(0.5, now - p.lastMoveT));
    p.lastMoveT = now;
    const tx = num(m.x, p.x);
    const tz = num(m.z, p.z);
    const lockMove = p.hidden >= 0 || (p.channel && p.channel.still) || p.knockT > 0 || m.lvl !== p.lvl;
    if (lockMove) {
      if (Math.hypot(tx - p.x, tz - p.z) > 0.05 || m.lvl !== p.lvl) this.correct(p);
      p.moving = false;
      p.running = false;
      return;
    }
    const wantRun = !!m.r && !p.crouch && !p.exhausted && p.stamina > 1;
    const maxSpeed = (wantRun ? GAME.RUN_SPEED : p.crouch ? GAME.CROUCH_SPEED : GAME.WALK_SPEED) * GAME.SPEED_TOLERANCE;
    p.moveBudget = Math.min(p.moveBudget + maxSpeed * dtm, maxSpeed * 0.9 + 0.4);
    let dx = tx - p.x;
    let dz = tz - p.z;
    let dist = Math.hypot(dx, dz);
    let corrected = false;
    if (dist > p.moveBudget) {
      const s = p.moveBudget / dist;
      dx *= s;
      dz *= s;
      corrected = true;
    }
    const [nx, nz] = moveBox(L, this.doors, p.x, p.z, dx, dz, GAME.PLAYER_RADIUS);
    const moved = Math.hypot(nx - p.x, nz - p.z);
    p.moveBudget = Math.max(0, p.moveBudget - moved);
    if (Math.abs(nx - tx) + Math.abs(nz - tz) > 0.25) corrected = true;
    p.x = nx;
    p.z = nz;
    const speed = moved / dtm;
    p.moving = speed > 0.35;
    p.running = wantRun && p.moving && speed > GAME.WALK_SPEED * 1.08;
    if (corrected) this.correct(p);
    // ayak sesleri -> gürültü
    p.stepAcc += moved;
    const stepLen = p.running ? 1.5 : p.crouch ? 0.8 : 1.1;
    if (p.stepAcc >= stepLen) {
      p.stepAcc = 0;
      const surf = SURFACE_OF[L.tiles[L.i(Math.floor(p.x), Math.floor(p.z))]] || 'dirt';
      const mult = surf === 'wood' || surf === 'metal' ? 1.3 : surf === 'grass' || surf === 'carpet' ? 0.8 : 1;
      const r = (p.running ? NOISE.run : p.crouch ? NOISE.crouch : NOISE.walk) * mult;
      this.noise(p.lvl, p.x, p.z, r, p.running ? 'run' : 'step', p.id);
    }
    if (p.speaking) {
      if (!p.speakNoiseT || this.time - p.speakNoiseT > 0.6) {
        p.speakNoiseT = this.time;
        this.noise(p.lvl, p.x, p.z, NOISE.speak, 'voice', p.id);
      }
    }
  }

  correct(p) {
    this.emitTo(p.id, EV.GAME_CORRECT, { x: p.x, z: p.z, lvl: p.lvl });
  }

  // ---------------- gürültü ----------------
  noise(lvl, x, z, r, type, src = null) {
    this.noises.push({ seq: ++this.noiseSeq, lvl, x, z, r, type, src, t: this.time });
    if (this.noises.length > 120) this.noises.splice(0, this.noises.length - 120);
  }

  // ---------------- ışık sorguları ----------------
  litNear(lvl, x, z) {
    for (const l of this.lights.values()) if (l.lvl === lvl && Math.hypot(l.x - x, l.z - z) < 4.5) return true;
    if (this.power) {
      for (const lamp of this.W.lamps) {
        if (lamp.lvl !== lvl || !lamp.powered || lamp.broken) continue;
        if (Math.abs(lamp.x - x) < 5 && Math.abs(lamp.z - z) < 5) return true;
      }
    }
    return false;
  }

  // ---------------- kapı / yaratık yardımcıları ----------------
  // Gövdesi kapı karosuna taşan (hayatta) bir oyuncu var mı? Kapı onun üstüne kapanırsa oyuncu sıkışırdı.
  doorBlockedByPlayer(did) {
    const d = this.W.doors[did];
    const r = GAME.PLAYER_RADIUS;
    for (const p of this.players.values()) {
      if (!p.alive || p.escaped || p.lvl !== d.lvl) continue;
      if (p.x + r > d.x && p.x - r < d.x + 1 && p.z + r > d.z && p.z - r < d.z + 1) return true;
    }
    return false;
  }

  setDoor(id, open, by = null, extra = {}) {
    const d = this.W.doors[id];
    const ids = d.group >= 0 ? this.W.doors.filter((o) => o.group === d.group).map((o) => o.id) : [id];
    if (!open && ids.some((did) => this.doorBlockedByPlayer(did))) return false;
    for (const did of ids) {
      const ds = this.doors[did];
      ds.open = open;
      ds.changedAt = this.time;
      ds.lastBy = by;
      this.event({ type: GE.DOOR, id: did, open, lock: !!ds.lock, hidden: ds.hidden, ...extra });
    }
    return true;
  }

  // Takılma bekçisi: oyuncunun gövdesi bir engelin içinde kalmışsa (kapı üstüne kapandı, eski kayıtlı konum,
  // geçersiz ışınlanma vb.) kısa süre sonra en yakın güvenli noktaya alınır. Duvara doğru yürümek takılma sayılmaz.
  unstuck(p, dt) {
    if (!p.alive || p.escaped || p.hidden >= 0) {
      p.stuckT = 0;
      return;
    }
    const L = this.W.levels[p.lvl];
    if (positionFree(L, this.doors, p.x, p.z, GAME.PLAYER_RADIUS)) {
      p.stuckT = 0;
      return;
    }
    p.stuckT = (p.stuckT || 0) + dt;
    if (p.stuckT < 0.6) return;
    p.stuckT = 0;
    const f = nearestFree(L, this.doors, p.x, p.z, GAME.PLAYER_RADIUS, 10);
    if (!f) return;
    p.x = f.x;
    p.z = f.z;
    p.moveBudget = 0;
    p.channel = null;
    this.correct(p);
    this.toast(p.id, 'Takıldığın yerden güvenli bir noktaya alındın.', 'info');
  }

  creatureOpenDoor(c, id) {
    if (this.doors[id].open) return;
    this.setDoor(id, true, c.id, { creature: true });
  }

  creatureUsePortal(c, end) {
    const P = this.W.portals.find((p) => (p.a.lvl === end.lvl && p.a.x === end.x && p.a.z === end.z) || (p.b.lvl === end.lvl && p.b.x === end.x && p.b.z === end.z));
    if (!P || this.portals[P.id].lock) return;
    if (c.type !== 'warden') return;
    const to = P.a.lvl === end.lvl && P.a.x === end.x && P.a.z === end.z ? P.b : P.a;
    const spot = this.freeNear(to.lvl, to.x, to.z);
    if (!spot) return;
    c.lvl = to.lvl;
    c.x = spot.x;
    c.z = spot.z;
    c.path = null;
    this.event({ type: GE.SOUND, sound: 'stairs_heavy', lvl: to.lvl, x: spot.x, z: spot.z });
  }

  nearestPortal(lvl, x, z) {
    let best = null;
    let bd = Infinity;
    for (const P of this.W.portals) {
      if (this.portals[P.id].lock) continue;
      for (const e of [P.a, P.b]) {
        if (e.lvl !== lvl) continue;
        const d = Math.hypot(e.x - x, e.z - z);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
    }
    return best;
  }

  freeNear(lvl, tx, tz) {
    const L = this.W.levels[lvl];
    const order = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1], [0, 2], [2, 0], [0, -2], [-2, 0]];
    for (const [dx, dz] of order) {
      const x = tx + dx;
      const z = tz + dz;
      if (!isBlocked(L, this.doors, x, z) && positionFree(L, this.doors, x + 0.5, z + 0.5, GAME.PLAYER_RADIUS)) return { x: x + 0.5, z: z + 0.5 };
    }
    return null;
  }

  onCreatureSpotted(c, p) {
    // ilk kez yakından görülme -> ani korku efekti (ölçülü)
    if (!p.spottedOnce || this.time - p.spottedOnce > 50) {
      p.spottedOnce = this.time;
      this.eventTo(p.id, { type: GE.CREATURE_SPOT, creature: c.type, id: c.id, close: c.dist(p) < 8 });
    }
  }

  creatureAttackStart(c, p) {
    this.event({ type: GE.SOUND, sound: c.type + '_attack', lvl: c.lvl, x: c.x, z: c.z });
  }

  hideOccupant(hid) {
    const pid = this.hideState[hid].occupant;
    return pid ? this.players.get(pid) : null;
  }

  revealHidden(p, c) {
    const h = this.hides[p.hidden];
    this.hideState[p.hidden].occupant = null;
    p.hidden = -1;
    p.x = h.entry.x;
    p.z = h.entry.z;
    this.correct(p);
    this.event({ type: GE.HIDE, pid: p.id, hide: -1, forced: true });
    this.eventTo(p.id, { type: GE.SCARE, kind: 'caught', creature: c.type });
  }

  damagePlayer(p, amount, c) {
    if (!p.alive || p.invulnT > 0 || p.escaped) return;
    p.health -= amount;
    p.stats.damage += amount;
    p.invulnT = 2.2;
    p.knockT = 0.7;
    p.stamina = Math.min(p.stamina, 20);
    if (p.channel) this.cancelChannel(p, 'Saldırıya uğradın!');
    if (Math.random() < this.D.bleedChance) p.bleeding = true;
    this.event({ type: GE.PLAYER_HURT, pid: p.id, hp: Math.max(0, Math.round(p.health)), by: c ? c.type : 'bleed', x: p.x, z: p.z, lvl: p.lvl });
    // kurbana yaratığa özgü jumpscare (varyantı istemci seçer, art arda aynısı gelmez)
    if (c) this.eventTo(p.id, { type: GE.JUMPSCARE, creature: c.type, cid: c.id, lethal: p.health <= 0 });
    if (p.health <= 0) this.killPlayer(p, c ? c.type : 'bleed');
  }

  drainPlayer(p, dt, c) {
    if (!p.alive) return;
    p.health -= 9 * dt;
    p.battery = Math.max(0, p.battery - 7 * dt);
    p.stats.damage += 9 * dt;
    if (!p.drainScareAt || this.time - p.drainScareAt > 10) {
      p.drainScareAt = this.time;
      this.eventTo(p.id, { type: GE.JUMPSCARE, creature: c.type, cid: c.id, lethal: false });
    }
    if (this.time - p.lastHurtEmit > 0.9) {
      p.lastHurtEmit = this.time;
      this.event({ type: GE.PLAYER_HURT, pid: p.id, hp: Math.max(0, Math.round(p.health)), by: c.type, drain: true, x: p.x, z: p.z, lvl: p.lvl });
    }
    if (p.health <= 0) this.killPlayer(p, c.type);
  }

  teamState() {
    return { lives: this.teamLives, max: this.teamLivesMax };
  }

  // Ölüm: takım hakkından 1 düşer. Hak kalmışsa oyuncu seyirci olur ve bir süre sonra güvenli bir noktada
  // yeniden doğar. Hak biterse oyun kaybedilir. Sunucu tek iş parçacığında çalıştığı için aynı tick'teki
  // ölümler sırayla işlenir; hak asla 0'ın altına inmez ve her ölüm tam bir kez sayılır.
  killPlayer(p, by) {
    if (!p.alive || this.over) return;
    p.alive = false;
    p.health = 0;
    p.flashlight = false;
    p.lighterOn = false;
    p.channel = null;
    p.bleeding = false;
    p.diedAt = this.time;
    p.deaths = (p.deaths || 0) + 1;
    if (p.hidden >= 0) {
      this.hideState[p.hidden].occupant = null;
      p.hidden = -1;
    }
    this.releaseLevers(p);
    this.dropAll(p);
    this.teamLives = Math.max(0, this.teamLives - 1);
    p.respawnAt = this.teamLives > 0 ? this.time + this.respawnDelay : null;
    p.spectating = null;
    this.event({ type: GE.PLAYER_DEAD, pid: p.id, by, name: p.name, x: p.x, z: p.z, lvl: p.lvl, lives: this.teamLives, respawnIn: p.respawnAt ? this.respawnDelay : null });
    this.event({ type: GE.TEAM_LIVES, ...this.teamState(), pid: p.id });
    // bu oyuncuyu izleyen seyirciler başka birine geçsin
    for (const q of this.players.values()) if (q.spectating === p.id) q.spectating = null;
    this.sendInv(p);
    this.emitTo(p.id, EV.GAME_SELF, p.selfState(this.time));
    if (this.teamLives <= 0) {
      this.toastAll('Takımın dirilme hakkı kalmadı.', 'danger');
      this.finish('lose');
      return;
    }
    this.checkEnd();
  }

  // Yeniden doğma noktası: önce hayatta bir takım arkadaşının yakını, sonra başlangıç noktaları. Çevresinde
  // RESPAWN_SAFE_DIST içinde aktif yaratık olmayan ve yaratığın görüş hattında olmayan ilk nokta seçilir.
  respawnPoint(p) {
    const safe = (lvl, x, z) => {
      const L = this.W.levels[lvl];
      const tx = Math.floor(x);
      const tz = Math.floor(z);
      if (tx < 1 || tz < 1 || tx >= L.w - 1 || tz >= L.h - 1) return false;
      // oyuncunun bütün gövdesi serbest olmalı (yalnızca merkez karosu değil); kapı eşiğine de doğmaz
      if (!positionFree(L, this.doors, x, z, GAME.PLAYER_RADIUS + 0.02) || L.door[L.i(tx, tz)] >= 0) return false;
      for (const c of this.creatures) {
        if (c.banished || c.lvl !== lvl) continue;
        const d = Math.hypot(c.x - x, c.z - z);
        if (d < RESPAWN_SAFE_DIST) return false;
        if (d < 40 && lineOfSight(L, this.doors, c.x, c.z, x, z)) return false;
      }
      return true;
    };
    const mates = [...this.players.values()].filter((q) => q !== p && q.alive && !q.escaped && q.connected && q.hidden < 0);
    // arkadaşın çevresindeki karo merkezleri (yakından uzağa); duvarın arkasına değil, görüş hattına
    for (const q of mates) {
      const qx = Math.floor(q.x);
      const qz = Math.floor(q.z);
      const cands = [];
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (dx || dz) cands.push({ x: qx + dx + 0.5, z: qz + dz + 0.5 });
      cands.sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z));
      for (const c of cands) {
        if (Math.hypot(c.x - q.x, c.z - q.z) < 0.9) continue; // arkadaşın içine değil
        if (safe(q.lvl, c.x, c.z) && lineOfSight(this.W.levels[q.lvl], this.doors, q.x, q.z, c.x, c.z)) return { lvl: q.lvl, x: c.x, z: c.z };
      }
    }
    for (const sp of this.W.spawnPoints) if (safe(0, sp.x, sp.z)) return { lvl: 0, x: sp.x, z: sp.z };
    return null;
  }

  respawnPlayer(p) {
    const pt = this.respawnPoint(p);
    if (!pt) {
      p.respawnAt = this.time + 3;
      if (!p.waitSafeMsg || this.time - p.waitSafeMsg > 10) {
        p.waitSafeMsg = this.time;
        this.toast(p.id, 'Güvenli bir dirilme noktası bekleniyor…', 'warn');
      }
      return false;
    }
    p.alive = true;
    p.respawnAt = null;
    p.lvl = pt.lvl;
    p.x = pt.x;
    p.z = pt.z;
    p.health = Math.round(this.D.maxHealth * 0.6);
    p.stamina = 100;
    p.exhausted = false;
    p.bleeding = false;
    p.invulnT = 4;
    p.knockT = 0;
    p.channel = null;
    p.lastMoveT = this.time;
    p.moveBudget = 1;
    p.crouch = false;
    p.running = false;
    p.battery = Math.max(p.battery, 45);
    p.spectating = null;
    p.hidden = -1;
    if (!p.inv.count('flashlight')) p.inv.add('flashlight');
    p.selected = 0;
    p.scareAt = this.time + this.D.scareMin;
    this.correct(p);
    this.event({ type: GE.PLAYER_RESPAWN, pid: p.id, name: p.name, lvl: p.lvl, x: p.x, z: p.z });
    this.sendInv(p);
    this.emitTo(p.id, EV.GAME_SELF, p.selfState(this.time));
    return true;
  }

  // Seyirci kimi izliyor? (sunucuda tutulur; herkes snapshot'ta görür)
  onSpectate(pid, msg) {
    const p = this.players.get(pid);
    if (!p || p.alive || p.escaped) return;
    const t = this.players.get(String(msg?.target || ''));
    p.spectating = t && t !== p && t.alive && !t.escaped ? t.id : null;
  }

  dropAll(p) {
    const stacks = p.inv.clear();
    let k = 0;
    for (const s of stacks) {
      const a = (k++ / Math.max(1, stacks.length)) * Math.PI * 2;
      for (let n = 0; n < (ITEMS[s.type].stack > 1 ? s.count : 1); n++) {
        this.spawnItem(s.type, p.lvl, p.x + Math.cos(a) * 0.5 + n * 0.05, 0.03, p.z + Math.sin(a) * 0.5, s.data, s.charges);
      }
    }
  }

  spawnItem(type, lvl, x, y, z, data = null, charges = undefined) {
    const L = this.W.levels[lvl];
    // duvara gömülmesin
    if (isBlocked(L, this.doors, Math.floor(x), Math.floor(z)) && y < 0.2) {
      const f = this.freeNear(lvl, Math.floor(x), Math.floor(z));
      if (f) {
        x = f.x;
        z = f.z;
      }
    }
    const it = { id: this.nextItemId++, type, lvl, x, y, z, data: data || null, charges, rot: Math.random() * 6.28, area: L.area[L.i(Math.floor(x), Math.floor(z))] };
    this.items.set(it.id, it);
    this.event({ type: GE.ITEM_SPAWN, item: this.itemPublic(it) });
    return it;
  }

  removeItem(id, by = null) {
    this.items.delete(id);
    this.event({ type: GE.ITEM_REMOVE, id, by });
  }

  // ---------------- kanal (zamanlı eylem) ----------------
  startChannel(p, kind, total, label, onDone, opts = {}) {
    if (p.channel) return false;
    p.channel = { kind, total, t: 0, label, onDone, still: opts.still !== false, noise: opts.noise || null, noiseT: 0, target: opts.target || null };
    this.emitTo(p.id, EV.GAME_SELF, p.selfState(this.time));
    return true;
  }

  cancelChannel(p, reason) {
    if (!p.channel) return;
    p.channel = null;
    if (reason) this.toast(p.id, reason, 'warn');
    this.emitTo(p.id, EV.GAME_SELF, p.selfState(this.time));
  }

  // ---------------- objektifler ----------------
  objective(id) {
    return this.objectives.find((o) => o.id === id);
  }

  completeObjective(id) {
    const o = this.objective(id);
    if (!o || o.done) return;
    o.done = true;
    this.event({ type: GE.OBJECTIVE, objectives: this.objectives, done: id, text: o.text });
  }

  progressObjective(id, progress) {
    const o = this.objective(id);
    if (!o) return;
    o.progress = progress;
    if (o.count && progress >= o.count) this.completeObjective(id);
    else this.event({ type: GE.OBJECTIVE, objectives: this.objectives });
  }

  onDoorUnlocked(doorId) {
    const e = this.edgeByDoor.get(doorId);
    if (e !== undefined) this.completeObjective('edge:' + e);
  }

  onPortalUnlocked(portalId) {
    const e = this.edgeByPortal.get(portalId);
    if (e !== undefined) this.completeObjective('edge:' + e);
  }

  onAreaEntered(p) {
    // portal veya kapı kilidi olmadan açılan kenarlar (örn. bodrum->tünel) giriş anında tamamlanır
    const L = this.W.levels[p.lvl];
    const area = L.area[L.i(Math.floor(p.x), Math.floor(p.z))];
    if (p.lastArea === area) return;
    p.lastArea = area;
    for (const o of this.objectives) {
      if (o.done || o.kind !== 'edge') continue;
      const e = this.W.edges[o.edge];
      if (e.b === area || e.a === area) {
        // yalnızca kilidi zaten açılmış kenarlar
        const unlocked = e.kind === 'door' ? e.refs.every((d) => !this.doors[d].lock && !this.doors[d].hidden) : e.kind === 'portal' ? e.refs.every((pp) => !this.portals[pp].lock) : true;
        if (unlocked && e.b === area) this.completeObjective(o.id);
      }
    }
  }

  // ---------------- kollar ----------------
  releaseLevers(p) {
    for (const m of this.machines) if (m.type === 'lever' && m.holders.has(p.id)) {
      m.holders.delete(p.id);
      m.lastHeld = this.time;
      this.event({ type: GE.LEVER, id: m.id, held: m.holders.size > 0 || m.jammed });
    }
  }

  updateLevers(dt) {
    if (this.escapeOpen) return;
    const levers = this.machines.filter((m) => m.type === 'lever');
    const mech = this.machines.find((m) => m.type === 'gate_mech');
    for (const m of levers) {
      for (const [pid] of m.holders) {
        const p = this.players.get(pid);
        if (!p || !p.alive || p.lvl !== m.lvl || Math.hypot(p.x - (m.x + 0.5), p.z - (m.z + 0.5)) > 2.6) {
          m.holders.delete(pid);
          m.lastHeld = this.time;
          this.event({ type: GE.LEVER, id: m.id, held: m.holders.size > 0 || m.jammed });
        }
      }
    }
    const ready = this.power && mech && mech.done;
    const held = levers.every((m) => m.jammed || m.holders.size > 0 || this.time - m.lastHeld < this.D.coopWindow);
    const reallyHeld = levers.some((m) => m.holders.size > 0);
    if (ready && held && reallyHeld) {
      this.leverSimT += dt;
      if (Math.floor(this.leverSimT * 2) !== Math.floor((this.leverSimT - dt) * 2)) this.event({ type: GE.SOUND, sound: 'lever_crank', lvl: levers[0].lvl, x: levers[0].x, z: levers[0].z, progress: Math.min(1, this.leverSimT / 3) });
      if (this.leverSimT >= 3) this.openEscape();
    } else this.leverSimT = Math.max(0, this.leverSimT - dt * 2);
  }

  openEscape() {
    this.escapeOpen = true;
    this.completeObjective('levers');
    const d0 = this.W.escape.doors[0];
    const ds = this.doors[d0];
    for (const did of this.W.escape.doors) this.doors[did].lock = null;
    void ds;
    this.setDoor(d0, true, 'escape', { escape: true });
    this.toastAll('Kaçış kapısı açıldı! Herkes kaçış noktasına!', 'success');
    const inner = this.W.escape.inner;
    this.noise(this.W.escape.lvl, inner[0], inner[1], 60, 'gate');
    this.event({ type: GE.SOUND, sound: 'gate_open', lvl: this.W.escape.lvl, x: inner[0], z: inner[1] });
    // son kovalamaca: bütün yaratıklar kaçış noktasına yönelir
    for (const c of this.creatures) if (c.type === 'warden' && c.lvl === this.W.escape.lvl) c.stimulate(inner[0] + 0.5, inner[1] + 0.5, 1.2);
  }

  // ---------------- ana döngü ----------------
  safeTick() {
    try {
      this.tick();
    } catch (e) {
      log.error('tick hatası', this.code, e);
    }
  }

  tick() {
    if (this.over) return;
    const dt = 1 / GAME.TICK_RATE;
    this.time += dt;
    this.tickN++;
    const D = this.D;
    for (const p of this.players.values()) {
      if (!p.alive || p.escaped) continue;
      p.invulnT = Math.max(0, p.invulnT - dt);
      p.knockT = Math.max(0, p.knockT - dt);
      // dayanıklılık
      if (p.energyT > 0) p.energyT = Math.max(0, p.energyT - dt);
      if (p.running) {
        p.stamina = Math.max(0, p.stamina - D.staminaDrain * dt * (p.energyT > 0 ? 0.35 : 1));
        if (p.stamina <= 0) p.exhausted = true;
      } else p.stamina = Math.min(100, p.stamina + D.staminaRegen * dt * (p.moving ? 1 : 1.6));
      if (p.exhausted && p.stamina > 30) p.exhausted = false;
      // pil
      if (p.flashlight) {
        p.battery = Math.max(0, p.battery - D.batteryDrain * dt);
        if (p.battery <= 0) {
          p.flashlight = false;
          this.toast(p.id, 'El fenerinin pili bitti!', 'warn');
          this.eventTo(p.id, { type: GE.SOUND, sound: 'flashlight_die', self: true });
        }
      }
      if (p.lighterOn) {
        p.lighterFuel = Math.max(0, p.lighterFuel - dt);
        if (p.lighterFuel <= 0) {
          p.lighterOn = false;
          this.toast(p.id, 'Çakmağın yakıtı bitti.', 'warn');
        }
      }
      // kanama
      if (p.bleeding) {
        p.health -= 0.9 * dt;
        if (p.health <= 0) this.killPlayer(p, 'bleed');
      }
      // kanal
      if (p.channel) {
        const ch = p.channel;
        ch.t += dt;
        if (ch.noise) {
          ch.noiseT -= dt;
          if (ch.noiseT <= 0) {
            ch.noiseT = ch.noise.every || 1;
            this.noise(p.lvl, p.x, p.z, ch.noise.r, ch.noise.type, p.id);
            if (ch.noise.sound) this.event({ type: GE.SOUND, sound: ch.noise.sound, lvl: p.lvl, x: p.x, z: p.z });
          }
        }
        if (ch.t >= ch.total) {
          p.channel = null;
          try {
            ch.onDone();
          } catch (e) {
            log.error('kanal hatası', e);
          }
          this.emitTo(p.id, EV.GAME_SELF, p.selfState(this.time));
        }
      }
      this.onAreaEntered(p);
      // korku olayları
      if (this.time >= p.scareAt) {
        p.scareAt = this.time + D.scareMin + Math.random() * (D.scareMax - D.scareMin);
        runScare(this, p);
      }
    }
    // seyirciler: süre dolunca yeniden doğma; izlenen oyuncu yoksa ilk hayatta olana geç
    for (const p of this.players.values()) {
      if (p.alive || p.escaped) continue;
      if (p.respawnAt != null && p.connected && this.time >= p.respawnAt) this.respawnPlayer(p);
      if (!p.alive && !p.spectating) {
        const t = [...this.players.values()].find((q) => q.alive && !q.escaped && q !== p);
        if (t) p.spectating = t.id;
      }
    }
    for (const p of this.players.values()) this.unstuck(p, dt);
    this.threat.update(dt);
    for (const c of this.creatures) c.update(dt);
    this.updateEmitters(dt);
    this.updateLights();
    this.updateSensors(dt);
    this.updateLevers(dt);
    this.updateEscape(dt);
    // gürültüleri buda
    while (this.noises.length && this.time - this.noises[0].t > 3) this.noises.shift();

    this.emitAll(EV.GAME_SNAPSHOT, {
      t: Math.round(this.time * 1000) / 1000,
      p: [...this.players.values()].map((p) => p.snapshot()),
      c: this.creatures.filter((c) => !c.banished).map((c) => c.snapshot()),
    });
    if (this.tickN % 3 === 0) for (const p of this.players.values()) this.emitTo(p.id, EV.GAME_SELF, p.selfState(this.time));
  }

  updateEmitters(dt) {
    for (let k = this.emitters.length - 1; k >= 0; k--) {
      const e = this.emitters[k];
      e.delay -= dt;
      if (e.delay > 0) continue;
      if (!e.started) {
        e.started = true;
        this.event({ type: GE.SOUND, sound: e.sound, lvl: e.lvl, x: e.x, z: e.z, dur: e.dur });
      }
      e.dur -= dt;
      e.tick -= dt;
      if (e.tick <= 0) {
        e.tick = 0.9;
        this.noise(e.lvl, e.x, e.z, e.r, e.type, null);
      }
      if (e.dur <= 0) {
        this.emitters.splice(k, 1);
        if (e.onEnd) e.onEnd();
      }
    }
  }

  updateLights() {
    for (const [id, l] of this.lights) {
      if (this.time >= l.expires) {
        this.lights.delete(id);
        this.event({ type: GE.LIGHT_REMOVE, id });
      }
    }
  }

  updateSensors(dt) {
    for (const s of this.sensors.values()) {
      s.cool = Math.max(0, s.cool - dt);
      if (s.cool > 0) continue;
      for (const c of this.creatures) {
        if (c.banished || c.lvl !== s.lvl) continue;
        if (Math.hypot(c.x - s.x, c.z - s.z) < 6.5) {
          s.cool = 9;
          this.event({ type: GE.SENSOR_ALERT, id: s.id, lvl: s.lvl, x: s.x, z: s.z, owner: s.owner, zone: ZONE_NAME[this.W.levels[s.lvl].zone[this.W.levels[s.lvl].i(Math.floor(s.x), Math.floor(s.z))]] });
          break;
        }
      }
    }
  }

  updateEscape(dt) {
    if (!this.escapeOpen) return;
    const lvl = this.W.escape.lvl;
    const L = this.W.levels[lvl];
    const alive = [...this.players.values()].filter((p) => p.alive && !p.escaped && p.connected);
    if (!alive.length) return;
    const inZone = alive.filter((p) => p.lvl === lvl && this.escapeTiles.has(L.i(Math.floor(p.x), Math.floor(p.z))));
    if (inZone.length && inZone.length === alive.length) {
      this.escapeT += dt;
      if (this.escapeT >= 1.5) {
        for (const p of inZone) {
          p.escaped = true;
          p.flashlight = false;
          this.event({ type: GE.PLAYER_ESCAPED, pid: p.id, name: p.name });
        }
        this.completeObjective('escape');
        this.finish('win');
      }
    } else {
      this.escapeT = 0;
      if (inZone.length && this.tickN % 45 === 0) {
        const waiting = alive.length - inZone.length;
        for (const p of inZone) this.toast(p.id, `Diğerleri bekleniyor (${waiting} oyuncu eksik)…`, 'info');
      }
    }
  }

  checkEnd() {
    if (this.over) return;
    const ps = [...this.players.values()];
    if (!ps.length) {
      this.finish('lose');
      return;
    }
    if (this.teamLives <= 0) {
      this.finish('lose');
      return;
    }
    const active = ps.filter((p) => p.alive && !p.escaped);
    const waiting = ps.filter((p) => !p.alive && !p.escaped && p.respawnAt != null);
    if (!active.length && !waiting.length) this.finish(ps.some((p) => p.escaped) ? 'win' : 'lose');
  }

  finish(result) {
    if (this.over) return;
    this.over = true;
    clearInterval(this.interval);
    const duration = this.time;
    const players = [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      userId: p.userId,
      escaped: p.escaped,
      died: !p.alive || (p.deaths || 0) > 0,
      deaths: p.deaths || 0,
      result: p.escaped ? 'win' : 'lose',
      itemsCollected: p.stats.items,
      damageTaken: p.stats.damage,
      hintsUsed: p.hintsUsed,
      survivedSeconds: p.diedAt ?? duration,
    }));
    const summary = {
      result,
      duration,
      difficulty: this.difficulty,
      seed: this.seed,
      objectivesCompleted: this.objectives.filter((o) => o.done).length,
      objectivesTotal: this.objectives.length,
      teamLives: this.teamLives,
      teamLivesMax: this.teamLivesMax,
      players: players.map(({ userId, ...rest }) => ({ ...rest, registered: !!userId })),
    };
    this.emitAll(EV.GAME_OVER, summary);
    recordMatch({ roomCode: this.code, seed: this.seed, difficulty: this.difficulty, result, duration, playerCount: players.length, objectivesCompleted: summary.objectivesCompleted, players }).catch(() => {});
    if (this.onFinish) this.onFinish(summary);
  }

  stop() {
    this.over = true;
    clearInterval(this.interval);
  }

  // ---------------- istemci istekleri ----------------
  onInteract(pid, msg) {
    const p = this.players.get(pid);
    if (!p || !p.alive || p.escaped || this.over || !msg) return;
    act.handleInteract(this, p, msg);
  }
  onHold(pid, msg) {
    const p = this.players.get(pid);
    if (!p || !p.alive || this.over || !msg) return;
    act.handleHold(this, p, msg);
  }
  onKeypad(pid, msg) {
    const p = this.players.get(pid);
    if (!p || !p.alive || this.over || !msg) return;
    act.handleKeypad(this, p, msg);
  }
  onHint(pid) {
    const p = this.players.get(pid);
    if (!p || this.over) return;
    const h = computeHint(this, p);
    this.emitTo(pid, EV.GAME_HINT, h);
  }
  onInvMove(pid, msg) {
    const p = this.players.get(pid);
    if (!p || !p.alive || this.over) return;
    if (msg && msg.split) p.inv.split(msg.from | 0, msg.to | 0);
    else p.inv.move(msg?.from | 0, msg?.to | 0);
    this.sendInv(p);
  }
  onInvSelect(pid, msg) {
    const p = this.players.get(pid);
    if (!p) return;
    const s = msg?.slot | 0;
    if (s >= 0 && s < GAME.INVENTORY_QUICK) p.selected = s;
  }
  onInvUse(pid, msg) {
    const p = this.players.get(pid);
    if (!p || !p.alive || p.escaped || this.over) return;
    fx.useItem(this, p, msg?.slot | 0, msg || {});
  }
  onInvDrop(pid, msg) {
    const p = this.players.get(pid);
    if (!p || !p.alive || p.escaped || this.over) return;
    fx.dropItem(this, p, msg?.slot | 0, msg || {});
  }
  onInvGive(pid, msg) {
    const p = this.players.get(pid);
    if (!p || !p.alive || this.over) return;
    fx.giveItem(this, p, msg?.slot | 0, String(msg?.to || ''));
  }
  onCancel(pid) {
    const p = this.players.get(pid);
    if (p) this.cancelChannel(p, null);
  }
}

function spawnYaw(W) {
  const s = W.spawn.side;
  // kenardan içeri bakacak şekilde
  if (s === 'N') return Math.PI; // +z yönüne bak
  if (s === 'S') return 0;
  if (s === 'W') return -Math.PI / 2;
  return Math.PI / 2;
}

export { AREA };
