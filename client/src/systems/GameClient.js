// Oyun içi orkestratör: dünya, yerel oyuncu, uzak oyuncular, yaratıklar, ağ olayları, HUD ve kaplamalar.
import * as THREE from 'three';
import { EV, GE, GAME, ITEMS, getDifficulty, countWalls, ZONE_NAME } from '@grim/shared';
import { WorldView } from '../world/WorldView.js';
import { LocalPlayer } from '../player/LocalPlayer.js';
import { ViewModel } from '../player/ViewModel.js';
import { RemotePlayers, CreatureViews, PFLAGS } from '../multiplayer/EntityViews.js';
import { Interaction } from './Interaction.js';
import { ScareFX } from './ScareFX.js';
import { JumpScare } from './JumpScare.js';
import { audio } from '../audio/AudioEngine.js';
import { HUD } from '../ui/HUD.js';
import { InventoryUI, NoteOverlay, MapOverlay, KeypadOverlay, PauseMenu } from '../ui/Overlays.js';
import { settings } from '../core/Settings.js';

export class GameClient {
  constructor(app, start, W) {
    this.app = app;
    this.net = app.net;
    this.input = app.input;
    this.voice = app.voice;
    this.selfId = start.selfId;
    this.D = getDifficulty(start.difficulty);
    this.difficulty = start.difficulty;
    this.W = W;
    this.offs = [];
    this.world = new WorldView(W, (p, t) => app.loading?.progress(0.55 + p * 0.4, t));
    this.doorState = W.doors.map(() => ({ open: false }));
    this.doorDyn = W.doors.map((d) => ({ open: false, lock: !!d.lock, hidden: d.hidden }));
    this.portalDyn = W.portals.map((p) => !!p.lock);
    this.machineDyn = W.machines.map(() => ({ progress: 0, done: false }));
    this.power = false;
    this.inv = [];
    this.selected = 0;
    this.playersInfo = new Map(start.players.map((p) => [p.id, p]));
    this.selfInfo = this.playersInfo.get(this.selfId) || { skin: 0, name: '?' };
    this.player = new LocalPlayer(this);
    const sp = W.spawnPoints[[...this.playersInfo.keys()].indexOf(this.selfId) % W.spawnPoints.length] || W.spawn;
    this.player.setPosition(sp.x, sp.z, 0);
    this.player.yaw = { N: Math.PI, S: 0, W: -Math.PI / 2, E: Math.PI / 2 }[W.spawn.side] ?? 0;
    this.world.scene.add(this.player.camera);
    this.view = new ViewModel(this.player.camera, this.selfInfo.skin);
    this.app.renderer.fx.setOverlay(this.view.scene, this.view.camera);
    this.remotes = new RemotePlayers(this);
    for (const [id, info] of this.playersInfo) if (id !== this.selfId) this.remotes.ensure(id, info);
    this.creatures = new CreatureViews(this);
    this.interaction = new Interaction(this);
    this.scares = new ScareFX(this);
    this.jump = new JumpScare(this);
    this.teamLives = 5;
    this.teamLivesMax = 5;
    this.deathSeq = 0;
    this.lastRows = new Map();
    this.hud = new HUD(this);
    this.invUI = new InventoryUI(this);
    this.note = new NoteOverlay(this);
    this.map = new MapOverlay(this);
    this.keypad = new KeypadOverlay(this);
    this.pause = new PauseMenu(this);
    this.serverT = start.time || 0;
    this.clockOffset = null;
    this.selfState = { hp: 100, maxHp: 100, st: 100, bat: 100 };
    this.objectives = [];
    this.applyDynamic(start.dynamic);
    this.world.setLevel(0);
    this.app.renderer.setView(this.world.scene, this.player.camera);
    this.bindNet();
    this.bindInput();
    this.envT = 0;
    this.fear = 0;
    this.spectate = null;
    this.over = false;
    audio.setEnvironment({ indoor: false, underground: false, power: false });
    this.tension = audio.loop('amb:tension', 'tension', { volume: 0 });
    this.hud.setObjectives(this.objectives);
    this.hud.setPlayers(this.playersInfo.size);
    this.hud.toast(this.difficulty === 'hard' ? 'ZOR mod: Yaratıklar daha dikkatli, piller nadir.' : 'Kaçış yolunu bulun. Birlikte kalın.', 'info');
    if (this.voice && this.voice.state === 'live') this.voice.syncPeers(this.selfId, [...this.playersInfo.keys()]);
  }

