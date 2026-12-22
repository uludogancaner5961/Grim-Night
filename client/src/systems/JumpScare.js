// Jumpscare sistemi: yaratık oyuncuya saldırdığında o yaratığa özgü, kısa ve her seferinde farklı bir yakın plan
// korku anı. Yaratık modeli kameraya bağlanıp yüzüne doğru atılır; ekranda sarsıntı, renk ayrışması, bozulma,
// parlama ve kararma; ani ses vurgusu ve yaratığın yüzünü aydınlatan titrek bir ışık kullanılır.
//
// - Her yaratığın kendi varyantları vardır ve aynı varyant art arda tekrarlanmaz.
// - Süre 0,9–1,4 sn'dir; yalnızca bakış en fazla 0,35 sn kilitlenir, hareket kilitlenmez.
// - Ayarlar > Efektler: "Korku efekti yoğunluğu" (0–100%) ve "Ani parlamaları azalt".
import * as THREE from 'three';
import { createCharacter } from '../characters/CharacterFactory.js';
import { animatorFor } from '../characters/Animator.js';
import { audio } from '../audio/AudioEngine.js';
import { settings } from '../core/Settings.js';
import { GAME } from '@grim/shared';

const GAME_LEVEL_Y = (lvl) => GAME.LEVEL_Y[lvl] || 0;

// Yaratık yüzünün kök noktasına göre yüksekliği (metre) – kameraya göre hizalamak için
const FACE = { warden: 2.42, crawler: 0.62, mannequin: 1.62, hollow: 2.3 };
const LIGHT = { warden: 0xff5a3a, crawler: 0xffb070, mannequin: 0xe8ecff, hollow: 0x8fd0ff };

const easeIn = (t) => t * t * t;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const clamp01 = (t) => Math.max(0, Math.min(1, t));

// Varyantlar: dur (sn), pose(t) -> {x,y,z,rx,ry,rz, vis}, fx(t, I) -> ekran efektleri, anim, ses zamanlaması
export const VARIANTS = {
  warden: {
    lunge: {
      dur: 1.0,
      anim: 'attack',
      pose: (t) => ({ x: 0, y: 0, z: -2.6 + easeIn(clamp01(t / 0.55)) * 2.05, rx: 0.15 * clamp01(t / 0.55) }),
      hit: 0.55,
    },
    grab: {
      dur: 1.1,
      anim: 'attack',
      pose: (t) => {
        const k = easeOut(clamp01(t / 0.35));
        return { x: 1.4 - k * 1.35, y: -0.05, z: -0.75, ry: 0.9 * (1 - k), rz: -0.12 * (1 - k) };
      },
      turn: 0.32,
      hit: 0.35,
    },
    loom: {
      dur: 1.35,
      anim: 'attack',
      pose: (t) => {
        const rise = easeOut(clamp01(t / 0.75));
        const snap = easeIn(clamp01((t - 0.8) / 0.18));
        return { x: 0, y: -1.3 + rise * 1.3, z: -1.1 + snap * 0.55, rx: -0.35 * (1 - rise) + 0.25 * snap };
      },
      hit: 0.98,
    },
  },
  crawler: {
    pounce: {
      dur: 0.95,
      anim: 'attack',
      pose: (t) => {
        const k = clamp01(t / 0.42);
        return { x: 0, y: -1.35 + Math.sin(k * Math.PI * 0.5) * 1.35, z: -2.2 + easeIn(k) * 1.75, rx: -0.6 + k * 0.6 };
      },
      hit: 0.42,
    },
    skitter: {
      dur: 1.05,
      anim: 'scuttle',
      pose: (t) => {
        const k = clamp01(t / 0.6);
        return { x: Math.sin(k * 22) * 0.6 * (1 - k), y: -0.15, z: -3 + easeIn(k) * 2.5, ry: Math.sin(k * 22) * 0.4 * (1 - k) };
      },
      hit: 0.6,
    },
  },
  mannequin: {
    snap: {
      dur: 1.3,
      anim: 'frozen',
      // ışık her söndüğünde biraz daha yakında
      pose: (t) => {
        const step = t < 0.32 ? 0 : t < 0.64 ? 1 : 2;
        return { x: [0.35, -0.2, 0][step], y: 0, z: [-3.2, -1.9, -0.62][step], rz: [0.1, -0.2, 0.32][step], vis: !((t > 0.28 && t < 0.34) || (t > 0.6 && t < 0.66)) };
      },
      blinks: [0.28, 0.6],
      hit: 0.66,
    },
    tilt: {
      dur: 1.15,
      anim: 'frozen',
      pose: (t) => ({ x: 0, y: 0, z: -0.68, rz: Math.sin(t * 7) * 0.35 * clamp01(t / 0.3), vis: t > 0.12 }),
      hit: 0.12,
      static: true,
    },
  },
  hollow: {
    smoke: {
      dur: 1.3,
      anim: 'attack',
      pose: (t) => ({ x: 0, y: -0.1, z: -1.4 + easeOut(clamp01((t - 0.35) / 0.5)) * 0.85, vis: t > 0.35 }),
      dark: 0.35,
      hit: 0.4,
    },
    loom: {
      dur: 1.2,
      anim: 'attack',
      pose: (t) => {
        const k = easeOut(clamp01(t / 0.6));
        return { x: 0, y: 0.9 - k * 0.95, z: -1.0 + k * 0.35, rx: 0.5 - k * 0.5 };
      },
      hit: 0.6,
    },
  },
};

