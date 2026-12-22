// Birinci şahıs eller ve tutulan eşyalar (gerçek 3D modeller): sol elde el feneri, sağ elde seçili eşya.
// Yürüme sallanması, bakış gecikmesi, eşya toplama uzanması, pil değiştirme ve kullanım animasyonları.
import * as THREE from 'three';
import { createFPHand } from '../characters/CharacterFactory.js';
import { itemModel } from '../items/itemModels.js';

export class ViewModel {
  // worldCamera: oyuncunun kamerası (yalnızca en-boy için). Eller kendi sahnesinde, sabit 70° görüş
  // açılı ayrı bir kamerayla çizilir; dünyadaki ışıkların etkisi her karede bu sahnenin ışıklarına aktarılır.
  constructor(worldCamera, skin = 0) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, worldCamera.aspect || innerWidth / innerHeight, 0.01, 8);
    this.scene.add(this.camera);
    this.hemi = new THREE.HemisphereLight(0x5a74a8, 0x1c1812, 1.4);
    this.key = new THREE.DirectionalLight(0x9ab3ea, 0.8);
    this.key.position.set(0.4, 1, 0.6);
    this.spill = new THREE.PointLight(0xfff1dc, 0, 1.6, 1.5);
    this.spill.position.set(-0.1, -0.05, -0.55);
    this.camera.add(this.spill);
    this.scene.add(this.hemi, this.key);
    this.root = new THREE.Group();
    this.camera.add(this.root);
    // sol el + fener
    this.left = new THREE.Group();
    const lh = createFPHand(skin);
    lh.scale.set(-1, 1, 1);
    lh.material.side = THREE.BackSide;
    this.left.add(lh);
    this.flash = itemModel('flashlight');
    this.flash.position.set(0.035, -0.002, -0.02);
    this.left.add(this.flash);
    this.left.rotation.y = Math.PI;
    this.leftBase = new THREE.Vector3(-0.17, -0.2, -0.32);
    this.root.add(this.left);
    // sağ el + eşya
    this.right = new THREE.Group();
    const rh = createFPHand(skin);
    this.right.add(rh);
    this.right.rotation.y = Math.PI;
    this.rightBase = new THREE.Vector3(0.22, -0.24, -0.38);
    this.root.add(this.right);
    this.heldType = '';
    this.held = null;
    for (const o of [lh, rh]) {
      o.castShadow = false;
      o.receiveShadow = false;
    }
    this.root.traverse((o) => {
      if (o.isMesh) o.renderOrder = 10;
    });
    this.t = 0;
    this.reach = 0;
    this.reachV = 0;
    this.useAnim = 0;
    this.lastYaw = 0;
    this.lastPitch = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.hasFlashlight = true;
  }

  setHeld(type) {
    if (type === this.heldType) return;
    this.heldType = type;
    if (this.held) this.right.remove(this.held);
    this.held = null;
    if (type && type !== 'flashlight') {
      const m = itemModel(type);
      m.scale.multiplyScalar(1.1);
      m.position.set(-0.03, 0.02, 0.09);
      m.rotation.set(-0.3, 0.4, 0.2);
      this.right.add(m);
      this.held = m;
    }
  }

  pickup() {
    this.reachV = 1;
  }
  use() {
    this.useAnim = 1;
  }

  update(dt, p, opts) {
    this.t += dt;
    // dünya ışığını el katmanına aktar (yeraltında eller de karanlıkta kalır; fener açıksa eli aydınlatır)
    if (opts.env) {
      this.hemi.intensity = opts.env.hemi * 0.5;
      this.key.intensity = opts.env.moon * 0.22;
    }
    this.spill.intensity = opts.flashOn ? 0.9 : opts.lighterOn ? 0.5 : 0;
    this.spill.color.setHex(opts.lighterOn && !opts.flashOn ? 0xffa050 : 0xfff1dc);
    const visible = !p.dead && !p.escaped && p.hidden < 0;
    this.root.visible = visible;
    if (!visible) return;
    this.left.visible = this.hasFlashlight;
    this.right.visible = !!this.held || opts.channel === 'battery' || opts.channel === 'heal' || this.reachV > 0.05;
    // bakış gecikmesi
    let dyaw = p.yaw - this.lastYaw;
    if (dyaw > Math.PI) dyaw -= Math.PI * 2;
    if (dyaw < -Math.PI) dyaw += Math.PI * 2;
    this.swayX += (-dyaw * 0.6 - this.swayX) * Math.min(1, dt * 8);
    this.swayY += ((p.pitch - this.lastPitch) * 0.6 - this.swayY) * Math.min(1, dt * 8);
    this.lastYaw = p.yaw;
    this.lastPitch = p.pitch;
    const bobX = (p.bobX || 0) * 0.6;
    const bobY = (p.bobY || 0) * 0.5;
    const idle = Math.sin(this.t * 1.3) * 0.004;
    // toplama uzanması
    this.reachV = Math.max(0, this.reachV - dt * 2.8);
    const r = Math.sin(this.reachV * Math.PI);
    this.useAnim = Math.max(0, this.useAnim - dt * 3);
    const u = Math.sin(this.useAnim * Math.PI);
    const ch = opts.channel;
    const swap = ch === 'battery' || ch === 'charge' ? 1 : 0;
    const heal = ch === 'heal' ? 1 : 0;
    const crouchDip = (p.crouchT || 0) * 0.02;
    this.left.position.set(this.leftBase.x + this.swayX * 0.3 + bobX, this.leftBase.y + this.swayY * 0.3 - bobY - swap * 0.12 - crouchDip + idle, this.leftBase.z + swap * 0.08);
    this.left.rotation.set(-swap * 0.6 + (opts.flashOn ? 0.06 : 0.5), Math.PI - 0.18 + this.swayX * 0.5, -swap * 0.3 + 0.25);
    this.right.position.set(this.rightBase.x + this.swayX * 0.3 + bobX - r * 0.12 - swap * 0.18, this.rightBase.y + this.swayY * 0.3 - bobY + r * 0.06 + u * 0.08 - swap * 0.05 + heal * 0.05 + idle, this.rightBase.z - r * 0.25 - u * 0.12);
    this.right.rotation.set(r * 0.5 - u * 0.4 + heal * 0.8, Math.PI + this.swayX * 0.5, swap * 0.4);
  }
}
