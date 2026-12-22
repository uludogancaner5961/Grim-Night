// Web Audio motoru: ana/efekt/ortam/ses kanalları, HRTF konumsal ses, duvar arkası boğukluk, ortam yöneticisi.
import { synthesize, SAMPLE_RATE } from './synth.js';
import { settings } from '../core/Settings.js';

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.buffers = new Map();
    this.loops = new Map();
    this.ready = false;
    this.envState = { zone: 'forest', indoor: false, underground: false };
    this.ambT = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC({ latencyHint: 'interactive' });
    const c = this.ctx;
    this.master = c.createGain();
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 4;
    this.master.connect(this.comp).connect(c.destination);
    this.sfx = c.createGain();
    this.amb = c.createGain();
    this.voice = c.createGain();
    this.uiBus = c.createGain();
    this.sfx.connect(this.master);
    this.amb.connect(this.master);
    this.voice.connect(this.master);
    this.uiBus.connect(this.master);
    // basit yankı (oda için)
    this.reverb = c.createConvolver();
    this.reverb.buffer = this.impulse(2.2, 2.5);
    this.reverbGain = c.createGain();
    this.reverbGain.gain.value = 0.18;
    this.reverb.connect(this.reverbGain).connect(this.master);
    this.applyVolumes();
    settings.on(() => this.applyVolumes());
    this.ready = true;
  }

  impulse(dur, decay) {
    const c = this.ctx;
    const n = Math.floor(dur * c.sampleRate);
    const buf = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
    }
    return buf;
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(settings.get('master'), t, 0.05);
    this.sfx.gain.setTargetAtTime(settings.get('sfx'), t, 0.05);
    this.amb.gain.setTargetAtTime(settings.get('ambience'), t, 0.05);
    this.voice.gain.setTargetAtTime(settings.get('voice'), t, 0.05);
    this.uiBus.gain.setTargetAtTime(Math.min(1, settings.get('sfx') * 0.8), t, 0.05);
  }

  buffer(name, variant = 0) {
    const key = name + ':' + variant;
    if (this.buffers.has(key)) return this.buffers.get(key);
    const data = synthesize(name, variant);
    if (!data) return null;
    const buf = this.ctx.createBuffer(1, data.length, SAMPLE_RATE);
    buf.copyToChannel(data, 0);
    this.buffers.set(key, buf);
    return buf;
  }

  // Önceden üret (yükleme ekranında takılmaları önler)
  async warm(names, onProgress) {
    if (!this.ctx) return;
    let k = 0;
    for (const n of names) {
      this.buffer(n, 0);
      if (++k % 6 === 0) await new Promise((r) => setTimeout(r, 0));
      onProgress?.(k / names.length);
    }
  }

  setListener(cam) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const e = cam.matrixWorld.elements;
    const fx = -e[8], fy = -e[9], fz = -e[10];
    const ux = e[4], uy = e[5], uz = e[6];
    const p = cam.getWorldPosition ? cam.position : cam;
    if (l.positionX) {
      const t = this.ctx.currentTime;
      l.positionX.setTargetAtTime(e[12], t, 0.02);
      l.positionY.setTargetAtTime(e[13], t, 0.02);
      l.positionZ.setTargetAtTime(e[14], t, 0.02);
      l.forwardX.setTargetAtTime(fx, t, 0.02);
      l.forwardY.setTargetAtTime(fy, t, 0.02);
      l.forwardZ.setTargetAtTime(fz, t, 0.02);
      l.upX.setTargetAtTime(ux, t, 0.02);
      l.upY.setTargetAtTime(uy, t, 0.02);
      l.upZ.setTargetAtTime(uz, t, 0.02);
    } else {
      l.setPosition(e[12], e[13], e[14]);
      l.setOrientation(fx, fy, fz, ux, uy, uz);
    }
    void p;
  }

  // name: ses adı; opts: { pos:{x,y,z}, volume, rate, muffle(0..1), bus, variant, refDist, maxDist, reverb }
  play(name, opts = {}) {
    if (!this.ready || this.ctx.state !== 'running') return null;
    const buf = this.buffer(name, opts.variant || 0);
    if (!buf) return null;
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate || 1;
    const g = c.createGain();
    g.gain.value = opts.volume ?? 1;
    let node = src;
    if (opts.muffle) {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 18000 * Math.pow(1 - Math.min(0.95, opts.muffle), 2.5) + 250;
      node.connect(lp);
      node = lp;
      g.gain.value *= 1 - opts.muffle * 0.45;
    }
    node.connect(g);
    let out = g;
    if (opts.pos) {
      const pan = c.createPanner();
      pan.panningModel = 'HRTF';
      pan.distanceModel = 'inverse';
      pan.refDistance = opts.refDist || 1.5;
      pan.maxDistance = opts.maxDist || 60;
      pan.rolloffFactor = opts.rolloff || 1.2;
      pan.positionX.value = opts.pos.x;
      pan.positionY.value = opts.pos.y;
      pan.positionZ.value = opts.pos.z;
      g.connect(pan);
      out = pan;
    }
    const bus = opts.bus === 'amb' ? this.amb : opts.bus === 'ui' ? this.uiBus : this.sfx;
    out.connect(bus);
    if (opts.reverb ?? this.envState.indoor) {
      const rs = c.createGain();
      rs.gain.value = 0.6;
      out.connect(rs).connect(this.reverb);
    }
    src.start(c.currentTime + (opts.delay || 0));
    return { src, gain: g };
  }

  uiSound(name) {
    return this.play(name, { bus: 'ui', reverb: false });
  }

  footstep(surface, volume, pos, variant) {
    return this.play('step_' + surface, { variant: variant ?? Math.floor(Math.random() * 4), volume, pos, rate: 0.92 + Math.random() * 0.16, refDist: 1.2 });
  }

  // Döngüsel ses
  loop(id, name, opts = {}) {
    if (!this.ready) return null;
    if (this.loops.has(id)) return this.loops.get(id);
    const buf = this.buffer(name);
    if (!buf) return null;
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = opts.rate || 1;
    const g = c.createGain();
    g.gain.value = 0;
    src.connect(g);
    let pan = null;
    let out = g;
    if (opts.positional) {
      pan = c.createPanner();
      pan.panningModel = 'HRTF';
      pan.distanceModel = 'inverse';
      pan.refDistance = opts.refDist || 2;
      pan.rolloffFactor = opts.rolloff || 1.3;
      pan.maxDistance = 60;
      g.connect(pan);
      out = pan;
    }
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 20000;
    out.connect(lp).connect(opts.bus === 'sfx' ? this.sfx : this.amb);
    src.start(c.currentTime + Math.random() * 0.1);
    const h = {
      src,
      gain: g,
      pan,
      lp,
      target: opts.volume ?? 1,
      setVolume(v, t = 0.5) {
        g.gain.setTargetAtTime(v, c.currentTime, t);
      },
      setPos(x, y, z) {
        if (!pan) return;
        pan.positionX.setTargetAtTime(x, c.currentTime, 0.05);
        pan.positionY.setTargetAtTime(y, c.currentTime, 0.05);
        pan.positionZ.setTargetAtTime(z, c.currentTime, 0.05);
      },
      setMuffle(m) {
        lp.frequency.setTargetAtTime(18000 * Math.pow(1 - Math.min(0.95, m), 2.5) + 250, c.currentTime, 0.1);
      },
      stop: () => {
        g.gain.setTargetAtTime(0, c.currentTime, 0.3);
        setTimeout(() => {
          try {
            src.stop();
          } catch {
            /* zaten durdu */
          }
        }, 1500);
        this.loops.delete(id);
      },
    };
    h.setVolume(h.target, opts.fade ?? 1.5);
    this.loops.set(id, h);
    return h;
  }

  stopLoop(id) {
    const h = this.loops.get(id);
    if (h) h.stop();
  }

  stopAll() {
    for (const id of [...this.loops.keys()]) this.stopLoop(id);
  }

  // Ortam: yüzey/iç mekân/yeraltı'na göre katmanlar
  setEnvironment({ indoor, underground, power }) {
    if (!this.ready) return;
    this.envState.indoor = indoor;
    this.envState.underground = underground;
    const wind = this.loop('amb:wind', 'wind', { volume: 0 });
    const forest = this.loop('amb:forest', 'forest', { volume: 0 });
    const room = this.loop('amb:room', 'room', { volume: 0 });
    const under = this.loop('amb:under', 'underground', { volume: 0 });
    const hum = this.loop('amb:hum', 'hum', { volume: 0 });
    wind?.setVolume(underground ? 0 : indoor ? 0.18 : 0.55, 1.5);
    forest?.setVolume(underground || indoor ? 0 : 0.35, 1.5);
    room?.setVolume(indoor && !underground ? 0.35 : 0, 1.5);
    under?.setVolume(underground ? 0.6 : 0, 1.5);
    hum?.setVolume(power && (indoor || underground) ? 0.25 : 0, 2);
    this.reverbGain.gain.setTargetAtTime(underground ? 0.32 : indoor ? 0.2 : 0.06, this.ctx.currentTime, 0.5);
  }

  // Rastgele ortam olayları (uzak çığlık, metal inlemesi, damla...)
  ambientTick(dt, listenerPos) {
    if (!this.ready) return;
    this.ambT -= dt;
    if (this.ambT > 0) return;
    this.ambT = 9 + Math.random() * 18;
    const u = this.envState.underground;
    const i = this.envState.indoor;
    const pool = u ? ['drip', 'drip', 'metal_groan', 'distant_scream', 'knock'] : i ? ['wood_creak', 'wood_creak', 'metal_groan', 'distant_scream', 'knock'] : ['distant_scream', 'wood_creak', 'metal_groan'];
    const name = pool[Math.floor(Math.random() * pool.length)];
    const a = Math.random() * Math.PI * 2;
    const d = name === 'distant_scream' ? 40 + Math.random() * 30 : 8 + Math.random() * 14;
    this.play(name, { pos: { x: listenerPos.x + Math.cos(a) * d, y: listenerPos.y, z: listenerPos.z + Math.sin(a) * d }, volume: name === 'distant_scream' ? 0.5 : 0.7, maxDist: 120, refDist: 6, bus: 'amb' });
  }
}

export const audio = new AudioEngine();
