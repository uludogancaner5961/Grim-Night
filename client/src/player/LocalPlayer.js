// Birinci şahıs oyuncu: istemci taraflı tahmin (sunucuyla aynı çarpışma kodu), kamera hareketleri,
// gerçek zamanlı el feneri (SpotLight + desen dokusu), çakmak ışığı, saklanma kamerası ve ayak sesleri.
import * as THREE from 'three';
import { GAME, EV, moveBox, SURFACE_OF } from '@grim/shared';
import { settings } from '../core/Settings.js';
import { audio } from '../audio/AudioEngine.js';

function cookieTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.25, '#f2f2f2');
  g.addColorStop(0.42, '#9a9a9a');
  g.addColorStop(0.5, '#d8d8d8');
  g.addColorStop(0.62, '#4a4a4a');
  g.addColorStop(0.85, '#1a1a1a');
  g.addColorStop(1, '#000000');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  // lens kirleri
  for (let k = 0; k < 40; k++) {
    x.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`;
    x.beginPath();
    x.arc(60 + Math.random() * 136, 60 + Math.random() * 136, 2 + Math.random() * 10, 0, Math.PI * 2);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const HIDE_VIEW = {
  wardrobe: { y: 1.55, fwd: 0.05, pitchMin: -0.3, pitchMax: 0.25, yawRange: 0.6 },
  locker: { y: 1.6, fwd: 0.05, pitchMin: -0.3, pitchMax: 0.2, yawRange: 0.5 },
  bed: { y: 0.22, fwd: 0, pitchMin: -0.1, pitchMax: 0.08, yawRange: 1.2 },
  table: { y: 0.55, fwd: 0, pitchMin: -0.25, pitchMax: 0.15, yawRange: 1.4 },
  corner: { y: 0.85, fwd: 0, pitchMin: -0.5, pitchMax: 0.4, yawRange: 2.0 },
  bush: { y: 0.75, fwd: 0, pitchMin: -0.4, pitchMax: 0.4, yawRange: 3.1 },
};

export class LocalPlayer {
  constructor(game) {
    this.g = game;
    this.camera = new THREE.PerspectiveCamera(settings.get('fov'), innerWidth / innerHeight, 0.03, 420);
    this.camera.rotation.order = 'YXZ';
    this.x = 0;
    this.z = 0;
    this.lvl = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.vx = 0;
    this.vz = 0;
    this.crouch = false;
    this.crouchT = 0;
    this.running = false;
    this.moving = false;
    this.bobPhase = 0;
    this.stepAcc = 0;
    this.stamina = 100;
    this.exhausted = false;
    this.flashOn = false;
    this.lighterOn = false;
    this.battery = 100;
    this.hidden = -1;
    this.dead = false;
    this.escaped = false;
    this.channel = null;
    this.knockT = 0;
    this.sendT = 0;
    this.shake = 0;
    this.fear = 0;
    this.landT = 0;
    // el feneri
    this.flashlight = new THREE.SpotLight(0xfff1dc, 0, 34, 0.5, 0.55, 1.35);
    this.flashlight.map = cookieTexture();
    this.flashlight.castShadow = settings.get('shadows') !== 'off';
    this.flashlight.shadow.mapSize.set(1024, 1024);
    this.flashlight.shadow.bias = -0.0006;
    this.flashlight.shadow.camera.near = 0.2;
    this.flashlight.shadow.camera.far = 30;
    this.camera.add(this.flashlight);
    this.flashlight.position.set(0.22, -0.18, -0.15);
    this.flashTarget = new THREE.Object3D();
    this.camera.add(this.flashTarget);
    this.flashlight.target = this.flashTarget;
    this.flashTarget.position.set(0.05, -0.25, -6);
    // çakmak
    this.lighter = new THREE.PointLight(0xff9a40, 0, 6.5, 2);
    this.camera.add(this.lighter);
    this.lighter.position.set(-0.2, -0.15, -0.35);
    // dolaşan kendi bedeninden gelen çok zayıf dolgu ışığı (tamamen siyah ellerin önüne geçer)
    this.ambientFill = new THREE.PointLight(0x8090a8, 0.05, 1.5, 2);
    this.camera.add(this.ambientFill);
    this.offSettings = settings.on((k) => {
      if (k === 'fov') {
        this.camera.fov = settings.get('fov');
        this.camera.updateProjectionMatrix();
      }
      if (k === 'shadows' || k === 'preset') {
        this.flashlight.castShadow = settings.get('shadows') !== 'off';
        const sz = { off: 512, low: 512, medium: 1024, high: 1024, ultra: 2048 }[settings.get('shadows')] || 1024;
        if (this.flashlight.shadow.map) {
          this.flashlight.shadow.map.dispose();
          this.flashlight.shadow.map = null;
        }
        this.flashlight.shadow.mapSize.set(sz, sz);
      }
    });
  }

  dispose() {
    this.offSettings?.();
  }

  setPosition(x, z, lvl) {
    this.x = x;
    this.z = z;
    this.lvl = lvl;
    this.vx = this.vz = 0;
  }

  get eyeY() {
    return GAME.LEVEL_Y[this.lvl] + (1.62 - this.crouchT * 0.55);
  }

  surface() {
    const L = this.g.W.levels[this.lvl];
    return SURFACE_OF[L.tiles[L.i(Math.floor(this.x), Math.floor(this.z))]] || 'dirt';
  }

  update(dt, input, frozen) {
    const g = this.g;
    const sens = 0.0022 * (settings.get('sensitivity') || 1);
    if (input.locked && !frozen) {
      this.yaw -= input.mouseDX * sens;
      this.pitch -= input.mouseDY * sens * (settings.get('invertY') ? -1 : 1);
    }
    // saklanma: kamera sabit, sınırlı bakış
    if (this.hidden >= 0) {
      const h = g.W.hides[this.hidden];
      const hv = HIDE_VIEW[h.type] || HIDE_VIEW.corner;
      const baseYaw = h.prop >= 0 ? (h.rot * Math.PI) / 2 + Math.PI : this.hideYaw ?? this.yaw;
      this.hideYaw ??= baseYaw;
      let dy = this.yaw - baseYaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      dy = Math.max(-hv.yawRange, Math.min(hv.yawRange, dy));
      this.yaw = baseYaw + dy;
      this.pitch = Math.max(hv.pitchMin, Math.min(hv.pitchMax, this.pitch));
      const fx = -Math.sin(baseYaw) * hv.fwd;
      const fz = -Math.cos(baseYaw) * hv.fwd;
      this.camera.position.set(h.x + fx, GAME.LEVEL_Y[this.lvl] + hv.y + Math.sin(performance.now() / 900) * 0.006, h.z + fz);
      this.camera.rotation.set(this.pitch, this.yaw, 0);
      this.updateLights(dt);
      this.moving = this.running = false;
      this.sendInput(dt);
      return;
    }
    this.hideYaw = null;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));
    if (this.dead || this.escaped) return;
    // hareket
    const canMove = !frozen && !(this.channel && this.channel.still !== false) && this.knockT <= 0;
    this.knockT = Math.max(0, this.knockT - dt);
    let ix = 0;
    let iz = 0;
    if (canMove) {
      if (input.down('KeyW')) iz -= 1;
      if (input.down('KeyS')) iz += 1;
      if (input.down('KeyA')) ix -= 1;
      if (input.down('KeyD')) ix += 1;
    }
    const wantCrouch = canMove && (input.down('ControlLeft') || input.down('ControlRight') || input.down('KeyC'));
    this.crouch = wantCrouch;
    this.crouchT += ((this.crouch ? 1 : 0) - this.crouchT) * Math.min(1, dt * 9);
    const len = Math.hypot(ix, iz);
    const wantRun = (input.down('ShiftLeft') || input.down('ShiftRight')) && !this.crouch && !this.exhausted && this.stamina > 1 && iz < 0;
    let speed = this.crouch ? GAME.CROUCH_SPEED : wantRun ? GAME.RUN_SPEED : GAME.WALK_SPEED;
    if (g.selfState && g.selfState.hp < 30) speed *= 0.85;
    let wx = 0;
    let wz = 0;
    if (len > 0) {
      ix /= len;
      iz /= len;
      const s = Math.sin(this.yaw);
      const c = Math.cos(this.yaw);
      wx = (ix * c + iz * s) * speed;
      wz = (-ix * s + iz * c) * speed;
    }
    const acc = len > 0 ? 14 : 10;
    this.vx += (wx - this.vx) * Math.min(1, dt * acc);
    this.vz += (wz - this.vz) * Math.min(1, dt * acc);
    const L = g.W.levels[this.lvl];
    const ox = this.x;
    const oz = this.z;
    [this.x, this.z] = moveBox(L, g.doorState, this.x, this.z, this.vx * dt, this.vz * dt, GAME.PLAYER_RADIUS);
    const moved = Math.hypot(this.x - ox, this.z - oz);
    const spd = moved / Math.max(dt, 1e-4);
    this.moving = spd > 0.35;
    this.running = wantRun && this.moving && spd > GAME.WALK_SPEED * 1.08;
    // dayanıklılık tahmini (sunucu doğrular)
    const D = g.D;
    if (this.running) {
      this.stamina = Math.max(0, this.stamina - D.staminaDrain * dt);
      if (this.stamina <= 0) this.exhausted = true;
    } else this.stamina = Math.min(100, this.stamina + D.staminaRegen * dt * (this.moving ? 1 : 1.6));
    if (this.exhausted && this.stamina > 30) this.exhausted = false;
    // kafa sallanması
    if (this.moving) this.bobPhase += moved * (this.running ? 2.2 : this.crouch ? 3.2 : 2.6);
    const bobAmt = this.moving ? (this.running ? 0.055 : this.crouch ? 0.02 : 0.032) : 0;
    this.bobY = Math.abs(Math.sin(this.bobPhase)) * bobAmt;
    this.bobX = Math.cos(this.bobPhase) * bobAmt * 0.6;
    // ayak sesleri
    this.stepAcc += moved;
    const stepLen = this.running ? 1.5 : this.crouch ? 0.8 : 1.1;
    if (this.stepAcc >= stepLen) {
      this.stepAcc = 0;
      const vol = this.running ? 0.7 : this.crouch ? 0.12 : 0.35;
      audio.footstep(this.surface(), vol, null);
      if (this.g.voice && this.running && this.stamina < 35 && Math.random() < 0.3) audio.play('heartbeat', { volume: 0.3 });
    }
    // kamera
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sh = this.shake * this.shake;
    const t = performance.now() / 1000;
    const sway = this.moving ? 0 : Math.sin(t * 0.7) * 0.004;
    this.camera.position.set(this.x + this.bobX * Math.cos(this.yaw), this.eyeY + this.bobY, this.z - this.bobX * Math.sin(this.yaw));
    this.camera.rotation.set(this.pitch + sway + (Math.random() - 0.5) * sh * 0.05, this.yaw + (Math.random() - 0.5) * sh * 0.05, Math.sin(this.bobPhase) * (this.running ? 0.012 : 0.004) + (Math.random() - 0.5) * sh * 0.03);
    this.updateLights(dt);
    this.sendInput(dt);
  }

  updateLights(dt) {
    const t = performance.now() / 1000;
    let inten = 0;
    if (this.flashOn && this.battery > 0 && !(this.channel && (this.channel.kind === 'battery' || this.channel.kind === 'charge'))) {
      inten = 140;
      if (this.battery < 20) {
        inten *= 0.45 + (this.battery / 20) * 0.55;
        if (Math.sin(t * 17) * Math.sin(t * 5.3) > 0.82) inten *= 0.1;
      }
    }
    this.flashlight.intensity += (inten - this.flashlight.intensity) * Math.min(1, dt * 25);
    // fener hedefi hafif gecikmeyle takip eder (el sallanması)
    const lag = this.flashTarget.position;
    lag.x += (0.05 + this.bobX * 2 - lag.x) * Math.min(1, dt * 6);
    lag.y += (-0.25 - this.bobY * 2 - lag.y) * Math.min(1, dt * 6);
    this.lighter.intensity = this.lighterOn ? 2.8 * (0.85 + Math.sin(t * 13) * 0.08 + Math.sin(t * 29) * 0.05) : 0;
  }

  sendInput(dt) {
    this.sendT -= dt;
    if (this.sendT > 0) return;
    this.sendT = 1 / GAME.INPUT_RATE;
    const v = this.g.voice;
    this.g.net.emit(EV.GAME_INPUT, {
      x: +this.x.toFixed(3),
      z: +this.z.toFixed(3),
      lvl: this.lvl,
      yaw: +this.yaw.toFixed(3),
      pitch: +this.pitch.toFixed(3),
      c: this.crouch,
      r: this.running,
      fl: this.flashOn,
      lt: this.lighterOn,
      sp: v ? v.vad() : false,
      rt: v ? v.radioDown : false,
    });
  }

  correct(x, z, lvl) {
    const d = Math.hypot(x - this.x, z - this.z);
    if (lvl !== this.lvl || d > 0.3) {
      this.x = x;
      this.z = z;
      if (lvl !== this.lvl) {
        this.lvl = lvl;
        this.g.onLevelChanged(lvl);
      }
    } else {
      this.x += (x - this.x) * 0.5;
      this.z += (z - this.z) * 0.5;
    }
  }
}
