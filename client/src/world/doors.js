// Kapı modelleri ve animasyonları (menteşeden dönen kapılar, yukarı kalkan kepenk, gizli havalandırma, tahta ve zincir kilitler)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GAME } from '@grim/shared';
import { propMaterials } from './propModels.js';
import { makeMat } from './textures.js';

const rb = (w, h, d, r = 0.015) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2));

let DM = null;
function doorMats() {
  if (DM) return DM;
  const m = propMaterials();
  DM = {
    ...m,
    doorWood: makeMat('wood', 31, {}, [60, 40, 28]),
    doorGrand: makeMat('wood', 32, {}, [40, 24, 18]),
    doorMetal: makeMat('metal', 33, { metalness: 0.5, roughness: 0.8 }, [84, 92, 96]),
    shutter: makeMat('metal', 34, { metalness: 0.4, roughness: 0.9 }, [110, 104, 92]),
    iron: new THREE.MeshStandardMaterial({ color: 0x1c1c1e, metalness: 0.8, roughness: 0.55 }),
    chain: new THREE.MeshStandardMaterial({ color: 0x5a5650, metalness: 0.9, roughness: 0.45 }),
    ledR: new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff1a1a, emissiveIntensity: 2 }),
    ledG: new THREE.MeshStandardMaterial({ color: 0x002200, emissive: 0x22ff55, emissiveIntensity: 2 }),
    plank: makeMat('wood', 35, {}, [110, 86, 60]),
  };
  return DM;
}

function panelDoor(mat, w, h, opts = {}) {
  const m = doorMats();
  const g = new THREE.Group();
  const leaf = new THREE.Mesh(rb(w, h, 0.06, 0.02), mat);
  leaf.position.set(w / 2, h / 2, 0);
  g.add(leaf);
  const insetMat = opts.inset || mat;
  for (const [y, hh] of [[h * 0.72, h * 0.36], [h * 0.27, h * 0.38]]) {
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(rb(w * 0.36, hh, 0.02, 0.01), insetMat);
      p.position.set(w / 2 + s * w * 0.21, y, 0.035 * s * 0 + 0.035);
      g.add(p);
      const p2 = p.clone();
      p2.position.z = -0.035;
      g.add(p2);
    }
  }
  if (opts.window) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.4, h * 0.22, 0.065), m.glass);
    win.position.set(w / 2, h * 0.74, 0);
    g.add(win);
  }
  // kol
  for (const z of [0.05, -0.05]) {
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), m.brass);
    knob.position.set(w - 0.09, 1.0, z);
    g.add(knob);
  }
  const plate = new THREE.Mesh(rb(0.06, 0.18, 0.08, 0.005), m.brass);
  plate.position.set(w - 0.09, 1.0, 0);
  g.add(plate);
  return g;
}

function metalDoor(w, h, window) {
  const m = doorMats();
  const g = new THREE.Group();
  const leaf = new THREE.Mesh(rb(w, h, 0.07, 0.01), m.doorMetal);
  leaf.position.set(w / 2, h / 2, 0);
  g.add(leaf);
  if (window) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.4, 0.075), m.glass);
    win.position.set(w / 2, h * 0.72, 0);
    g.add(win);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, w * 0.7, 8), m.metal);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(w / 2, 1.0, 0.07);
  g.add(bar);
  for (const y of [0.3, h - 0.3]) {
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 8), m.metal);
    hinge.position.set(0.02, y, 0.04);
    g.add(hinge);
  }
  return g;
}

function vaultDoor(w, h) {
  const m = doorMats();
  const g = new THREE.Group();
  const leaf = new THREE.Mesh(rb(w, h, 0.16, 0.03), m.doorMetal);
  leaf.position.set(w / 2, h / 2, 0);
  g.add(leaf);
  for (const z of [0.1, -0.1]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 8, 20), m.metal);
    wheel.position.set(w / 2, 1.15, z);
    g.add(wheel);
    for (let k = 0; k < 3; k++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 6), m.metal);
      spoke.rotation.z = (k * Math.PI) / 3;
      spoke.position.set(w / 2, 1.15, z);
      g.add(spoke);
    }
  }
  for (let k = 0; k < 6; k++) {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.18, 8), m.metal);
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(0.1 + (k % 2) * (w - 0.2), 0.3 + Math.floor(k / 2) * 0.85, 0);
    g.add(bolt);
  }
  // uyarı şeritleri
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.1, 0.17), new THREE.MeshStandardMaterial({ color: 0x8a6a10, roughness: 0.8 }));
  stripe.position.set(w / 2, 0.25, 0);
  g.add(stripe);
  return g;
}