  // ---------------- dinamik durum ----------------
  applyDynamic(dyn) {
    if (dyn.team) {
      this.teamLives = dyn.team.lives;
      this.teamLivesMax = dyn.team.max;
      this.hud.setTeam(dyn.team.lives, dyn.team.max, false);
    }
    if (dyn.threat) this.hud.setThreat(dyn.threat, false);
    if (!dyn) return;
    for (const [id, open, lock, hidden] of dyn.doors) this.applyDoor(id, !!open, !!lock, !!hidden, false);
    for (const [id, lock] of dyn.portals) this.applyPortal(id, !!lock);
    for (const [id, progress, done, jammed] of dyn.machines) {
      this.machineDyn[id] = { progress, done: !!done, jammed: !!jammed };
      this.world.setMachine(id, progress, !!done);
      if (jammed) this.world.setLever(id, true, true);
    }
    for (const g of [...this.world.items.keys()]) this.world.removeItem(g);
    for (const it of dyn.items) this.world.addItem(it);
    for (const l of dyn.lights) this.world.addLight(l);
    for (const s of dyn.sensors) this.world.addSensor(s);
    if (dyn.power) this.setPower(true, false);
    this.objectives = dyn.objectives || [];
    if (dyn.escapeOpen) this.world.setEscapeOpen();
    for (const id of dyn.banished || []) this.creatures.hide(id);
    if ((dyn.banished || []).length) this.world.banish();
  }

  applyDoor(id, open, lock, hidden, sound = true, extra = {}) {
    const prev = this.doorDyn[id];
    this.doorDyn[id] = { open, lock, hidden };
    this.doorState[id].open = open;
    this.world.setDoor(id, open, lock, hidden, !!extra.slam);
    if (!sound || !prev || prev.open === open) return;
    const d = this.W.doors[id];
    const pos = { x: d.x + 0.5, y: GAME.LEVEL_Y[d.lvl] + 1.2, z: d.z + 0.5 };
    if (d.lvl !== this.player.lvl) return;
    const muffle = this.muffleTo(d.x + 0.5, d.z + 0.5, d.lvl);
    if (extra.slam) audio.play('door_slam', { pos, volume: 1, muffle });
    else if (d.kind === 'gate') audio.play('gate_open', { pos, volume: 1, muffle });
    else audio.play(open ? 'door_open' : 'door_close', { pos, volume: 0.9, muffle, rate: d.kind === 'metal' || d.kind === 'security' || d.kind === 'vault' ? 0.75 : 0.9 + Math.random() * 0.2 });
  }

  applyPortal(id, locked) {
    this.portalDyn[id] = locked;
    this.world.setPortalLock(id, locked);
  }

  setPower(on, announce = true) {
    this.power = on;
    this.world.setPower(on);
    if (announce) audio.play('power_on', { volume: 1 });
    this.updateEnvironment(true);
  }

  hasItem(type) {
    return this.inv.some((s) => s && s.type === type);
  }

  muffleTo(x, z, lvl) {
    if (lvl !== this.player.lvl) return 0.95;
    const w = countWalls(this.W.levels[lvl], this.doorState, this.player.x, this.player.z, x, z, 3);
    return Math.min(0.9, w * 0.33);
  }

  soundAt(name, lvl, x, z, opts = {}) {
    if (lvl !== this.player.lvl) return;
    audio.play(name, { pos: { x, y: GAME.LEVEL_Y[lvl] + (opts.y ?? 1), z }, muffle: this.muffleTo(x, z, lvl), ...opts });
  }

  // ---------------- ağ ----------------
  bindNet() {
    const on = (ev, fn) => this.offs.push(this.net.on(ev, fn));
    on(EV.GAME_SNAPSHOT, (s) => this.onSnapshot(s));
    on(EV.GAME_SELF, (s) => this.onSelf(s));
    on(EV.INV_STATE, (s) => this.onInventory(s));
    on(EV.GAME_EVENT, (e) => this.onEvent(e));
    on(EV.GAME_CORRECT, (c) => this.player.correct(c.x, c.z, c.lvl));
    on(EV.GAME_HINT, (h) => {
      this.hud.hint(h.text, h.remaining);
      audio.uiSound('hint');
    });
    on(EV.GAME_START, (s) => this.onRestart(s));
    on(EV.ROOM_STATE, (r) => {
      this.hud.setPlayers(r.players.filter((p) => p.connected).length);
      if (this.voice && this.voice.state === 'live') this.voice.syncPeers(this.selfId, r.players.filter((p) => p.connected).map((p) => p.id));
    });
  }