export class JumpScare {
  constructor(game) {
    this.g = game;
    this.cache = new Map();
    this.last = new Map();
    this.cur = null;
    this.lookLock = 0;
    // Yüzü aydınlatan ışık sabit ışık havuzundan gelir: sahneye ışık eklemek bütün shader'ları yeniden
    // derletir ve oyunu dondurur.
    this.lightPos = new THREE.Vector3();
    this.lightSrc = { x: 0, y: 0, z: 0, lvl: 0, color: 0xffffff, intensity: 0, distance: 3.4, priority: 10, active: () => !!this.cur && this.lightSrc.intensity > 0, factor: () => 1 };
    game.world.pool.add(this.lightSrc);
    this.prewarm();
  }

  // Yaratık modellerini yükleme sırasında bir kez derle: ilk jumpscare'de ya da yaratık ilk kez göründüğünde
  // shader derlemesi yüzünden takılma olmasın.
  prewarm() {
    const cam = this.g.player.camera;
    const added = [];
    try {
      for (const type of Object.keys(VARIANTS)) {
        const c = this.character(type);
        c.ch.root.position.set(0, -1, -3);
        cam.add(c.ch.root);
        added.push(c.ch.root);
      }
      this.g.app.renderer.r.compile(this.g.world.scene, cam);
    } catch {
      /* derleme ilk karede yapılır */
    } finally {
      // ne olursa olsun modeller kameradan kaldırılır (kameranın önünde asılı kalmasınlar)
      for (const r of added) cam.remove(r);
    }
  }

  // Güvenlik: oynayan bir jumpscare yokken hiçbir yaratık modeli kameraya bağlı kalmamalı
  detachStray() {
    for (const c of this.cache.values()) if (c.ch.root.parent && (!this.cur || this.cur.c !== c)) c.ch.root.parent.remove(c.ch.root);
  }

  intensity() {
    const v = Number(settings.get('scareIntensity'));
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
  }

  character(type) {
    let c = this.cache.get(type);
    if (!c) {
      const ch = createCharacter(type);
      ch.root.traverse((o) => {
        if (o.isMesh) {
          o.frustumCulled = false;
          o.castShadow = false;
          o.renderOrder = 10;
        }
      });
      c = { ch, an: animatorFor(ch) };
      this.cache.set(type, c);
    }
    return c;
  }

  pick(type) {
    const list = Object.keys(VARIANTS[type] || VARIANTS.warden);
    const prev = this.last.get(type);
    const options = list.length > 1 ? list.filter((v) => v !== prev) : list;
    const v = options[Math.floor(Math.random() * options.length)];
    this.last.set(type, v);
    return v;
  }

