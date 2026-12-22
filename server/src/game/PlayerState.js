import { Inventory } from '../inventory/Inventory.js';

export class PlayerState {
  constructor(member, spawn, D, time) {
    this.id = member.id;
    this.name = member.name;
    this.skin = member.skin;
    this.userId = member.userId;
    this.lvl = 0;
    this.x = spawn.x;
    this.z = spawn.z;
    this.yaw = 0;
    this.pitch = 0;
    this.crouch = false;
    this.running = false;
    this.moving = false;
    this.flashlight = false;
    this.battery = 100;
    this.lighterOn = false;
    this.lighterFuel = 150;
    this.health = D.maxHealth;
    this.maxHealth = D.maxHealth;
    this.stamina = 100;
    this.exhausted = false;
    this.bleeding = false;
    this.alive = true;
    this.escaped = false;
    this.hidden = -1;
    this.channel = null;
    this.inv = new Inventory();
    this.inv.add('flashlight');
    this.selected = 0;
    this.connected = true;
    this.moveBudget = 1;
    this.lastMoveT = time;
    this.stepAcc = 0;
    this.speaking = false;
    this.radioTalk = false;
    this.knockT = 0;
    this.invulnT = 0;
    this.hintsUsed = 0;
    this.hintAt = -999;
    this.shownHints = new Map();
    this.scareAt = time + D.scareMin * 0.6 + Math.random() * (D.scareMax - D.scareMin);
    this.stats = { items: 0, damage: 0 };
    this.diedAt = null;
    this.deaths = 0;
    this.respawnAt = null;
    this.spectating = null;
    this.lastHurtEmit = 0;
    this.farHintAt = -999;
  }

  get held() {
    const s = this.inv.slots[this.selected];
    return s ? s.type : '';
  }

  flags() {
    return (
      (this.crouch ? 1 : 0) |
      (this.running ? 2 : 0) |
      (this.moving ? 4 : 0) |
      (this.flashlight ? 8 : 0) |
      (this.lighterOn ? 16 : 0) |
      (this.hidden >= 0 ? 32 : 0) |
      (!this.alive ? 64 : 0) |
      (this.speaking ? 128 : 0) |
      (this.channel ? 256 : 0) |
      (this.escaped ? 512 : 0) |
      (!this.connected ? 1024 : 0) |
      (this.radioTalk ? 2048 : 0)
    );
  }

  snapshot() {
    return [
      this.id,
      this.lvl,
      Math.round(this.x * 100) / 100,
      Math.round(this.z * 100) / 100,
      Math.round(this.yaw * 100) / 100,
      Math.round(this.pitch * 100) / 100,
      this.flags(),
      this.held,
      Math.round(this.health),
      this.hidden,
      this.channel ? this.channel.kind : '',
      this.spectating || '',
    ];
  }

  selfState(now = null) {
    return {
      hp: Math.round(this.health),
      maxHp: this.maxHealth,
      st: Math.round(this.stamina),
      bat: Math.round(this.battery * 10) / 10,
      fuel: Math.round(this.lighterFuel),
      bleed: this.bleeding,
      fl: this.flashlight,
      lt: this.lighterOn,
      hid: this.hidden,
      alive: this.alive,
      esc: this.escaped,
      lvl: this.lvl,
      ch: this.channel ? { kind: this.channel.kind, label: this.channel.label, t: this.channel.t, total: this.channel.total } : null,
      ex: this.exhausted,
      rs: this.respawnAt != null && now != null ? Math.max(0, Math.round((this.respawnAt - now) * 10) / 10) : null,
      spec: this.spectating || null,
      deaths: this.deaths || 0,
    };
  }
}