  onRestart(s) {
    // yeniden bağlanma: tam durum
    this.applyDynamic(s.dynamic);
    this.hud.toast('Bağlantı yeniden kuruldu.', 'success');
  }

  onSnapshot(s) {
    const now = performance.now() / 1000;
    const off = s.t - now;
    this.clockOffset = this.clockOffset === null ? off : this.clockOffset + (off - this.clockOffset) * 0.05;
    this.serverT = s.t;
    this.lastRows = new Map(s.p.map((a) => [a[0], a]));
    // beni izleyen seyirciler (sunucu senkronu)
    this.hud.setWatchers(s.p.filter((a) => a[11] === this.selfId).map((a) => this.playersInfo.get(a[0])?.name).filter(Boolean));
    for (const arr of s.p) {
      if (arr[0] === this.selfId) {
        const fl = arr[6];
        this.selfFlags = fl;
        if (this.player.lvl !== arr[1]) {
          /* seviye değişimi TELEPORT olayıyla gelir */
        }
        continue;
      }
      if (!this.playersInfo.has(arr[0])) continue;
      this.remotes.ensure(arr[0], this.playersInfo.get(arr[0]));
      this.remotes.push(s.t, arr);
    }
    const ids = new Set(s.p.map((a) => a[0]));
    for (const id of [...this.remotes.map.keys()]) if (!ids.has(id)) this.remotes.remove(id);
    for (const arr of s.c) this.creatures.push(s.t, arr);
  }

  onSelf(st) {
    const p = this.player;
    const prevHp = this.selfState.hp;
    this.selfState = st;
    p.battery = st.bat;
    p.lighterFuel = st.fuel;
    if (!st.fl && p.flashOn && st.bat <= 0) p.flashOn = false;
    if (!st.lt && p.lighterOn && st.fuel <= 0) p.lighterOn = false;
    p.stamina = p.stamina * 0.7 + st.st * 0.3;
    p.exhausted = st.ex;
    p.channel = st.ch;
    p.dead = !st.alive;
    p.escaped = st.esc;
    this.hud.setRespawn(st.alive || st.esc ? null : st.rs, this.teamLives);
    if (!st.alive && st.spec && !this.spectate) this.spectate = st.spec;
    if (p.hidden !== st.hid) {
      p.hidden = st.hid;
    }
    if (st.lvl !== p.lvl && st.alive) {
      p.lvl = st.lvl;
      this.onLevelChanged(st.lvl);
    }
    if (st.hp < prevHp - 0.5) this.app.renderer.fx.state.damage = Math.min(1, (prevHp - st.hp) / 40 + 0.3);
    this.hud.setVitals(st, this.statusText());
    this.hud.setChannel(st.ch);
  }

  onInventory(s) {
    this.inv = s.slots;
    this.selected = s.selected ?? this.selected;
    this.hud.setHotbar(this.inv, this.selected);
    this.invUI.refresh();
    this.view.hasFlashlight = this.hasItem('flashlight');
    const sel = this.inv[this.selected];
    this.view.setHeld(sel ? sel.type : '');
    if (!this.hasItem('flashlight')) this.player.flashOn = false;
    if (!this.hasItem('lighter')) this.player.lighterOn = false;
  }

