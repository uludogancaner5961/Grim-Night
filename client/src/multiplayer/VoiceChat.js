// WebRTC yakınlık sesli sohbeti. Sinyalleşme Socket.io üzerinden yapılır; her oyuncu çifti arasında gerçek bir
// RTCPeerConnection kurulur. Ses: mesafeye göre azalır, duvar arkasında boğuklaşır, telsiz kanalı mesafeden bağımsızdır,
// ölen oyuncular yalnızca birbirlerini duyar. Mikrofon izni yoksa düğme gerçek durumu gösterir.
import { EV } from '@grim/shared';
import { audio } from '../audio/AudioEngine.js';
import { settings } from '../core/Settings.js';

export class VoiceChat {
  constructor(net, iceServers) {
    this.net = net;
    this.ice = iceServers || [{ urls: 'stun:stun.l.google.com:19302' }];
    this.peers = new Map(); // id -> { pc, el, src, gain, lp, pan, radio }
    this.stream = null;
    this.state = 'off'; // off | requesting | live | denied | unsupported | error
    this.speaking = false;
    this.pttDown = false;
    this.radioDown = false;
    this.listeners = new Set();
    this.off = net.on(EV.VOICE_SIGNAL, (m) => this.onSignal(m));
    this.analyser = null;
  }

  onState(fn) {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }
  setState(s) {
    this.state = s;
    for (const fn of this.listeners) fn(s);
  }

  supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.RTCPeerConnection);
  }

  async enableMic() {
    if (!this.supported()) {
      this.setState('unsupported');
      return false;
    }
    if (this.stream) return true;
    this.setState('requesting');
    try {
      const dev = settings.get('micDevice');
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, deviceId: dev ? { exact: dev } : undefined } });
      this.track = this.stream.getAudioTracks()[0];
      audio.init();
      const src = audio.ctx.createMediaStreamSource(this.stream);
      this.analyser = audio.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      src.connect(this.analyser);
      this.vadBuf = new Float32Array(this.analyser.fftSize);
      for (const p of this.peers.values()) this.attachTrack(p);
      this.setState('live');
      this.updateTrack();
      return true;
    } catch (e) {
      this.setState(e && e.name === 'NotAllowedError' ? 'denied' : 'error');
      return false;
    }
  }

  disableMic() {
    if (this.stream) for (const t of this.stream.getTracks()) t.stop();
    this.stream = null;
    this.track = null;
    for (const p of this.peers.values()) {
      for (const s of p.pc.getSenders()) if (s.track) s.replaceTrack(null);
    }
    this.setState('off');
  }

  setPTT(down) {
    this.pttDown = down;
    this.updateTrack();
  }
  setRadio(down) {
    this.radioDown = down;
    this.updateTrack();
  }

  updateTrack() {
    if (!this.track) return;
    const ptt = settings.get('pushToTalk');
    this.track.enabled = settings.get('micEnabled') && (!ptt || this.pttDown || this.radioDown);
  }

  // Ses etkinliği (VAD): yaratıklar konuşan oyuncuları duyabilir
  vad() {
    if (!this.analyser || !this.track || !this.track.enabled) return false;
    this.analyser.getFloatTimeDomainData(this.vadBuf);
    let e = 0;
    for (let i = 0; i < this.vadBuf.length; i++) e += this.vadBuf[i] * this.vadBuf[i];
    const rms = Math.sqrt(e / this.vadBuf.length);
    this.speaking = rms > 0.02;
    return this.speaking;
  }

  // Odadaki oyuncu listesi değişince çağrılır: daha küçük id'li taraf teklif başlatır
  syncPeers(selfId, ids) {
    for (const id of ids) {
      if (id === selfId || this.peers.has(id)) continue;
      this.createPeer(id, selfId < id);
    }
    for (const id of [...this.peers.keys()]) if (!ids.includes(id)) this.closePeer(id);
  }

  createPeer(id, initiator) {
    const pc = new RTCPeerConnection({ iceServers: this.ice });
    const peer = { id, pc, initiator, makingOffer: false };
    this.peers.set(id, peer);
    pc.onicecandidate = (e) => {
      if (e.candidate) this.net.emit(EV.VOICE_SIGNAL, { to: id, data: { candidate: e.candidate } });
    };
    pc.ontrack = (e) => this.attachRemote(peer, e.streams[0] || new MediaStream([e.track]));
    pc.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        this.net.emit(EV.VOICE_SIGNAL, { to: id, data: { description: pc.localDescription } });
      } catch {
        /* yeniden denenecek */
      } finally {
        peer.makingOffer = false;
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') pc.restartIce?.();
    };
    // ses kanalını her zaman ekle (mikrofon sonradan açılabilir)
    peer.transceiver = pc.addTransceiver('audio', { direction: 'sendrecv' });
    this.attachTrack(peer);
    return peer;
  }

  attachTrack(peer) {
    if (this.track && peer.transceiver) peer.transceiver.sender.replaceTrack(this.track);
  }

  attachRemote(peer, stream) {
    audio.init();
    const c = audio.ctx;
    // Chrome'da uzak WebRTC akışının WebAudio'ya akması için muted bir <audio> elemanı gerekir
    const el = new Audio();
    el.srcObject = stream;
    el.muted = true;
    el.play().catch(() => {});
    const src = c.createMediaStreamSource(stream);
    const gain = c.createGain();
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 20000;
    const radioBp = c.createBiquadFilter();
    radioBp.type = 'bandpass';
    radioBp.frequency.value = 1700;
    radioBp.Q.value = 0.9;
    const radioGain = c.createGain();
    radioGain.gain.value = 0;
    const pan = c.createPanner();
    pan.panningModel = 'HRTF';
    pan.distanceModel = 'linear';
    pan.refDistance = 1;
    pan.maxDistance = 24;
    pan.rolloffFactor = 1;
    src.connect(lp).connect(gain).connect(pan).connect(audio.voice);
    src.connect(radioBp).connect(radioGain).connect(audio.voice);
    const an = c.createAnalyser();
    an.fftSize = 256;
    src.connect(an);
    Object.assign(peer, { el, src, gain, lp, pan, radioGain, analyser: an, buf: new Float32Array(an.fftSize) });
  }

  async onSignal({ from, data }) {
    let peer = this.peers.get(from);
    if (!peer) peer = this.createPeer(from, false);
    const pc = peer.pc;
    try {
      if (data.description) {
        const offerCollision = data.description.type === 'offer' && (peer.makingOffer || pc.signalingState !== 'stable');
        const polite = !peer.initiator;
        if (offerCollision && !polite) return;
        await pc.setRemoteDescription(data.description);
        if (data.description.type === 'offer') {
          await pc.setLocalDescription();
          this.net.emit(EV.VOICE_SIGNAL, { to: from, data: { description: pc.localDescription } });
        }
      } else if (data.candidate) {
        await pc.addIceCandidate(data.candidate).catch(() => {});
      }
    } catch {
      /* sinyal hatası yok sayılır */
    }
  }

  // Her kare: konum, boğukluk, telsiz ve ölü/canlı kuralları
  // ctx: { selfPos, selfLvl, selfDead, selfRadio, others: Map(id -> {x,y,z,lvl,dead,radioTalk,walls}) }
  update(ctx) {
    for (const [id, p] of this.peers) {
      if (!p.gain) continue;
      const o = ctx.others.get(id);
      if (!o) {
        p.gain.gain.value = 0;
        p.radioGain.gain.value = 0;
        continue;
      }
      p.pan.positionX.value = o.x;
      p.pan.positionY.value = o.y + 1.6;
      p.pan.positionZ.value = o.z;
      let prox = 1;
      let radio = 0;
      if (ctx.selfDead) {
        // ölüler herkesi duyar (seyirci), ölüler birbirine konuşur
        prox = o.dead ? 1 : 0.6;
        p.pan.maxDistance = 10000;
      } else if (o.dead) {
        prox = 0; // canlılar ölüleri duymaz
      } else {
        p.pan.maxDistance = 24;
        if (o.lvl !== ctx.selfLvl) prox = 0;
        if (o.radioTalk && ctx.selfRadio) radio = 1;
      }
      const muffle = Math.min(0.9, (o.walls || 0) * 0.35);
      p.lp.frequency.value = 20000 * Math.pow(1 - muffle, 3) + 300;
      p.gain.gain.value = prox * (1 - muffle * 0.4);
      p.radioGain.gain.value = radio * 0.9;
      if (p.analyser) {
        p.analyser.getFloatTimeDomainData(p.buf);
        let e = 0;
        for (let i = 0; i < p.buf.length; i++) e += p.buf[i] * p.buf[i];
        p.level = Math.sqrt(e / p.buf.length);
      }
    }
  }

  closePeer(id) {
    const p = this.peers.get(id);
    if (!p) return;
    try {
      p.pc.close();
    } catch {
      /* yok say */
    }
    if (p.el) p.el.srcObject = null;
    p.src?.disconnect();
    this.peers.delete(id);
  }

  destroy() {
    for (const id of [...this.peers.keys()]) this.closePeer(id);
    this.off?.();
  }
}
