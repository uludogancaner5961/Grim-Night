// Prosedürel iskelet animasyonları: yürüme, koşma, eğilme, el feneri tutma, eşya kullanma, saldırı ve yaratık hareketleri.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function setRot(b, x = 0, y = 0, z = 0) {
  if (b) b.rotation.set(x, y, z);
}

export class HumanAnimator {
  constructor(ch) {
    this.b = ch.bones;
    this.phase = Math.random() * 6;
    this.crouchT = 0;
    this.speed = 0;
    this.useT = 0;
    this.deadT = 0;
    this.t = Math.random() * 10;
  }
  // st: { speed, running, crouch, flashlight, pitch, using, dead, hidden }
  update(dt, st) {
    const b = this.b;
    if (!b.hips) return;
    this.t += dt;
    this.speed = lerp(this.speed, st.speed || 0, Math.min(1, dt * 8));
    this.crouchT = lerp(this.crouchT, st.crouch ? 1 : 0, Math.min(1, dt * 7));
    const sp = this.speed;
    const run = st.running ? 1 : 0;
    this.phase += dt * (sp * (run ? 2.0 : 2.6) + 0.0001);
    const ph = this.phase;
    const amp = clamp(sp / 2.6, 0, 1) * (run ? 0.85 : 0.5);
    const c = this.crouchT;
    const rest = b.hips.userData.rest;
    if (st.dead) {
      this.deadT = Math.min(1, this.deadT + dt * 1.5);
      b.hips.position.set(rest.x, rest.y - 0.8 * this.deadT, rest.z);
      b.hips.rotation.set(-Math.PI / 2 * this.deadT, 0, 0.2 * this.deadT);
      setRot(b['thigh.L'], 0.2, 0, 0.1);
      setRot(b['thigh.R'], -0.1, 0, -0.15);
      setRot(b['upperArm.L'], 0.3, 0, 0.9);
      setRot(b['upperArm.R'], -0.2, 0, -1.1);
      return;
    }
    this.deadT = 0;
    // kalça yüksekliği ve sallanma
    const bob = Math.abs(Math.sin(ph)) * 0.035 * amp * (run ? 1.6 : 1);
    b.hips.position.set(rest.x, rest.y - c * 0.38 + bob, rest.z - c * 0.05);
    b.hips.rotation.set(0, Math.sin(ph) * 0.12 * amp, 0);
    // bacaklar
    for (const [side, s] of [['L', 1], ['R', -1]]) {
      const swing = Math.sin(ph) * s;
      const thigh = -swing * amp * 0.9 - c * 1.15;
      const knee = Math.max(0, Math.cos(ph) * s) * amp * 1.3 + c * 1.9 + 0.05;
      setRot(b['thigh.' + side], thigh, 0, s * 0.02);
      setRot(b['shin.' + side], knee, 0, 0);
      setRot(b['foot.' + side], -c * 0.6 - Math.max(0, -Math.cos(ph) * s) * amp * 0.4, 0, 0);
    }
    // gövde
    const lean = run * 0.25 * clamp(sp / 4, 0, 1) + c * 0.45;
    const breath = Math.sin(this.t * 1.8) * 0.02;
    setRot(b.spine, lean * 0.5 + breath, -Math.sin(ph) * 0.1 * amp, 0);
    setRot(b.chest, lean * 0.5 - breath, -Math.sin(ph) * 0.08 * amp, 0);
    const pitch = clamp(st.pitch || 0, -1, 1);
    setRot(b.neck, -lean * 0.4 + pitch * 0.3, 0, 0);
    setRot(b.head, -lean * 0.3 + pitch * 0.5, 0, 0);
    // kollar
    this.useT = lerp(this.useT, st.using ? 1 : 0, Math.min(1, dt * 6));
    const armSwing = Math.sin(ph) * amp * 0.9;
    setRot(b['upperArm.L'], armSwing - this.useT * 1.1, 0, 0.12 + c * 0.1);
    setRot(b['foreArm.L'], -0.25 - Math.max(0, armSwing) * 0.5 - this.useT * 0.9, 0, 0);
    if (st.flashlight) {
      // fener öne doğru tutulur
      setRot(b['upperArm.R'], -1.15 + pitch * 0.6, 0.15, -0.25);
      setRot(b['foreArm.R'], -0.35, 0, 0);
      setRot(b['hand.R'], 0.1, 0, 0);
    } else {
      setRot(b['upperArm.R'], -armSwing - this.useT * 1.1, 0, -0.12 - c * 0.1);
      setRot(b['foreArm.R'], -0.25 - Math.max(0, -armSwing) * 0.5 - this.useT * 0.9, 0, 0);
    }
  }
}