  onEvent(e) {
    const p = this.player;
    switch (e.type) {
      case GE.DOOR:
        this.applyDoor(e.id, e.open, e.lock, e.hidden, true, e);
        if (e.unlocked) this.soundAt('unlock', this.W.doors[e.id].lvl, this.W.doors[e.id].x + 0.5, this.W.doors[e.id].z + 0.5);
        break;
      case GE.PORTAL:
        this.applyPortal(e.id, e.lock);
        break;
      case GE.ITEM_SPAWN:
        this.world.addItem(e.item);
        break;
      case GE.ITEM_REMOVE: {
        const g = this.world.items.get(e.id);
        // toplama animasyonu: eşya toplayana doğru uçar
        let to = null;
        if (e.by === this.selfId) to = { x: p.camera.position.x, y: p.camera.position.y - 0.35, z: p.camera.position.z };
        else {
          const r = this.remotes.map.get(e.by);
          if (r?.cur) to = { x: r.cur.x, y: GAME.LEVEL_Y[r.cur.lvl] + 1.1, z: r.cur.z };
        }
        this.world.removeItem(e.id, to);
        if (e.by === this.selfId && g) {
          this.view.pickup();
          this.hud.pickupFlash(g.userData.item.type);
        }
        break;
      }
      case GE.ITEM_MOVE:
        this.world.moveItem(e.id, e.x, e.y, e.z);
        break;
      case GE.MACHINE:
        this.machineDyn[e.id] = { ...this.machineDyn[e.id], progress: e.progress, done: e.done };
        this.world.setMachine(e.id, e.progress, e.done);
        break;
      case GE.POWER:
        this.setPower(e.on);
        break;
      case GE.LEVER:
        this.machineDyn[e.id] = { ...this.machineDyn[e.id], jammed: this.machineDyn[e.id]?.jammed || e.jammed };
        this.world.setLever(e.id, e.held, e.jammed);
        break;
      case GE.SOUND: {
        if (e.self) {
          if (e.sound) audio.play(e.sound, { volume: 0.8 });
          break;
        }
        if (e.except === this.selfId) break;
        if (e.sound === 'music_box' || e.sound === 'recorder_steps') this.soundAt(e.sound, e.lvl, e.x, e.z, { y: 0.1, volume: 1, refDist: 3, maxDist: 80 });
        else this.soundAt(e.sound, e.lvl, e.x, e.z, { volume: 1 });
        if (e.sound === 'gate_open') this.world.setEscapeOpen();
        break;
      }
      case GE.OBJECTIVE:
        this.objectives = e.objectives;
        this.hud.setObjectives(this.objectives, e.done);
        if (e.done) {
          audio.uiSound('objective');
          this.hud.banner('GÖREV TAMAMLANDI', e.text);
        }
        break;
      case GE.PLAYER_HURT:
        if (e.pid === this.selfId) {
          p.shake = Math.max(p.shake, e.drain ? 0.4 : 1.2);
          this.app.renderer.fx.state.damage = 1;
          if (!e.drain) audio.play('door_slam', { volume: 0.5, rate: 1.4 });
          p.knockT = e.drain ? 0 : 0.6;
        } else this.soundAt('drop', e.lvl, e.x, e.z, { volume: 0.6 });
        break;
      case GE.JUMPSCARE:
        if (e.lethal) this.deathSeq = 2.4;
        this.jump.play(e);
        break;
      case GE.PLAYER_DEAD:
        if (e.lives != null) this.teamLives = e.lives;
        if (e.pid === this.selfId) {
          p.dead = true;
          p.flashOn = false;
          this.hud.death(e.by, e.lives, this.teamLivesMax, e.respawnIn);
          if (!this.jump.active) audio.play('stinger', { volume: 0.8 });
          audio.play('heartbeat', { volume: 0.6, rate: 0.6 });
          this.app.renderer.fx.state.fear = 1;
          this.deathSeq = Math.max(this.deathSeq, 1.6);
          this.spectate = null;
          this.cycleSpectate(1);
        } else if (e.left) {
          this.hud.toast(`${this.playersInfo.get(e.pid)?.name || 'Bir oyuncu'} oyundan ayrıldı.`, 'warn');
          this.remotes.remove(e.pid);
        } else {
          this.hud.toast(e.lives != null ? `${e.name} öldü… Takım hakkı: ${e.lives}/${this.teamLivesMax}` : `${e.name} öldü…`, 'danger');
          this.soundAt('distant_scream', e.lvl, e.x, e.z, { volume: 1, maxDist: 120 });
        }
        break;
      case GE.TEAM_LIVES:
        this.teamLives = e.lives;
        this.teamLivesMax = e.max;
        this.hud.setTeam(e.lives, e.max, true);
        break;
      case GE.PLAYER_RESPAWN:
        if (e.pid === this.selfId) {
          const lvlChanged = p.lvl !== e.lvl;
          p.dead = false;
          p.setPosition(e.x, e.z, e.lvl);
          if (lvlChanged) this.onLevelChanged(e.lvl);
          this.spectate = null;
          this.deathSeq = 0;
          this.app.renderer.fx.state.blackout = 0.8;
          this.hud.respawned(this.teamLives, this.teamLivesMax);
          audio.play('heartbeat', { volume: 0.5 });
        } else this.hud.toast(`${e.name} yeniden doğdu.`, 'success');
        break;
      case GE.THREAT: {
        const changed = this.threatPhase != null && e.phase !== this.threatPhase;
        this.threatPhase = e.phase;
        this.hud.setThreat(e, changed);
        if (changed) audio.play(e.phase >= 3 ? 'warden_breath' : 'metal_groan', { volume: 0.22 + e.phase * 0.06 });
        break;
      }
      case GE.PLAYER_ESCAPED:
        this.hud.toast(`${e.name} kaçtı!`, 'success');
        break;
      case GE.SCARE:
        this.scares.run(e);
        break;
      case GE.LIGHT_SPAWN:
        this.world.addLight(e.light);
        this.soundAt(e.light.kind === 'glow' ? 'glow_crack' : 'lighter_flick', e.light.lvl, e.light.x, e.light.z, { y: 0.2 });
        break;
      case GE.LIGHT_REMOVE:
        this.world.removeLight(e.id);
        break;
      case GE.SENSOR:
        this.world.addSensor(e.sensor);
        break;
      case GE.SENSOR_ALERT:
        audio.play('beep_no', { volume: 0.6 });
        this.hud.toast(`Sensör uyarısı: ${e.zone} — bir şey hareket ediyor!`, 'danger');
        break;
      case GE.FLASH:
        if (e.lvl === p.lvl && Math.hypot(e.x - p.x, e.z - p.z) < 18) {
          this.app.renderer.fx.state.flash = e.pid === this.selfId ? 0.6 : 0.35;
          this.soundAt('camera_flash', e.lvl, e.x, e.z);
        }
        break;
      case GE.STUN:
        this.soundAt('distant_scream', e.lvl, e.x, e.z, { volume: 1, maxDist: 200 });
        break;
      case GE.BANISH:
        this.world.banish();
        for (const c of this.creatures.map.values()) if (c.type === 'hollow') {
          c.banished = true;
          c.loop?.stop();
          c.loop = null;
        }
        audio.play('hollow_attack', { volume: 0.8 });
        break;
      case GE.TOAST:
        this.hud.toast(e.text, e.tone);
        break;
      case GE.NOTE:
        this.note.show(e);
        break;
      case GE.MAP:
        this.map.reveal(e);
        this.map.show();
        break;
      case GE.TELEPORT:
        p.setPosition(e.x, e.z, e.lvl);
        this.onLevelChanged(e.lvl, e.kind);
        break;
      case GE.HIDE:
        if (e.pid === this.selfId) {
          p.hidden = e.hide;
          if (e.hide >= 0) {
            const h = this.W.hides[e.hide];
            audio.play(h.type === 'wardrobe' || h.type === 'locker' ? 'door_close' : 'pickup_cloth', { volume: 0.5, rate: 1.3 });
          } else if (e.forced) {
            p.shake = 1.5;
          }
        }
        break;
      case GE.CREATURE_SPOT:
        if (e.close) {
          audio.play('stinger', { volume: 0.9 });
          p.shake = 0.8;
          this.app.renderer.fx.state.fear = 1;
        }
        break;
      case 'keypad':
        this.keypad.show(e.machine, e.length);
        break;
      case 'keypad_result':
        this.keypad.result(e.ok);
        break;
      case 'toggle_flashlight':
        this.toggleFlashlight();
        break;
      case 'toggle_lighter':
        p.lighterOn = !p.lighterOn;
        audio.play('lighter_flick', { volume: 0.6 });
        break;
      default:
        if (e.type && e.type.endsWith && e.type.endsWith('_attack')) break;
    }
  }