function gateLeaf(w, h) {
  const m = doorMats();
  const g = new THREE.Group();
  for (let k = 0; k <= 6; k++) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, h, 6), m.iron);
    bar.position.set(0.05 + (k * (w - 0.1)) / 6, h / 2, 0);
    g.add(bar);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 6), m.iron);
    spike.position.set(bar.position.x, h + 0.06, 0);
    g.add(spike);
  }
  for (const y of [0.25, h * 0.55, h - 0.1]) {
    const rail = new THREE.Mesh(rb(w, 0.05, 0.04, 0.01), m.iron);
    rail.position.set(w / 2, y, 0);
    g.add(rail);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.02, 6, 20), m.iron);
  ring.position.set(w / 2, h * 0.55 + 0.4, 0);
  g.add(ring);
  return g;
}

function shutter(w, h) {
  const m = doorMats();
  const g = new THREE.Group();
  for (let k = 0; k < 18; k++) {
    const slat = new THREE.Mesh(rb(w, h / 18 - 0.01, 0.05, 0.01), m.shutter);
    slat.position.set(w / 2, (k + 0.5) * (h / 18), 0);
    g.add(slat);
  }
  const handle = new THREE.Mesh(rb(0.3, 0.04, 0.06, 0.01), m.metal);
  handle.position.set(w / 2, 0.2, 0.05);
  g.add(handle);
  return g;
}