export class WardenAnimator {
  constructor(ch) {
    this.b = ch.bones;
    this.phase = 0;
    this.t = Math.random() * 10;
    this.twitch = 0;
    this.twitchTarget = new THREE.Vector3();
    this.attackT = 0;
  }
  update(dt, st) {
    const b = this.b;
    this.t += dt;
    const anim = st.anim || 'idle';
    const sp = st.speed || 0;
    const running = anim === 'run';
    this.phase += dt * (sp * (running ? 1.5 : 1.9) + (anim === 'idle' || anim === 'look' ? 0 : 0.2));
    const ph = this.phase;
    const amp = clamp(sp / 2, 0, 1.2) * (running ? 0.75 : 0.45);
    const rest = b.hips.userData.rest;
    const sneak = anim === 'sneak' ? 1 : 0;
    // ani kafa seğirmeleri (ürkütücü)
    this.twitch -= dt;
    if (this.twitch <= 0) {
      this.twitch = 0.6 + Math.random() * 2.5;
      this.twitchTarget.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.7);
    }
    const tw = this.twitchTarget;
    b.hips.position.set(rest.x, rest.y - sneak * 0.35 - (running ? 0.12 : 0) + Math.abs(Math.sin(ph)) * 0.05 * amp, rest.z);
    b.hips.rotation.set(0, Math.sin(ph) * 0.15 * amp, Math.sin(ph) * 0.05 * amp);
    for (const [side, s] of [['L', 1], ['R', -1]]) {
      const swing = Math.sin(ph) * s;
      setRot(b['thigh.' + side], -swing * amp * 0.9 - sneak * 0.6 - (running ? 0.25 : 0), 0, s * 0.04);
      setRot(b['shin.' + side], -Math.max(0, Math.cos(ph) * s) * amp * 0.9 + sneak * 0.4, 0, 0);
      setRot(b['foot.' + side], Math.max(0, -Math.cos(ph) * s) * amp * 0.8 + sneak * 0.3, 0, 0);
    }
    const lean = running ? 0.55 : sneak ? 0.5 : 0.18;
    setRot(b.spine, lean * 0.6 + Math.sin(this.t * 1.1) * 0.03, Math.sin(ph) * 0.15 * amp, 0);
    setRot(b.chest, lean * 0.4, 0, Math.sin(this.t * 0.7) * 0.04);
    let headY = 0;
    let headX = 0;
    if (anim === 'look' || anim === 'check') {
      headY = Math.sin(this.t * 1.6) * 0.9;
      headX = 0.2;
    }
    const twAmt = anim === 'run' || anim === 'attack' ? 0.2 : 1;
    setRot(b.neck, -lean * 0.5 + tw.x * 0.4 * twAmt, headY * 0.5 + tw.y * 0.3 * twAmt, tw.z * 0.3 * twAmt);
    setRot(b.head, headX + tw.x * 0.6 * twAmt, headY * 0.5 + tw.y * 0.5 * twAmt, tw.z * 0.5 * twAmt);
    // çene: nefes alırken hafif açılır, saldırıda ardına kadar
    this.attackT = anim === 'attack' ? Math.min(1, this.attackT + dt * 3) : Math.max(0, this.attackT - dt * 2);
    setRot(b.jaw, 0.08 + Math.max(0, Math.sin(this.t * 2.2)) * 0.12 + this.attackT * 0.5, 0, 0);
    // sarkan uzun kollar
    for (const [side, s] of [['L', 1], ['R', -1]]) {
      const sw = -Math.sin(ph) * s * amp * 0.8;
      let ua = sw + lean * 0.6;
      let fa = -0.15 - Math.abs(sw) * 0.3;
      let uz = s * (0.08 + Math.sin(this.t * 0.9 + s) * 0.03);
      if (anim === 'attack') {
        ua = -1.6 + Math.sin(this.attackT * Math.PI) * 1.2;
        fa = -0.6;
        uz = s * 0.4;
      } else if (anim === 'stunned') {
        ua = -1.9;
        fa = -1.9;
        uz = s * 0.2;
      } else if (anim === 'check') {
        ua = s > 0 ? -1.3 : 0.1;
        fa = -0.4;
      }
      setRot(b['upperArm.' + side], ua, 0, uz);
      setRot(b['foreArm.' + side], fa, 0, 0);
      setRot(b['hand.' + side], Math.sin(this.t * 3 + s) * 0.1, 0, 0);
      setRot(b['finger.' + side], -0.2 - Math.sin(this.t * 2.3 + s * 2) * 0.15 - (anim === 'attack' ? 0.4 : 0), 0, 0);
    }
    if (anim === 'stunned') {
      b.hips.rotation.z = Math.sin(this.t * 8) * 0.05;
      setRot(b.head, 0.5, Math.sin(this.t * 9) * 0.4, 0);
    }
  }
}