  // ev: { creature, lethal, variant? }
  play(ev) {
    const type = VARIANTS[ev.creature] ? ev.creature : 'warden';
    const variant = ev.variant && VARIANTS[type][ev.variant] ? ev.variant : this.pick(type);
    const V = VARIANTS[type][variant];
    const I = this.intensity();
    const reduceFlash = !!settings.get('reduceFlashes');
    this.stop();
    const cam = this.g.player.camera;
    const c = I > 0.05 ? this.character(type) : null;
    if (c) cam.add(c.ch.root);
    this.lightSrc.color = LIGHT[type] || 0xffffff;
    this.lightSrc.intensity = 0;
    this.cur = { type, variant, V, t: 0, I, reduceFlash, c, lethal: !!ev.lethal, hitDone: false, baseFov: cam.fov };
    this.lookLock = Math.min(0.35, V.turn ?? 0.25);
    audio.play(type + '_attack', { volume: 0.55 + 0.45 * I });
    if (V.static) audio.play('radio_static', { volume: 0.5 * I });
    return variant;
  }

  stop() {
    const cur = this.cur;
    if (!cur) return;
    const cam = this.g.player.camera;
    if (cur.c) cam.remove(cur.c.ch.root);
    this.lightSrc.intensity = 0;
    this.lastDur = cur.t;
    cam.fov = cur.baseFov;
    cam.updateProjectionMatrix();
    this.cur = null;
  }

  get active() {
    return !!this.cur;
  }

  update(dt) {
    this.lookLock = Math.max(0, this.lookLock - dt);
    const cur = this.cur;
    if (!cur) {
      this.detachStray();
      return;
    }
    cur.t += dt;
    const { V, I, c } = cur;
    const t = cur.t;
    const fx = this.g.app.renderer.fx.state;
    const cam = this.g.player.camera;
    const face = FACE[cur.type] || 1.6;
    if (c) {
      const p = V.pose(t);
      c.ch.root.position.set(p.x || 0, -face + (p.y || 0), p.z);
      c.ch.root.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
      c.ch.root.visible = p.vis !== false;
      c.an.update(dt, { speed: V.anim === 'scuttle' ? 4 : 0, anim: V.anim, frozen: V.anim === 'frozen', attackT: t });
      const flick = 0.6 + 0.4 * Math.sin(t * 53) * Math.sin(t * 17);
      const pl = this.g.player;
      this.lightPos.set(0.55, 0.45, 0.05);
      cam.localToWorld(this.lightPos);
      // havuz yüksekliği kat tabanına göre ister
      Object.assign(this.lightSrc, { x: this.lightPos.x, y: this.lightPos.y - GAME_LEVEL_Y(pl.lvl), z: this.lightPos.z, lvl: pl.lvl });
      this.lightSrc.intensity = (p.vis === false ? 0 : 1.4 + 2.6 * clamp01(t / (V.hit || 0.5))) * flick;
    }
    // ekran efektleri
    if (V.blinks) for (const b of V.blinks) if (Math.abs(t - b) < 0.04) fx.blackout = Math.max(fx.blackout, 0.95);
    if (V.dark && t < V.dark) fx.blackout = Math.max(fx.blackout, 0.85 * I);
    fx.glitch = Math.max(fx.glitch || 0, (V.static ? 0.7 : 0.25) * I * (1 - clamp01(t / V.dur)));
    if (!cur.hitDone && t >= (V.hit ?? 0.5)) {
      cur.hitDone = true;
      this.g.player.shake = Math.max(this.g.player.shake, 1.6 * I);
      fx.flash = Math.max(fx.flash, (cur.reduceFlash ? 0.08 : 0.35) * I);
      fx.glitch = Math.max(fx.glitch || 0, 0.9 * I);
      fx.damage = 1;
      fx.fear = 1;
      audio.play('stinger', { volume: 0.5 + 0.5 * I });
    }
    // görüş açısı sıçraması (yakınlaşma)
    const punch = Math.sin(clamp01(t / V.dur) * Math.PI) * 9 * I;
    cam.fov = cur.baseFov - punch;
    cam.updateProjectionMatrix();
    if (t >= V.dur) {
      if (cur.lethal) fx.blackout = 1;
      this.stop();
    }
  }
}
