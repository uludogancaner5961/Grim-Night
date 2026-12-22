// Lambalar, makineler (sigorta kutusu, mekanizma, tuş takımı, kol), geçitler (merdiven, kapak, kuyu) ve pencere modelleri
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { propMaterials } from './propModels.js';
import { GAME } from '@grim/shared';

const rb = (w, h, d, r = 0.015) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2));

export function bulbMaterial(color = 0xffd9a0) {
  return new THREE.MeshStandardMaterial({ color: 0x222018, emissive: color, emissiveIntensity: 0, roughness: 0.4 });
}

// ---------------- lambalar ----------------
export function buildLamp(type, bulbMat) {
  const m = propMaterials();
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  switch (type) {
    case 'chandelier': {
      add(new THREE.CylinderGeometry(0.008, 0.008, 0.55, 4), m.metal, 0, 0.32, 0);
      const ring = add(new THREE.TorusGeometry(0.42, 0.02, 6, 24), m.brass, 0, 0, 0);
      ring.rotation.x = Math.PI / 2;
      add(new THREE.SphereGeometry(0.07, 8, 6), m.brass, 0, 0.05, 0);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        add(new THREE.CylinderGeometry(0.02, 0.025, 0.1, 6), m.wax, Math.cos(a) * 0.42, 0.06, Math.sin(a) * 0.42);
        const f = add(new THREE.SphereGeometry(0.025, 6, 6), bulbMat, Math.cos(a) * 0.42, 0.14, Math.sin(a) * 0.42);
        f.scale.y = 1.6;
      }
      // örümcek ağı
      const web = add(new THREE.ConeGeometry(0.42, 0.5, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0x9a9a9a, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false }), 0, 0.3, 0);
      web.rotation.x = Math.PI;
      break;
    }
    case 'tube': {
      add(rb(1.3, 0.06, 0.2, 0.01), m.metalWhite, 0, 0.05, 0);
      add(new THREE.CylinderGeometry(0.025, 0.025, 1.2, 8), bulbMat, 0, 0, 0.04).rotation.z = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.025, 0.025, 1.2, 8), bulbMat, 0, 0, -0.04).rotation.z = Math.PI / 2;
      break;
    }
    case 'industrial': {
      add(new THREE.CylinderGeometry(0.008, 0.008, 0.7, 4), m.metal, 0, 0.4, 0);
      add(new THREE.LatheGeometry([[0.05, 0.05], [0.12, 0.02], [0.32, -0.15], [0.33, -0.17]].map(([a, b]) => new THREE.Vector2(a, b)), 16), m.metalPaint, 0, 0, 0).material.side = THREE.DoubleSide;
      add(new THREE.SphereGeometry(0.08, 10, 8), bulbMat, 0, -0.08, 0);
      break;
    }
    case 'desk': {
      // masa lambası: ağır taban, eğik kol, konik abajur
      add(new THREE.CylinderGeometry(0.09, 0.1, 0.025, 16), m.brass, 0, 0.012, 0);
      const arm = add(new THREE.CylinderGeometry(0.008, 0.008, 0.36, 6), m.brass, 0.02, 0.19, 0);
      arm.rotation.z = -0.18;
      const shade = add(new THREE.LatheGeometry([[0.03, 0.05], [0.06, 0.04], [0.13, -0.06], [0.135, -0.07]].map(([a, b]) => new THREE.Vector2(a, b)), 16), m.metalPaint, 0.06, 0.36, 0);
      shade.material = shade.material.clone();
      shade.material.side = THREE.DoubleSide;
      shade.rotation.z = 0.35;
      add(new THREE.SphereGeometry(0.035, 10, 8), bulbMat, 0.075, 0.33, 0);
      break;
    }
    case 'sconce': {
      // koridor tavan ışığı: yassı opal cam
      add(new THREE.CylinderGeometry(0.13, 0.13, 0.02, 16), m.metal, 0, 0.12, 0);
      const glass = add(new THREE.SphereGeometry(0.12, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), bulbMat, 0, 0.115, 0);
      glass.scale.y = 0.6;
      break;
    }
    case 'emergency': {
      // acil durum ışığı: metal kutu + kırmızı lens
      add(rb(0.28, 0.1, 0.1, 0.01), m.metalPaint, 0, 0.08, 0);
      add(rb(0.22, 0.05, 0.06, 0.01), bulbMat, 0, 0.02, 0);
      break;
    }
    case 'bulb': {
      add(new THREE.CylinderGeometry(0.006, 0.006, 0.4, 4), m.black, 0, 0.22, 0);
      add(new THREE.SphereGeometry(0.06, 10, 8), bulbMat, 0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = add(new THREE.TorusGeometry(0.075, 0.004, 4, 12, Math.PI), m.metal, 0, 0, 0);
        w.rotation.y = (k * Math.PI) / 4;
      }
      break;
    }
    case 'street': {
      add(new THREE.CylinderGeometry(0.06, 0.09, 4.2, 8), m.iron || m.black, 0, -2.1, 0);
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 6), m.black, 0.25, 0.05, 0).rotation.z = Math.PI / 2;
      add(new THREE.ConeGeometry(0.2, 0.25, 8, 1, true), m.black, 0.5, 0.0, 0).material.side = THREE.DoubleSide;
      add(new THREE.SphereGeometry(0.07, 8, 6), bulbMat, 0.5, -0.08, 0);
      break;
    }
    case 'lantern': {
      add(new THREE.CylinderGeometry(0.07, 0.09, 0.03, 10), m.black, 0, 0.015, 0);
      add(new THREE.CylinderGeometry(0.065, 0.065, 0.18, 10, 1, true), m.glass, 0, 0.12, 0);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        add(new THREE.CylinderGeometry(0.006, 0.006, 0.18, 4), m.black, Math.cos(a) * 0.065, 0.12, Math.sin(a) * 0.065);
      }
      add(new THREE.ConeGeometry(0.08, 0.06, 10), m.black, 0, 0.24, 0);
      add(new THREE.TorusGeometry(0.04, 0.006, 4, 10), m.black, 0, 0.3, 0);
      const f = add(new THREE.SphereGeometry(0.022, 6, 6), bulbMat, 0, 0.1, 0);
      f.scale.y = 1.8;
      break;
    }
    case 'candles': {
      for (let k = 0; k < 4; k++) {
        const h = 0.08 + (k % 3) * 0.05;
        const x = (k % 2) * 0.1 - 0.05;
        const z = Math.floor(k / 2) * 0.1 - 0.05;
        add(new THREE.CylinderGeometry(0.02, 0.025, h, 8), m.wax, x, h / 2, z);
        const f = add(new THREE.SphereGeometry(0.012, 6, 6), bulbMat, x, h + 0.02, z);
        f.scale.y = 2;
      }
      break;
    }
    default: {
      // ceiling: kumaş abajurlu sarkıt
      add(new THREE.CylinderGeometry(0.006, 0.006, 0.45, 4), m.black, 0, 0.25, 0);
      const shade = add(new THREE.CylinderGeometry(0.12, 0.25, 0.22, 14, 1, true), m.fabricWhite, 0, 0, 0);
      shade.material = shade.material.clone();
      shade.material.side = THREE.DoubleSide;
      add(new THREE.SphereGeometry(0.05, 8, 6), bulbMat, 0, -0.04, 0);
    }
  }
  return g;
}