  onLevelChanged(lvl, kind) {
    this.world.setLevel(lvl);
    this.app.renderer.fx.state.blackout = 1;
    if (kind) audio.play(kind === 'well' ? 'rope_climb' : kind === 'hatch' ? 'hatch' : 'stairs', { volume: 0.8 });
    this.updateEnvironment(true);
  }

  updateEnvironment(force) {
    const p = this.player;
    const L = this.W.levels[p.lvl];
    const i = L.i(Math.floor(p.x), Math.floor(p.z));
    const indoor = !!L.indoor[i];
    const key = `${p.lvl}:${indoor}:${this.power}`;
    if (!force && key === this.envKey) return;
    this.envKey = key;
    audio.setEnvironment({ indoor, underground: p.lvl === 1, power: this.power });
  }

  statusText() {
    const p = this.player;
    if (p.dead) return { text: 'ÖLÜ', tone: 'danger' };
    if (p.escaped) return { text: 'KAÇTI', tone: 'success' };
    if (p.hidden >= 0) return { text: 'SAKLANIYOR', tone: 'ok' };
    if (this.selfState.bleed) return { text: 'KANAMA', tone: 'danger' };
    if (this.fear > 0.65) return { text: 'TEHLİKE', tone: 'danger' };
    if (this.fear > 0.3) return { text: 'TEDİRGİN', tone: 'warn' };
    if (p.running) return { text: 'GÜRÜLTÜLÜ', tone: 'warn' };
    if (p.crouch) return { text: 'SESSİZ', tone: 'ok' };
    return { text: 'SAKİN', tone: 'calm' };
  }