export class CrawlerAnimator {
  constructor(ch) {
    this.b = ch.bones;
    this.phase = 0;
    this.t = Math.random() * 10;
  }
  update(dt, st) {
    const b = this.b;
    this.t += dt;
    const anim = st.anim || 'crawl';
    const sp = st.speed || 0;
    this.phase += dt * (sp * 3.2 + 0.3);
    const ph = this.phase;
    const amp = clamp(sp / 2, 0.15, 1);
    const rest = b.root.userData.rest;
    b.root.position.set(rest.x, rest.y + Math.abs(Math.sin(ph * 2)) * 0.03, rest.z);
    b.root.rotation.set(0, Math.sin(ph) * 0.1 * amp, Math.sin(ph * 2) * 0.04);
    setRot(b.seg1, Math.sin(ph * 2 + 1) * 0.05, Math.sin(ph + 1) * 0.18 * amp, 0);
    setRot(b.seg2, Math.sin(ph * 2 + 2) * 0.05, Math.sin(ph + 2) * 0.22 * amp, 0);
    setRot(b.tail, 0, Math.sin(ph + 3) * 0.35, 0);
    const sniff = anim === 'sniff' ? 1 : 0;
    setRot(b.head, Math.sin(this.t * 5) * 0.12 * sniff - 0.1, Math.sin(this.t * 2.5) * 0.4 * (sniff + 0.3), Math.sin(this.t * 7) * 0.08);
    // üçlü yürüyüş
    const legs = [['arm', 'fore', 0], ['legA', 'legAlow', Math.PI], ['legB', 'legBlow', 0]];
    for (const [up, low, off] of legs) {
      for (const [side, s] of [['L', 1], ['R', -1]]) {
        const p = ph + off + (s > 0 ? 0 : Math.PI);
        const lift = Math.max(0, Math.sin(p)) * 0.45 * amp;
        setRot(b[up + '.' + side], -lift * 0.6, Math.cos(p) * 0.35 * amp * s, -s * lift);
        setRot(b[low + '.' + side], lift * 0.4, 0, s * lift * 0.5);
      }
    }
    if (anim === 'attack') {
      setRot(b.chest, -0.5, 0, 0);
      setRot(b['arm.L'], -1.2, 0.3, 0);
      setRot(b['arm.R'], -1.2, -0.3, 0);
      setRot(b.head, -0.6, 0, 0);
    } else setRot(b.chest, 0, 0, 0);
  }
}