export const LAMP_LIGHT = {
  chandelier: { color: 0xffb46b, intensity: 7, distance: 11 },
  ceiling: { color: 0xffcf96, intensity: 5, distance: 9 },
  tube: { color: 0xcfe8ff, intensity: 6, distance: 10 },
  industrial: { color: 0xffe1b0, intensity: 7, distance: 12 },
  bulb: { color: 0xffc27a, intensity: 4, distance: 8 },
  street: { color: 0xffb070, intensity: 10, distance: 14 },
  lantern: { color: 0xff9a40, intensity: 3.2, distance: 7 },
  candles: { color: 0xff8a30, intensity: 2.6, distance: 6 },
  desk: { color: 0xffc98a, intensity: 3.4, distance: 6.5 },
  sconce: { color: 0xffd6a2, intensity: 3.8, distance: 7.5 },
  emergency: { color: 0xff4a32, intensity: 2.4, distance: 6.5 },
};

// ---------------- makineler ----------------
export function buildMachine(mc) {
  const m = propMaterials();
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  const parts = {};
  const ledOff = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2020, emissiveIntensity: 1.6 });
  switch (mc.type) {
    case 'generator': {
      // taşınabilir jeneratör: boru şasi, motor bloğu, kırmızı depo, marş ipi, egzoz, vana çarkı yuvası
      const frame = m.metal;
      const zc = 0.42;
      for (const [x, z] of [[-0.42, zc - 0.28], [0.42, zc - 0.28], [-0.42, zc + 0.28], [0.42, zc + 0.28]]) add(new THREE.CylinderGeometry(0.02, 0.02, 0.62, 8), frame, x, 0.31, z);
      for (const z of [zc - 0.28, zc + 0.28]) {
        const bar = add(new THREE.CylinderGeometry(0.02, 0.02, 0.86, 8), frame, 0, 0.62, z);
        bar.rotation.z = Math.PI / 2;
      }
      add(rb(0.5, 0.32, 0.42, 0.03), m.metalPaint, -0.08, 0.3, zc);
      add(rb(0.22, 0.26, 0.3, 0.02), m.black, 0.26, 0.28, zc);
      const tank = add(rb(0.62, 0.16, 0.44, 0.05), new THREE.MeshStandardMaterial({ color: 0x7e1a14, roughness: 0.5, metalness: 0.4 }), 0, 0.72, zc);
      void tank;
      parts.cap = add(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 12), m.metal, 0.18, 0.815, zc);
      parts.cap.visible = false;
      add(new THREE.CylinderGeometry(0.03, 0.035, 0.18, 10), m.black, -0.36, 0.5, zc + 0.12).rotation.z = Math.PI / 2;
      add(rb(0.06, 0.08, 0.03, 0.01), m.black, 0.38, 0.42, zc - 0.1);
      const wheel = add(new THREE.TorusGeometry(0.06, 0.008, 6, 20), m.metal, -0.3, 0.32, zc - 0.23);
      wheel.visible = false;
      const plug = add(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 8), new THREE.MeshStandardMaterial({ color: 0xc8571f, roughness: 0.55 }), 0.2, 0.9, 0.08);
      plug.visible = false;
      parts.slots = [plug, parts.cap, wheel];
      parts.led = add(new THREE.SphereGeometry(0.018, 8, 6), ledOff, 0.36, 0.5, zc - 0.1);
      break;
    }
    case 'fusebox': {
      add(rb(0.55, 0.75, 0.16, 0.01), m.metalPaint, 0, 1.4, 0.08);
      const door = add(rb(0.53, 0.72, 0.02, 0.005), m.metalPaint, 0.27, 1.4, 0.17);
      door.geometry.translate(-0.27, 0, 0);
      door.position.x = 0.27;
      door.rotation.y = 1.9;
      parts.slots = [];
      for (let k = 0; k < mc.count; k++) {
        const y = 1.65 - k * (0.5 / Math.max(1, mc.count - 1));
        add(rb(0.22, 0.08, 0.05, 0.005), m.black, -0.08, y, 0.17);
        const fuse = add(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 10), m.porcelain, -0.08, y, 0.2);
        fuse.rotation.z = Math.PI / 2;
        fuse.visible = false;
        parts.slots.push(fuse);
      }
      parts.led = add(new THREE.SphereGeometry(0.02, 8, 6), ledOff, 0.18, 1.72, 0.17);
      add(rb(0.1, 0.2, 0.05, 0.01), m.black, 0.16, 1.3, 0.17);
      parts.breaker = add(rb(0.04, 0.12, 0.04, 0.01), m.ledRed, 0.16, 1.28, 0.2);
      // kablolar
      for (let k = 0; k < 3; k++) add(new THREE.CylinderGeometry(0.012, 0.012, 1.2, 6), m.black, -0.18 + k * 0.08, 2.4, 0.05);
      add(new THREE.PlaneGeometry(0.2, 0.1), new THREE.MeshStandardMaterial({ color: 0xd8b020, roughness: 0.8 }), 0, 1.86, 0.165);
      break;
    }
    case 'gate_mech': {
      add(rb(0.9, 0.9, 0.35, 0.03), m.rust, 0, 1.1, 0.18);
      parts.slots = [];
      for (let k = 0; k < 2; k++) {
        const x = -0.2 + k * 0.4;
        add(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 10), m.metal, x, 1.15, 0.38).rotation.x = Math.PI / 2;
        const gear = new THREE.Group();
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 16), m.metal);
        disc.rotation.x = Math.PI / 2;
        gear.add(disc);
        for (let t = 0; t < 12; t++) {
          const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), m.metal);
          const a = (t / 12) * Math.PI * 2;
          tooth.position.set(Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0);
          tooth.rotation.z = a;
          gear.add(tooth);
        }
        gear.position.set(x, 1.15, 0.42);
        gear.visible = false;
        g.add(gear);
        parts.slots.push(gear);
      }
      parts.led = add(new THREE.SphereGeometry(0.03, 8, 6), ledOff, 0, 1.48, 0.36);
      add(new THREE.PlaneGeometry(0.5, 0.08), new THREE.MeshStandardMaterial({ color: 0xb02020, roughness: 0.9 }), 0, 0.75, 0.355);
      break;
    }
    case 'keypad': {
      add(rb(0.2, 0.28, 0.05, 0.01), m.metal, 0, 1.3, 0.03);
      parts.screen = add(new THREE.PlaneGeometry(0.14, 0.04), new THREE.MeshStandardMaterial({ color: 0x100000, emissive: 0xff3010, emissiveIntensity: 1 }), 0, 1.4, 0.056);
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 3; c++) add(rb(0.035, 0.03, 0.015, 0.004), m.metalWhite, -0.045 + c * 0.045, 1.33 - r * 0.04, 0.06);
      break;
    }
    case 'lever': {
      add(rb(0.22, 0.4, 0.06, 0.01), m.rust, 0, 1.2, 0.03);
      const arm = new THREE.Group();
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 8), m.metal);
      rod.position.y = 0.22;
      arm.add(rod);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), m.black);
      knob.position.y = 0.46;
      arm.add(knob);
      arm.position.set(0, 1.2, 0.08);
      arm.rotation.x = -0.6;
      g.add(arm);
      parts.arm = arm;
      parts.led = add(new THREE.SphereGeometry(0.02, 8, 6), ledOff, 0.07, 1.36, 0.07);
      parts.rope = add(new THREE.TorusGeometry(0.06, 0.012, 6, 12), m.fabricWhite, 0, 1.0, 0.1);
      parts.rope.visible = false;
      break;
    }
    case 'shrine': {
      parts.glow = add(new THREE.SphereGeometry(0.1, 12, 10), new THREE.MeshStandardMaterial({ color: 0x101018, emissive: 0x6080ff, emissiveIntensity: 0 }), 0, 2.0, -0.12);
      break;
    }
    default:
      break;
  }
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return { group: g, parts };
}

