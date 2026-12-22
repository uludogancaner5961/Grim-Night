// Uzak oyuncular ve yaratıklar: snapshot enterpolasyonu, iskelet animasyonu, isim etiketleri, uzak fenerler,
// konumsal ayak sesleri ve yaratık sesleri.
import * as THREE from 'three';
import { GAME, SURFACE_OF, countWalls } from '@grim/shared';
import { createCharacter } from '../characters/CharacterFactory.js';
import { animatorFor } from '../characters/Animator.js';
import { audio } from '../audio/AudioEngine.js';
import { itemModel } from '../items/itemModels.js';

const F = { crouch: 1, run: 2, moving: 4, fl: 8, lt: 16, hidden: 32, dead: 64, speaking: 128, channel: 256, escaped: 512, dc: 1024, radio: 2048 };

function angLerp(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

class Buffer {
  constructor() {
    this.s = [];
  }
  push(t, v) {
    this.s.push([t, v]);
    if (this.s.length > 30) this.s.shift();
  }
  sample(t) {
    const s = this.s;
    if (!s.length) return null;
    if (t <= s[0][0]) return { a: s[0][1], b: s[0][1], k: 0 };
    for (let i = s.length - 1; i >= 0; i--) {
      if (s[i][0] <= t) {
        const n = s[i + 1];
        if (!n) return { a: s[i][1], b: s[i][1], k: 0 };
        const k = (t - s[i][0]) / Math.max(1e-4, n[0] - s[i][0]);
        return { a: s[i][1], b: n[1], k: Math.min(1, k) };
      }
    }
    return { a: s[0][1], b: s[0][1], k: 0 };
  }
}

function nameTag(name) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const x = c.getContext('2d');
  x.font = '600 28px Inter, sans-serif';
  x.textAlign = 'center';
  x.fillStyle = 'rgba(5,7,11,0.55)';
  const w = Math.min(250, x.measureText(name).width + 28);
  x.beginPath();
  x.roundRect(128 - w / 2, 12, w, 40, 12);
  x.fill();
  x.fillStyle = '#e6e9f0';
  x.fillText(name, 128, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false }));
  s.scale.set(0.8, 0.2, 1);
  s.renderOrder = 20;
  return s;
}

export class RemotePlayers {
  constructor(game) {
    this.g = game;
    this.map = new Map();
  }

  ensure(id, info) {
    if (id === this.g?.selfId) return null; // kendi modelin kameranın içinde çizilmesin
    if (this.map.has(id)) return this.map.get(id);
    const ch = createCharacter('human', info.skin || 0);
    const an = animatorFor(ch);
    const tag = nameTag(info.name || '?');
    tag.position.y = 2.0;
    ch.root.add(tag);
    const held = new THREE.Group();
    (ch.bones['hand.R'] || ch.root).add(held);
    held.position.set(0.005, -0.08, 0.04);
    const r = { id, info, ch, an, tag, buf: new Buffer(), stepAcc: 0, lastX: 0, lastZ: 0, lvl: 0, flags: 0, heldType: '', held, cur: null };
    this.g.world.scene.add(ch.root);
    this.map.set(id, r);
    return r;
  }

  remove(id) {
    const r = this.map.get(id);
    if (!r) return;
    r.ch.root.parent?.remove(r.ch.root);
    this.map.delete(id);
  }

  push(t, arr) {
    // arr: [id, lvl, x, z, yaw, pitch, flags, held, hp, hidden, channel]
    const r = this.map.get(arr[0]);
    if (!r) return;
    r.buf.push(t, { lvl: arr[1], x: arr[2], z: arr[3], yaw: arr[4], pitch: arr[5], flags: arr[6], held: arr[7], hp: arr[8], hidden: arr[9], ch: arr[10] });
  }