// Soluk Hemşire: bakılınca donar; donduğunda rastgele ürkütücü pozlar
const MANNEQUIN_POSES = [
  { head: [0.2, 0.4, 0.6], uaL: [-0.3, 0, 0.3], uaR: [-1.6, 0, -0.2], faL: [-0.2, 0, 0], faR: [-0.3, 0, 0] },
  { head: [-0.3, -0.6, -0.4], uaL: [-1.4, 0, 0.6], uaR: [-1.4, 0, -0.6], faL: [-0.6, 0, 0], faR: [-0.6, 0, 0] },
  { head: [0.6, 0, 0.9], uaL: [0.2, 0, 0.1], uaR: [0.2, 0, -0.1], faL: [-0.1, 0, 0], faR: [-0.1, 0, 0] },
  { head: [0.1, 0.9, 0.2], uaL: [-2.6, 0, 0.3], uaR: [-0.4, 0, -0.5], faL: [-0.2, 0, 0], faR: [-1.5, 0, 0] },
  { head: [-0.5, 0.2, -0.7], uaL: [-0.8, 0.4, 0.9], uaR: [-0.9, -0.4, -1.0], faL: [-1.8, 0, 0], faR: [-1.8, 0, 0] },
  { head: [0.3, -0.3, 0.3], uaL: [-1.6, 0, 0.1], uaR: [-1.6, 0, -0.1], faL: [0, 0, 0], faR: [0, 0, 0] },
];
export class MannequinAnimator {
  constructor(ch) {
    this.b = ch.bones;
    this.t = Math.random() * 10;
    this.phase = 0;
  }
  update(dt, st) {
    const b = this.b;
    this.t += dt;
    const frozen = st.frozen || st.anim === 'frozen';
    const rest = b.hips.userData.rest;
    if (frozen) {
      const p = MANNEQUIN_POSES[(st.pose || 0) % MANNEQUIN_POSES.length];
      setRot(b.head, ...p.head);
      setRot(b.neck, p.head[0] * 0.3, 0, p.head[2] * 0.3);
      setRot(b['upperArm.L'], ...p.uaL);
      setRot(b['upperArm.R'], ...p.uaR);
      setRot(b['foreArm.L'], ...p.faL);
      setRot(b['foreArm.R'], ...p.faR);
      return;
    }
    const sp = st.speed || 0;
    this.phase += dt * (sp * 2.4);
    const ph = this.phase;
    const amp = clamp(sp / 3, 0, 1);
    // sarsıntılı, eklem yerinden oynayan hareket
    const jerk = Math.floor(this.t * 9) % 2 ? 1 : -1;
    b.hips.position.set(rest.x, rest.y + Math.abs(Math.sin(ph)) * 0.02, rest.z);
    for (const [side, s] of [['L', 1], ['R', -1]]) {
      setRot(b['thigh.' + side], -Math.sin(ph) * s * 0.5 * amp, 0, 0);
      setRot(b['shin.' + side], Math.max(0, Math.cos(ph) * s) * 0.6 * amp, 0, 0);
      setRot(b['upperArm.' + side], -0.2 + jerk * 0.05 * amp, 0, s * 0.15);
      setRot(b['foreArm.' + side], -0.2, 0, 0);
    }
    setRot(b.head, 0.15 + jerk * 0.06, Math.sin(this.t * 13) * 0.08 * amp, 0.5 + jerk * 0.1 * amp);
  }
}