export class DoorView {
  constructor(W, d, lvlY, wallMatFor) {
    this.d = d;
    this.open = false;
    this.angle = 0;
    this.target = 0;
    this.lift = 0;
    this.group = new THREE.Group();
    this.group.position.set(d.x + 0.5, lvlY, d.z + 0.5);
    if (d.dir === 'ew') this.group.rotation.y = Math.PI / 2;
    const m = doorMats();
    const w = 0.92;
    const h = d.kind === 'grand' ? 2.28 : d.kind === 'gate' ? 3.2 : 2.24;
    this.pivot = new THREE.Group();
    this.pivot.position.set(-w / 2, 0, 0);
    this.group.add(this.pivot);
    let leaf;
    this.mode = 'swing';
    switch (d.kind) {
      case 'grand':
        leaf = panelDoor(m.doorGrand, w, h, { inset: m.woodDark });
        break;
      case 'ornate': {
        leaf = panelDoor(m.woodDark, w, h, { inset: m.black });
        const skull = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), m.porcelain);
        skull.scale.set(1, 1.15, 0.5);
        skull.position.set(w / 2, 1.6, 0.05);
        leaf.add(skull);
        break;
      }
      case 'metal':
        leaf = metalDoor(w, h, true);
        break;
      case 'double':
        leaf = metalDoor(w, h, true);
        break;
      case 'security':
        leaf = metalDoor(w, h, false);
        break;
      case 'vault':
        leaf = vaultDoor(w, h);
        break;
      case 'shutter':
        leaf = shutter(w, h);
        this.mode = 'lift';
        break;
      case 'gate':
        leaf = gateLeaf(w + 0.08, h);
        break;
      case 'vent':
        leaf = new THREE.Group();
        this.mode = 'vent';
        break;
      case 'boards':
      default:
        leaf = panelDoor(m.doorWood, w, h, { inset: m.woodDark });
    }
    leaf.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.pivot.add(leaf);
    this.leaf = leaf;
    // kasa
    if (d.kind !== 'gate' && d.kind !== 'vent') {
      for (const s of [-1, 1]) {
        const jamb = new THREE.Mesh(rb(0.06, h + 0.06, 1.0, 0.01), d.kind === 'metal' || d.kind === 'security' || d.kind === 'vault' || d.kind === 'double' ? m.metal : m.woodDark);
        jamb.position.set(s * 0.49, (h + 0.06) / 2, 0);
        this.group.add(jamb);
      }
      const head = new THREE.Mesh(rb(1.04, 0.08, 1.0, 0.01), d.kind === 'metal' || d.kind === 'security' || d.kind === 'vault' ? m.metal : m.woodDark);
      head.position.set(0, h + 0.04, 0);
      this.group.add(head);
    }
    // gizli geçit: duvar gibi görünen tıkaç + havalandırma ızgarası
    if (d.kind === 'vent') {
      this.plug = new THREE.Group();
      const wallMat = wallMatFor ? wallMatFor() : m.concrete;
      const block = new THREE.Mesh(new THREE.BoxGeometry(1.0, GAME.WALL_H, 0.98), wallMat);
      block.position.y = GAME.WALL_H / 2;
      this.plug.add(block);
      for (const z of [0.5, -0.5]) {
        const grill = new THREE.Group();
        const frame = new THREE.Mesh(rb(0.62, 0.42, 0.03, 0.005), m.metal);
        grill.add(frame);
        for (let k = 0; k < 6; k++) {
          const slat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.025, 0.035), m.black);
          slat.position.set(0, -0.15 + k * 0.06, 0.005);
          grill.add(slat);
        }
        for (const [sx, sy] of [[-0.27, 0.17], [0.27, 0.17], [-0.27, -0.17], [0.27, -0.17]]) {
          const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.04, 6), m.brass);
          screw.rotation.x = Math.PI / 2;
          screw.position.set(sx, sy, 0.01);
          grill.add(screw);
        }
        grill.position.set(0, 0.45, z);
        this.plug.add(grill);
      }
      this.group.add(this.plug);
      // açıldıktan sonra yerde duran kapak
      this.fallen = new THREE.Mesh(rb(0.62, 0.03, 0.42, 0.005), m.metal);
      this.fallen.position.set(0.15, 0.02, 0.6);
      this.fallen.rotation.y = 0.4;
      this.fallen.visible = false;
      this.group.add(this.fallen);
    }
    // kilit görselleri
    this.lockVisuals = new THREE.Group();
    this.group.add(this.lockVisuals);
    const lock = d.lock;
    if (lock && lock.type === 'tool' && lock.look === 'boards') {
      for (const [y, rz] of [[0.6, 0.35], [1.25, -0.3], [1.8, 0.25]]) {
        for (const z of [0.09, -0.09]) {
          const plank = new THREE.Mesh(rb(1.15, 0.16, 0.04, 0.01), m.plank);
          plank.position.set(0, y, z);
          plank.rotation.z = rz;
          plank.castShadow = true;
          this.lockVisuals.add(plank);
        }
      }
    }
    if (lock && lock.type === 'tool' && lock.look === 'chain') {
      const links = 14;
      for (const z of [0.09, -0.09]) {
        for (let k = 0; k < links; k++) {
          const link = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 6, 10), m.chain);
          const t = k / (links - 1);
          link.position.set(-0.45 + t * 0.9, 1.05 + Math.sin(t * Math.PI) * -0.12 + (k % 2) * 0.01, z);
          link.rotation.y = k % 2 ? Math.PI / 2 : 0;
          this.lockVisuals.add(link);
        }
        const pad = new THREE.Mesh(rb(0.12, 0.14, 0.05, 0.02), m.brass);
        pad.position.set(0, 0.88, z * 1.2);
        this.lockVisuals.add(pad);
      }
    }
    if (lock && (lock.type === 'card' || lock.type === 'power')) {
      for (const z of [0.5, -0.5]) {
        const reader = new THREE.Group();
        const box = new THREE.Mesh(rb(0.12, 0.18, 0.04, 0.01), m.black);
        reader.add(box);
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.045), m.ledR);
        led.position.y = 0.06;
        reader.add(led);
        reader.position.set(0.62, 1.2, z * 1.06);
        this.group.add(reader);
        (this.leds ||= []).push(led);
      }
    }
  }

  setState(open, lock, hidden) {
    this.open = open;
    this.target = open ? (this.d.kind === 'gate' ? -1.6 : -1.72) : 0;
    if (!lock) this.lockVisuals.visible = false;
    if (this.leds) for (const l of this.leds) l.material = lock ? doorMats().ledR : doorMats().ledG;
    if (this.plug) {
      this.plug.visible = !!hidden;
      this.fallen.visible = !hidden;
    }
  }

  update(dt) {
    if (this.mode === 'lift') {
      const t = this.open ? 1 : 0;
      this.lift += (t - this.lift) * Math.min(1, dt * 2.5);
      this.pivot.position.y = this.lift * 2.0;
      this.pivot.scale.y = 1 - this.lift * 0.85;
      return;
    }
    if (Math.abs(this.target - this.angle) > 0.001) {
      this.angle += (this.target - this.angle) * Math.min(1, dt * (this.slam ? 14 : 4.5));
      this.pivot.rotation.y = this.angle;
      if (Math.abs(this.target - this.angle) < 0.01) this.slam = false;
    }
  }
}