  // ---------------- giriş ----------------
  toggleFlashlight() {
    const p = this.player;
    if (!this.hasItem('flashlight')) return this.hud.toast('El fenerin yok.', 'warn');
    if (p.battery <= 0 && !p.flashOn) return this.hud.toast('Pil bitti. Yeni bir pil bul (I).', 'warn');
    p.flashOn = !p.flashOn;
    audio.play('flashlight_click', { volume: 0.7 });
  }

  overlayOpen() {
    return this.invUI.open || this.note.open || this.map.open || this.keypad.open || this.pause.open;
  }

  bindInput() {
    const input = this.input;
    this.offs.push(
      input.on((type, code) => {
        if (this.over) return;
        if (type === 'lock') {
          if (!code && !this.overlayOpen() && !this.ignoreUnlock) this.pause.show();
          this.ignoreUnlock = false;
          return;
        }
        if (type === 'up') {
          if (code === 'KeyE' && this.holdingLever !== undefined) {
            this.net.emit(EV.GAME_HOLD, { id: this.holdingLever, on: false });
            this.holdingLever = undefined;
          }
          if (code === 'KeyV') this.voice?.setPTT(false);
          if (code === 'KeyT') this.voice?.setRadio(false);
          return;
        }
        if (type !== 'down') return;
        if (code === 'Escape') {
          if (this.overlayOpen()) this.closeOverlays();
          return;
        }
        if (code === 'KeyI' || code === 'Tab') {
          if (this.invUI.open) this.closeOverlays();
          else if (!this.overlayOpen() && !this.player.dead) {
            this.ignoreUnlock = true;
            this.input.unlock();
            this.invUI.show();
          }
          return;
        }
        if (this.overlayOpen()) return;
        const p = this.player;
        if (p.dead) {
          if (code === 'Space' || code === 'KeyE' || code === 'ArrowRight' || code === 'KeyD') this.cycleSpectate(1);
          if (code === 'ArrowLeft' || code === 'KeyQ' || code === 'KeyA') this.cycleSpectate(-1);
          return;
        }
        switch (code) {
          case 'KeyF':
            this.toggleFlashlight();
            break;
          case 'KeyE':
            this.interact(false);
            break;
          case 'KeyR':
            this.interact(true);
            break;
          case 'KeyH':
            this.net.emit(EV.GAME_HINT, {});
            break;
          case 'KeyM':
            if (this.map.known()) this.map.show();
            else this.hud.toast('Haritan yok. Eski harita ya da harita parçaları bul.', 'info');
            break;
          case 'KeyG': {
            const s = this.inv[this.selected];
            if (s) this.net.emit(EV.INV_DROP, { slot: this.selected });
            break;
          }
          case 'KeyV':
            this.voice?.setPTT(true);
            break;
          case 'KeyT':
            if (this.hasItem('radio')) this.voice?.setRadio(true);
            else this.hud.toast('Telsizle konuşmak için bir telsiz gerekiyor.', 'warn');
            break;
          case 'KeyX':
            if (p.channel) this.net.emit(EV.INV_CANCEL, {});
            break;
          default:
            if (code.startsWith('Digit')) {
              const n = Number(code.slice(5)) - 1;
              if (n >= 0 && n < GAME.INVENTORY_QUICK) this.select(n);
            }
        }
      }),
    );
    this.app.canvas.addEventListener('click', this.onCanvasClick = () => {
      if (this.over || this.overlayOpen()) return;
      if (!this.input.locked) this.input.lock();
    });
  }