export class HollowAnimator {
  constructor(ch) {
    this.b = ch.bones;
    this.t = Math.random() * 10;
  }
  update(dt, st) {
    const b = this.b;
    this.t += dt;
    const reach = st.anim === 'reach' ? 1 : 0;
    const rest = b.hips.userData.rest;
    b.hips.position.set(rest.x, rest.y + Math.sin(this.t * 1.3) * 0.08 + 0.1, rest.z);
    b.hips.rotation.set(Math.sin(this.t * 0.7) * 0.04, 0, Math.sin(this.t * 0.9) * 0.05);
    setRot(b.spine, 0.12 + Math.sin(this.t) * 0.04, 0, 0);
    setRot(b.head, 0.2 + Math.sin(this.t * 0.6) * 0.1, Math.sin(this.t * 0.4) * 0.3, Math.sin(this.t * 0.8) * 0.15);
    for (const [side, s] of [['L', 1], ['R', -1]]) {
      const sway = Math.sin(this.t * 0.9 + s) * 0.15;
      setRot(b['upperArm.' + side], reach ? -1.4 : 0.05 + sway, 0, s * (reach ? 0.15 : 0.12));
      setRot(b['foreArm.' + side], reach ? -0.2 : -0.1, 0, 0);
      setRot(b['thigh.' + side], Math.sin(this.t * 0.8 + s) * 0.1, 0, s * 0.03);
      setRot(b['shin.' + side], 0.15, 0, 0);
    }
    const smoke = b.hips.getObjectByName('smoke');
    if (smoke) {
      const p = smoke.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) + dt * (0.2 + (i % 5) * 0.05);
        if (y > 1.1) y = 0;
        p.setY(i, y);
      }
      p.needsUpdate = true;
    }
  }
}

// GLB modeller: AnimationMixer klipleri sunucu animasyon durumlarına ada göre eşlenir
const CLIP_KEYS = {
  idle: ['idle', 'stand', 'breath'],
  walk: ['walk'],
  run: ['run', 'sprint', 'chase'],
  crouch: ['crouch', 'sneak'],
  attack: ['attack', 'swipe', 'hit', 'bite'],
  dead: ['death', 'die', 'dead'],
  look: ['look', 'search', 'idle'],
};
export class GLBAnimator {
  constructor(ch) {
    this.mixer = ch.mixer;
    this.clips = ch.glb.animations || [];
    this.current = null;
  }
  find(state) {
    const keys = CLIP_KEYS[state] || CLIP_KEYS.idle;
    for (const k of keys) {
      const c = this.clips.find((cl) => cl.name.toLowerCase().includes(k));
      if (c) return c;
    }
    return this.clips[0] || null;
  }
  update(dt, st) {
    let state = 'idle';
    if (st.dead) state = 'dead';
    else if (st.anim === 'attack') state = 'attack';
    else if (st.crouch || st.anim === 'sneak' || st.anim === 'crawl') state = st.speed > 0.3 ? 'crouch' : 'idle';
    else if (st.anim === 'run' || st.running || st.anim === 'scuttle' || (st.speed || 0) > 3.4) state = 'run';
    else if ((st.speed || 0) > 0.3) state = 'walk';
    else if (st.anim === 'look' || st.anim === 'check') state = 'look';
    const clip = this.find(state);
    if (clip && clip !== this.current) {
      const next = this.mixer.clipAction(clip);
      next.reset().fadeIn(0.25).play();
      if (this.current) this.mixer.clipAction(this.current).fadeOut(0.25);
      this.current = clip;
    }
    const frozen = st.frozen || st.anim === 'frozen' || st.anim === 'stunned';
    this.mixer.update(frozen ? 0 : dt);
  }
}

export function animatorFor(ch) {
  if (ch.glb) return new GLBAnimator(ch);
  switch (ch.type) {
    case 'warden':
      return new WardenAnimator(ch);
    case 'crawler':
      return new CrawlerAnimator(ch);
    case 'mannequin':
      return new MannequinAnimator(ch);
    case 'hollow':
      return new HollowAnimator(ch);
    default:
      return new HumanAnimator(ch);
  }
}