  update(dt, renderT, camPos, selfLvl) {
    const spots = [];
    for (const r of this.map.values()) {
      const smp = r.buf.sample(renderT);
      if (!smp) continue;
      const { a, b, k } = smp;
      const lvlChanged = a.lvl !== b.lvl;
      const x = lvlChanged ? b.x : a.x + (b.x - a.x) * k;
      const z = lvlChanged ? b.z : a.z + (b.z - a.z) * k;
      const yaw = angLerp(a.yaw, b.yaw, k);
      const pitch = a.pitch + (b.pitch - a.pitch) * k;
      const fl = b.flags;
      r.flags = fl;
      r.lvl = b.lvl;
      r.cur = { x, z, lvl: b.lvl, yaw, pitch, flags: fl, hp: b.hp };
      const visible = b.lvl === selfLvl && !(fl & F.hidden) && !(fl & F.escaped) && !(fl & F.dc);
      r.ch.root.visible = visible;
      const moved = Math.hypot(x - r.lastX, z - r.lastZ);
      const speed = moved / Math.max(dt, 1e-3);
      r.lastX = x;
      r.lastZ = z;
      r.ch.root.position.set(x, GAME.LEVEL_Y[b.lvl], z);
      r.ch.root.rotation.y = yaw + Math.PI;
      r.an.update(dt, { speed: Math.min(6, speed), running: !!(fl & F.run), crouch: !!(fl & F.crouch), flashlight: !!(fl & F.fl), pitch, using: !!(fl & F.channel), dead: !!(fl & F.dead) });
      r.tag.visible = visible && !(fl & F.dead) && Math.hypot(camPos.x - x, camPos.z - z) < 14;
      // tutulan eşya
      if (b.held !== r.heldType) {
        r.heldType = b.held;
        r.held.clear();
        if (b.held) r.held.add(itemModel(b.held));
      }
      // ayak sesleri
      if (visible && !(fl & F.dead) && speed > 0.3) {
        r.stepAcc += moved;
        const stepLen = fl & F.run ? 1.5 : fl & F.crouch ? 0.8 : 1.1;
        if (r.stepAcc > stepLen) {
          r.stepAcc = 0;
          const L = this.g.W.levels[b.lvl];
          const surf = SURFACE_OF[L.tiles[L.i(Math.floor(x), Math.floor(z))]] || 'dirt';
          const walls = countWalls(L, this.g.doorState, camPos.x, camPos.z, x, z, 3);
          audio.footstep(surf, fl & F.run ? 0.8 : fl & F.crouch ? 0.15 : 0.45, { x, y: GAME.LEVEL_Y[b.lvl], z }, undefined);
          void walls;
        }
      }
      if (visible && fl & F.fl && !(fl & F.dead)) spots.push({ r, x, z, yaw, pitch, d: Math.hypot(camPos.x - x, camPos.z - z) });
    }
    // en yakın 3 uzak fener gerçek spot ışığı alır
    spots.sort((a, b) => a.d - b.d);
    const pool = this.g.world.remoteSpots;
    const ly = GAME.LEVEL_Y[selfLvl];
    for (let i = 0; i < pool.length; i++) {
      const s = pool[i];
      const sp = spots[i];
      if (!sp) {
        s.intensity = 0;
        continue;
      }
      const fx = -Math.sin(sp.yaw) * Math.cos(sp.pitch);
      const fy = Math.sin(sp.pitch);
      const fz = -Math.cos(sp.yaw) * Math.cos(sp.pitch);
      s.position.set(sp.x + fx * 0.35, ly + 1.35, sp.z + fz * 0.35);
      s.target.position.set(sp.x + fx * 6, ly + 1.35 + fy * 6, sp.z + fz * 6);
      s.intensity = 90;
    }
  }
}

const CREATURE_SOUND = {
  warden: { loop: 'warden_breath', step: 'warden_step', vol: 0.9 },
  crawler: { loop: 'crawler_skitter', vol: 0.8 },
  hollow: { loop: 'hollow_drone', vol: 0.8 },
  mannequin: { loop: null, vol: 0.7 },
};

export class CreatureViews {
  constructor(game) {
    this.g = game;
    this.map = new Map();
  }

  ensure(id, type) {
    if (this.map.has(id)) return this.map.get(id);
    const ch = createCharacter(type);
    const an = animatorFor(ch);
    // gözlerde hafif parıltı ışığı yok (ışık havuzunu harcamamak için), malzeme emissive kullanır
    this.g.world.scene.add(ch.root);
    const c = { id, type, ch, an, buf: new Buffer(), lastX: 0, lastZ: 0, stepAcc: 0, loop: null, cur: null, lastAnim: '' };
    this.map.set(id, c);
    return c;
  }