  select(n) {
    this.selected = n;
    this.net.emit(EV.INV_SELECT, { slot: n });
    this.hud.setHotbar(this.inv, n);
    const s = this.inv[n];
    this.view.setHeld(s ? s.type : '');
    audio.uiSound('ui_click');
  }

  useSelected() {
    const s = this.inv[this.selected];
    if (!s) return;
    if (s.type === 'flashlight') return this.toggleFlashlight();
    this.view.use();
    this.net.emit(EV.INV_USE, { slot: this.selected });
  }

  interact(alt) {
    const t = this.interaction.target;
    if (!t) return;
    if (t.kind === 'unhide') return this.net.emit(EV.GAME_INTERACT, { kind: 'unhide' });
    if (t.kind === 'machine' && t.m.type === 'lever' && !alt) {
      this.holdingLever = t.id;
      this.net.emit(EV.GAME_HOLD, { id: t.id, on: true });
      return;
    }
    this.net.emit(EV.GAME_INTERACT, { kind: t.kind, id: t.id, alt });
  }

  closeOverlays() {
    this.invUI.hide();
    this.note.hide();
    this.map.hide();
    this.keypad.hide();
    this.pause.hide();
    if (!this.over) this.input.lock();
  }

  cycleSpectate(dir = 1) {
    const alive = [...this.remotes.map.values()].filter((r) => r.cur && !(r.flags & PFLAGS.dead) && !(r.flags & PFLAGS.escaped));
    if (!alive.length) return;
    const i = alive.findIndex((r) => r.id === this.spectate);
    const n = alive.length;
    const next = alive[i < 0 ? 0 : (i + dir + n) % n].id;
    if (next !== this.spectate) {
      this.spectate = next;
      this.net.emit(EV.GAME_SPECTATE, { target: next });
    }
  }

  // ---------------- kare ----------------
  update(dt) {
    const input = this.input;
    const p = this.player;
    if (!this.over) {
      if (input.clicked.has(0) && input.locked && !this.overlayOpen() && !p.dead) this.useSelected();
      if (p.dead && !this.overlayOpen()) {
        if (input.clicked.has(0)) this.cycleSpectate(1);
        if (input.clicked.has(2)) this.cycleSpectate(-1);
      }
      if (input.wheel && input.locked && !this.overlayOpen()) this.select((this.selected + (input.wheel > 0 ? 1 : GAME.INVENTORY_QUICK - 1)) % GAME.INVENTORY_QUICK);
    }
    const frozen = this.overlayOpen() || this.over;
    p.update(dt, input, frozen);
    if (p.dead) this.updateSpectator(dt);
    const now = performance.now() / 1000;
    const renderT = (this.clockOffset ?? 0) + now - GAME.INTERP_DELAY;
    const cam = p.camera;
    this.remotes.update(dt, renderT, cam.position, p.lvl);
    this.creatures.update(dt, renderT, cam.position, p.lvl);
    this.scares.update(dt);
    this.jump.update(dt);
    this.world.update(dt, cam, p.flashlight);
    this.view.update(dt, p, { channel: p.channel?.kind, flashOn: p.flashOn && p.battery > 0, lighterOn: p.lighterOn, env: { hemi: this.world.hemi.intensity, moon: this.world.moon.intensity } });
    // hedef ve istem
    const tgt = frozen || p.dead ? null : this.interaction.update(p, cam);
    this.world.highlightItem(tgt && tgt.kind === 'item' ? tgt.id : null);
    this.hud.setPrompt(this.interaction.describe(tgt));
    // korku seviyesi
    const th = this.creatures.nearestThreat(cam.position, p.lvl);
    const fearTarget = th ? Math.max(0, 1 - th.d / 22) : 0;
    this.fear += (fearTarget - this.fear) * Math.min(1, dt * 1.5);
    const fx = this.app.renderer.fx.state;
    fx.fear = Math.max(fx.fear * 0.97, this.fear * 0.6);
    fx.blackout = Math.max(0, fx.blackout - dt * 1.6);
    // ölüm atmosferi: kısa karanlık, sonra soluk ve kansız seyirci görüntüsü
    if (this.deathSeq > 0) {
      this.deathSeq -= dt;
      fx.blackout = Math.max(fx.blackout, this.deathSeq > 0.9 ? 1 : this.deathSeq / 0.9);
    }
    fx.dead += ((p.dead && !p.escaped ? 0.65 : 0) - fx.dead) * Math.min(1, dt * 1.5);
    this.tension?.setVolume(this.fear * 0.6, 0.6);
    if (this.fear > 0.55) {
      this.heartT = (this.heartT || 0) - dt;
      if (this.heartT <= 0) {
        this.heartT = 0.9 - this.fear * 0.4;
        audio.play('heartbeat', { volume: 0.25 + this.fear * 0.35 });
      }
    }
    // ses
    audio.setListener(cam);
    audio.ambientTick(dt, cam.position);
    this.envT -= dt;
    if (this.envT <= 0) {
      this.envT = 0.5;
      this.updateEnvironment(false);
      this.hud.setZone(ZONE_NAME[this.W.levels[p.lvl].zone[this.W.levels[p.lvl].i(Math.floor(p.x), Math.floor(p.z))]]);
    }
    if (this.voice) {
      const others = new Map();
      for (const r of this.remotes.map.values()) {
        if (!r.cur) continue;
        const L = this.W.levels[r.cur.lvl];
        others.set(r.id, { x: r.cur.x, y: GAME.LEVEL_Y[r.cur.lvl], z: r.cur.z, lvl: r.cur.lvl, dead: !!(r.flags & PFLAGS.dead), radioTalk: !!(r.flags & PFLAGS.radio), walls: r.cur.lvl === p.lvl ? countWalls(L, this.doorState, p.x, p.z, r.cur.x, r.cur.z, 3) : 3 });
      }
      this.voice.update({ selfLvl: p.lvl, selfDead: p.dead, selfRadio: this.hasItem('radio'), others });
      this.hud.setSpeaking(this.voice.speaking, this.voice.state);
    }
    this.hud.update(dt);
  }