// Duvar yüzüne monte edilen bir nesnenin dünya konumu/rotasyonu
export function wallMount(x, z, face) {
  const off = 0.02;
  switch (face) {
    case 'S':
      return { x: x + 0.5, z: z + 1 + off, rot: 0 };
    case 'N':
      return { x: x + 0.5, z: z - off, rot: Math.PI };
    case 'E':
      return { x: x + 1 + off, z: z + 0.5, rot: Math.PI / 2 };
    default:
      return { x: x - off, z: z + 0.5, rot: -Math.PI / 2 };
  }
}

// ---------------- geçitler ----------------
export function buildPortalEnd(kind, isTop, locked) {
  const m = propMaterials();
  const g = new THREE.Group();
  const parts = {};
  const add = (geo, mat, x, y, z) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  const dark = new THREE.MeshBasicMaterial({ color: 0x000000 });
  if (kind === 'stairs') {
    if (isTop) {
      // zeminde aşağı inen merdiven boşluğu
      add(new THREE.BoxGeometry(1, 0.01, 1), dark, 0, -3.0, 0);
      for (const [x, z, ry] of [[-0.5, 0, Math.PI / 2], [0.5, 0, -Math.PI / 2], [0, -0.5, 0], [0, 0.5, Math.PI]]) {
        const w = add(new THREE.PlaneGeometry(1, 3), m.concrete, x, -1.5, z);
        w.rotation.y = ry;
      }
      for (let k = 0; k < 8; k++) add(rb(0.9, 0.06, 0.3, 0.01), m.woodDark, 0, -0.2 - k * 0.34, -0.35 + k * 0.1);
      for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) add(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 6), m.woodDark, x, 0.5, z);
      for (const [x, z, rz, ry] of [[-0.5, 0, 0, Math.PI / 2], [0.5, 0, 0, Math.PI / 2], [0, -0.5, 0, 0]]) {
        const r = add(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 6), m.woodDark, x, 1.0, z);
        r.rotation.set(Math.PI / 2, ry, rz);
        if (ry === 0) r.rotation.set(0, 0, Math.PI / 2);
      }
    } else {
      // yukarı çıkan merdiven
      for (let k = 0; k < 9; k++) add(rb(0.9, 0.06, 0.3, 0.01), m.concrete, 0, 0.15 + k * 0.33, 0.4 - k * 0.1);
      add(new THREE.BoxGeometry(1, 0.01, 1), dark, 0, GAME.WALL_H - 0.02, 0);
      add(new THREE.CylinderGeometry(0.025, 0.025, 3.0, 6), m.metal, 0.45, 1.6, 0);
    }
  } else if (kind === 'hatch') {
    if (isTop) {
      add(rb(1.0, 0.06, 1.0, 0.01), m.metal, 0, 0.03, 0);
      add(new THREE.BoxGeometry(0.8, 0.07, 0.8), dark, 0, 0.035, 0);
      const lid = new THREE.Group();
      const plate = new THREE.Mesh(rb(0.8, 0.05, 0.8, 0.01), m.rust);
      plate.position.set(0, 0, 0.4);
      lid.add(plate);
      lid.position.set(0, 0.08, -0.4);
      g.add(lid);
      parts.lid = lid;
      parts.chain = new THREE.Group();
      for (let k = 0; k < 10; k++) {
        const link = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.01, 6, 10), m.metal);
        link.position.set(-0.4 + k * 0.09, 0.12, 0);
        link.rotation.x = k % 2 ? Math.PI / 2 : 0;
        parts.chain.add(link);
      }
      const pad = new THREE.Mesh(rb(0.1, 0.12, 0.05, 0.02), m.brass);
      pad.position.set(0, 0.08, 0.06);
      parts.chain.add(pad);
      g.add(parts.chain);
      for (let k = 0; k < 6; k++) add(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 6), m.metal, 0, -0.4 - k * 0.45, 0.3).rotation.z = Math.PI / 2;
    } else {
      for (const x of [-0.25, 0.25]) add(new THREE.CylinderGeometry(0.02, 0.02, GAME.WALL_H, 6), m.metal, x, GAME.WALL_H / 2, 0.35);
      for (let k = 0; k < 9; k++) add(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 6), m.metal, 0, 0.3 + k * 0.32, 0.35).rotation.z = Math.PI / 2;
      add(new THREE.BoxGeometry(0.9, 0.01, 0.9), dark, 0, GAME.WALL_H - 0.01, 0);
    }
  } else if (kind === 'well') {
    if (isTop) {
      const ring = add(new THREE.LatheGeometry([[0.55, 0], [0.62, 0], [0.62, 0.85], [0.66, 0.9], [0.5, 0.9], [0.5, 0.0]].map(([a, b]) => new THREE.Vector2(a, b)), 18), m.stone, 0, 0, 0);
      ring.castShadow = true;
      add(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 18), dark, 0, 0.3, 0);
      for (const x of [-0.6, 0.6]) add(new THREE.CylinderGeometry(0.05, 0.06, 1.9, 6), m.woodDark, x, 1.0, 0);
      add(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 8), m.woodDark, 0, 1.75, 0).rotation.z = Math.PI / 2;
      const roof = add(new THREE.ConeGeometry(0.95, 0.6, 4), m.woodMid, 0, 2.2, 0);
      roof.rotation.y = Math.PI / 4;
      parts.rope = add(new THREE.CylinderGeometry(0.012, 0.012, 1.6, 4), m.fabricWhite, 0, 1.0, 0);
      parts.rope.visible = !locked;
    } else {
      parts.rope = add(new THREE.CylinderGeometry(0.015, 0.015, 2.9, 4), m.fabricWhite, 0, 1.45, 0);
      parts.rope.visible = !locked;
      add(new THREE.CylinderGeometry(0.5, 0.5, 0.01, 18), new THREE.MeshBasicMaterial({ color: 0x223044 }), 0, 2.88, 0);
      const shaft = add(new THREE.CylinderGeometry(0.03, 0.6, 2.8, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0x5a78a8, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.DoubleSide }), 0, 1.45, 0);
      shaft.renderOrder = 5;
    }
  }
  return { group: g, parts };
}