  push(t, arr) {
    // [id, type, lvl, x, z, yaw, state, anim, flags, speed]
    const c = this.ensure(arr[0], arr[1]);
    c.buf.push(t, { lvl: arr[2], x: arr[3], z: arr[4], yaw: arr[5], state: arr[6], anim: arr[7], flags: arr[8], speed: arr[9] });
    c.seenAt = t;
  }

  hide(id) {
    const c = this.map.get(id);
    if (c) c.ch.root.visible = false;
  }

  update(dt, renderT, camPos, selfLvl) {
    for (const c of this.map.values()) {
      const smp = c.buf.sample(renderT);
      if (!smp) continue;
      const { a, b, k } = smp;
      const teleport = a.lvl !== b.lvl || Math.hypot(b.x - a.x, b.z - a.z) > 4;
      const x = teleport ? b.x : a.x + (b.x - a.x) * k;
      const z = teleport ? b.z : a.z + (b.z - a.z) * k;
      const yaw = angLerp(a.yaw, b.yaw, k);
      const stale = renderT - (c.seenAt ?? 0) > 1.5;
      const visible = b.lvl === selfLvl && !stale && !c.banished;
      c.ch.root.visible = visible;
      c.cur = { x, z, lvl: b.lvl, state: b.state, anim: b.anim, flags: b.flags, visible };
      c.ch.root.position.set(x, GAME.LEVEL_Y[b.lvl], z);
      c.ch.root.rotation.y = yaw + Math.PI;
      const moved = Math.hypot(x - c.lastX, z - c.lastZ);
      c.lastX = x;
      c.lastZ = z;
      const speed = teleport ? 0 : moved / Math.max(dt, 1e-3);
      c.an.update(dt, { anim: b.anim, speed: Math.min(7, speed), frozen: !!(b.flags & 8), pose: b.flags >> 4 });
      // sesler
      const snd = CREATURE_SOUND[c.type];
      const d = Math.hypot(camPos.x - x, camPos.z - z);
      const silent = !!(b.flags & 1);
      if (visible && snd && snd.loop && d < 40) {
        if (!c.loop) c.loop = audio.loop('cr:' + c.id, snd.loop, { positional: true, volume: 0, bus: 'sfx', refDist: 2.5, rolloff: 1.4 });
        if (c.loop) {
          c.loop.setPos(x, GAME.LEVEL_Y[b.lvl] + 1.6, z);
          const L = this.g.W.levels[b.lvl];
          const walls = countWalls(L, this.g.doorState, camPos.x, camPos.z, x, z, 3);
          c.loop.setMuffle(walls * 0.35);
          let v = silent ? 0.06 : snd.vol;
          if (c.type === 'crawler') v *= Math.min(1, 0.15 + speed / 3);
          c.loop.setVolume(v, 0.4);
        }
      } else if (c.loop) {
        c.loop.stop();
        c.loop = null;
      }
      if (visible && snd && snd.step && speed > 0.5 && !silent) {
        c.stepAcc += moved;
        if (c.stepAcc > (b.anim === 'run' ? 1.8 : 1.3)) {
          c.stepAcc = 0;
          const L = this.g.W.levels[b.lvl];
          const walls = countWalls(L, this.g.doorState, camPos.x, camPos.z, x, z, 3);
          audio.play(snd.step, { pos: { x, y: GAME.LEVEL_Y[b.lvl], z }, volume: 1, muffle: walls * 0.3, refDist: 3 });
        }
      }
      if (c.type === 'mannequin' && visible && b.anim !== c.lastAnim && (b.anim === 'frozen' || c.lastAnim === 'frozen') && d < 20) {
        audio.play('mannequin_creak', { pos: { x, y: GAME.LEVEL_Y[b.lvl] + 1.5, z }, volume: 0.8 });
      }
      c.lastAnim = b.anim;
    }
  }

  nearestThreat(camPos, lvl) {
    let best = null;
    let bd = Infinity;
    for (const c of this.map.values()) {
      if (!c.cur || c.cur.lvl !== lvl || !c.cur.visible) continue;
      const d = Math.hypot(c.cur.x - camPos.x, c.cur.z - camPos.z);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best ? { c: best, d: bd } : null;
  }

  dispose() {
    for (const c of this.map.values()) c.loop?.stop();
  }
}

export { F as PFLAGS };