  updateSpectator(dt) {
    const p = this.player;
    if (!this.spectate || !this.remotes.map.get(this.spectate)?.cur || this.remotes.map.get(this.spectate).flags & PFLAGS.dead) {
      this.spectate = null;
      this.cycleSpectate();
    }
    const r = this.spectate ? this.remotes.map.get(this.spectate) : null;
    const cam = p.camera;
    if (r && r.cur) {
      if (r.cur.lvl !== p.lvl) {
        p.lvl = r.cur.lvl;
        this.world.setLevel(p.lvl);
      }
      const yaw = r.cur.yaw;
      const tx = r.cur.x + Math.sin(yaw) * 2.2;
      const tz = r.cur.z + Math.cos(yaw) * 2.2;
      cam.position.lerp(new THREE.Vector3(tx, GAME.LEVEL_Y[p.lvl] + 2.3, tz), Math.min(1, dt * 4));
      cam.lookAt(r.cur.x, GAME.LEVEL_Y[p.lvl] + 1.4, r.cur.z);
      const row = this.lastRows.get(r.id);
      this.hud.spectating(this.playersInfo.get(r.id)?.name, row ? { hp: row[8], flags: row[6] } : null, this.spectateTeam());
    } else {
      cam.position.set(p.x, GAME.LEVEL_Y[p.lvl] + 3, p.z);
      cam.rotation.set(-1.2, p.yaw, 0);
      this.hud.spectating(null, null, this.spectateTeam());
    }
  }

  // seyirci panelindeki takım listesi: isim, durum, sağlık
  spectateTeam() {
    const out = [];
    for (const [id, row] of this.lastRows) {
      if (id === this.selfId) continue;
      const f = row[6];
      out.push({ id, name: this.playersInfo.get(id)?.name || '?', hp: row[8], dead: !!(f & PFLAGS.dead), escaped: !!(f & PFLAGS.escaped), hidden: !!(f & PFLAGS.hidden), watched: id === this.spectate });
    }
    return out;
  }

  dispose() {
    this.app.renderer.fx.setOverlay(null);
    for (const off of this.offs) off();
    this.app.canvas.removeEventListener('click', this.onCanvasClick);
    this.hud.destroy();
    this.invUI.destroy();
    this.note.destroy();
    this.map.destroy();
    this.keypad.destroy();
    this.pause.destroy();
    this.creatures.dispose();
    this.player.dispose();
    this.world.dispose();
    audio.stopAll();
  }
}

export { ITEMS };