// ---------------- pencere ----------------
export function buildWindow(dir, h) {
  const m = propMaterials();
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  const W0 = 0.18;
  const W1 = 0.82;
  const Y0 = 0.95;
  const Y1 = 2.25;
  const w = W1 - W0;
  const hh = Y1 - Y0;
  // pervazlar (duvar kalınlığı boyunca) – yerel koordinat: x duvar boyunca [-0.5,0.5], z kalınlık
  add(new THREE.BoxGeometry(0.04, hh, 1.0), m.woodDark, W0 - 0.5 + 0.02, (Y0 + Y1) / 2, 0);
  add(new THREE.BoxGeometry(0.04, hh, 1.0), m.woodDark, W1 - 0.5 - 0.02, (Y0 + Y1) / 2, 0);
  add(new THREE.BoxGeometry(w, 0.04, 1.0), m.woodDark, 0, Y1 - 0.02, 0);
  add(new THREE.BoxGeometry(w + 0.1, 0.05, 1.08), m.woodMid, 0, Y0 + 0.02, 0);
  // cam + kayıt
  add(new THREE.BoxGeometry(w - 0.04, hh - 0.04, 0.01), m.glass, 0, (Y0 + Y1) / 2, 0);
  add(new THREE.BoxGeometry(0.03, hh, 0.05), m.woodDark, 0, (Y0 + Y1) / 2, 0);
  add(new THREE.BoxGeometry(w, 0.03, 0.05), m.woodDark, 0, (Y0 + Y1) / 2 + 0.15, 0);
  // kırık cam parçası ve tahta
  if (Math.random() < 0.3) add(rb(w + 0.1, 0.12, 0.03, 0.01), m.woodMid, 0, (Y0 + Y1) / 2 + 0.1, 0.52).rotation.z = 0.3;
  void h;
  // dir: 0:+x yüzü... pencere grubunun eksenini duvar yönüne çevir
  g.rotation.y = dir === 0 || dir === 1 ? Math.PI / 2 : 0;
  return g;
}
