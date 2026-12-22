// Mobilya ve sahne nesnesi modelleri. Her model +z yönüne bakar, ayak izi orijinde ortalanmıştır.
// Basit kutular yerine pahlı kenarlı geometri, torna (lathe) profilleri ve çok parçalı yapılar kullanılır.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeMat } from './textures.js';

let M = null;
export function propMaterials() {
  if (M) return M;
  M = {
    woodDark: makeMat('wood', 3, {}, [52, 34, 24]),
    woodMid: makeMat('wood', 4, {}, [92, 64, 42]),
    woodPale: makeMat('wood', 5, {}, [120, 100, 76]),
    fabricRed: makeMat('fabric', 6, {}, [92, 26, 30]),
    fabricGrey: makeMat('fabric', 7, {}, [72, 74, 78]),
    fabricWhite: makeMat('fabric', 8, {}, [170, 166, 156]),
    fabricGreen: makeMat('fabric', 9, {}, [44, 62, 48]),
    metal: makeMat('metal', 10, { metalness: 0.7, roughness: 0.9 }),
    metalPaint: makeMat('metal', 11, { metalness: 0.3, roughness: 1 }, [70, 92, 86]),
    metalWhite: makeMat('metal', 12, { metalness: 0.25, roughness: 1 }, [176, 178, 172]),
    rust: makeMat('metal', 13, { metalness: 0.4, roughness: 1 }, [96, 62, 44]),
    stone: makeMat('rock', 14, {}),
    concrete: makeMat('concrete', 15, {}, 120),
    porcelain: new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.35 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x9fb8b0, roughness: 0.15, transmission: 0, transparent: true, opacity: 0.28, depthWrite: false }),
    liquid: new THREE.MeshStandardMaterial({ color: 0x2b6b3a, emissive: 0x1d6b2e, emissiveIntensity: 0.9, roughness: 0.2, transparent: true, opacity: 0.85 }),
    black: new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.6 }),
    ledRed: new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff2010, emissiveIntensity: 2.2 }),
    ledGreen: new THREE.MeshStandardMaterial({ color: 0x003000, emissive: 0x20ff40, emissiveIntensity: 1.6 }),
    fire: new THREE.MeshStandardMaterial({ color: 0x401000, emissive: 0xff6a1a, emissiveIntensity: 3 }),
    wax: new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.6, emissive: 0x2a1a00, emissiveIntensity: 0.15 }),
    paper: new THREE.MeshStandardMaterial({ color: 0xcfc4a8, roughness: 0.95 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x3a2018, roughness: 0.55 }),
    brass: new THREE.MeshStandardMaterial({ color: 0x9a7a3a, metalness: 0.85, roughness: 0.4 }),
    carPaint: new THREE.MeshStandardMaterial({ color: 0x2a3036, metalness: 0.5, roughness: 0.55 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 }),
    sheet: makeMat('fabric', 16, { side: THREE.DoubleSide }, [150, 146, 138]),
  };
  return M;
}

function rbox(w, h, d, r = 0.02) {
  return new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2));
}

class B {
  constructor() {
    this.g = new THREE.Group();
  }
  box(w, h, d, mat, x, y, z, r = 0.02, ry = 0) {
    const m = new THREE.Mesh(rbox(w, h, d, r), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    this.g.add(m);
    return m;
  }
  cyl(rt, rb, h, mat, x, y, z, seg = 12, rx = 0, rz = 0) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.rotation.z = rz;
    this.g.add(m);
    return m;
  }
  lathe(points, mat, x, y, z, seg = 16) {
    const m = new THREE.Mesh(new THREE.LatheGeometry(points.map(([a, b]) => new THREE.Vector2(a, b)), seg), mat);
    m.position.set(x, y, z);
    this.g.add(m);
    return m;
  }
  mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    this.g.add(m);
    return m;
  }
  legs(w, d, h, mat, inset = 0.06, r = 0.025, turned = false) {
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const x = sx * (w / 2 - inset);
        const z = sz * (d / 2 - inset);
        if (turned) this.lathe([[0, 0], [r * 0.9, 0], [r * 1.2, h * 0.15], [r * 0.7, h * 0.4], [r * 1.3, h * 0.6], [r * 0.8, h * 0.85], [r * 1.1, h], [0, h]], mat, x, 0, z, 8);
        else this.cyl(r, r * 0.8, h, mat, x, h / 2, z, 6);
      }
  }
}

const P = {
  bed() {
    const m = propMaterials();
    const b = new B();
    // başlık + ayak ucu (oyma)
    b.box(1.0, 1.15, 0.08, m.woodDark, 0, 0.575, -0.96, 0.03);
    b.box(1.0, 0.75, 0.07, m.woodDark, 0, 0.375, 0.96, 0.03);
    for (const x of [-0.46, 0.46]) {
      b.lathe([[0, 0], [0.04, 0], [0.05, 1.1], [0.06, 1.2], [0.03, 1.28], [0, 1.3]], m.woodDark, x, 0, -0.96, 8);
      b.lathe([[0, 0], [0.035, 0], [0.04, 0.8], [0.05, 0.86], [0, 0.9]], m.woodDark, x, 0, 0.96, 8);
    }
    b.box(0.96, 0.14, 1.86, m.woodMid, 0, 0.3, 0, 0.02);
    b.box(0.92, 0.2, 1.8, m.fabricWhite, 0, 0.46, 0, 0.08);
    b.box(0.6, 0.12, 0.34, m.fabricWhite, 0, 0.6, -0.68, 0.06);
    // buruşuk yorgan
    const quilt = b.box(0.96, 0.08, 1.1, m.fabricRed, 0, 0.58, 0.3, 0.04);
    quilt.rotation.z = 0.03;
    return b.g;
  },
  hospital_bed() {
    const m = propMaterials();
    const b = new B();
    for (const z of [-0.95, 0.95]) {
      for (const x of [-0.44, 0.44]) b.cyl(0.02, 0.02, 1.0, m.metalWhite, x, 0.5, z, 6);
      b.cyl(0.02, 0.02, 0.88, m.metalWhite, 0, 0.98, z, 6, 0, Math.PI / 2);
      b.cyl(0.02, 0.02, 0.88, m.metalWhite, 0, 0.6, z, 6, 0, Math.PI / 2);
    }
    b.box(0.92, 0.06, 1.9, m.metalWhite, 0, 0.52, 0, 0.01);
    b.box(0.86, 0.14, 1.8, m.fabricWhite, 0, 0.62, 0, 0.06);
    b.box(0.55, 0.1, 0.3, m.fabricWhite, 0, 0.73, -0.7, 0.05);
    for (const x of [-0.46, 0.46]) b.cyl(0.012, 0.012, 1.3, m.metalWhite, x, 0.82, 0.1, 6, Math.PI / 2);
    for (const [x, z] of [[-0.4, -0.85], [0.4, -0.85], [-0.4, 0.85], [0.4, 0.85]]) b.cyl(0.05, 0.05, 0.04, m.tire, x, 0.05, z, 10, 0, Math.PI / 2);
    return b.g;
  },
  wardrobe() {
    const m = propMaterials();
    const b = new B();
    b.box(0.95, 2.1, 0.62, m.woodDark, 0, 1.08, 0, 0.03);
    b.box(1.0, 0.08, 0.66, m.woodDark, 0, 2.17, 0, 0.02);
    b.box(1.0, 0.1, 0.66, m.woodDark, 0, 0.05, 0, 0.02);
    for (const x of [-0.235, 0.235]) {
      b.box(0.44, 1.86, 0.03, m.woodMid, x, 1.1, 0.32, 0.015);
      b.box(0.3, 0.7, 0.01, m.woodDark, x, 1.5, 0.34, 0.005);
      b.box(0.3, 0.6, 0.01, m.woodDark, x, 0.7, 0.34, 0.005);
    }
    for (const x of [-0.04, 0.04]) b.cyl(0.012, 0.012, 0.06, m.brass, x, 1.1, 0.36, 8, Math.PI / 2);
    // kapı aralığı (karanlık boşluk)
    b.box(0.012, 1.86, 0.02, m.black, 0, 1.1, 0.33, 0.001);
    return b.g;
  },
  locker() {
    const m = propMaterials();
    const b = new B();
    b.box(0.9, 1.95, 0.55, m.metalPaint, 0, 0.975, 0, 0.01);
    for (const x of [-0.22, 0.22]) {
      b.box(0.42, 1.85, 0.02, m.metalPaint, x, 0.98, 0.28, 0.005);
      for (let k = 0; k < 5; k++) b.box(0.26, 0.015, 0.01, m.black, x, 1.65 - k * 0.04, 0.295, 0.002);
      b.box(0.03, 0.12, 0.02, m.metal, x + 0.16, 1.0, 0.3, 0.005);
    }
    return b.g;
  },
  nightstand() {
    const m = propMaterials();
    const b = new B();
    b.box(0.5, 0.56, 0.45, m.woodMid, 0, 0.32, 0, 0.02);
    b.legs(0.48, 0.42, 0.06, m.woodDark, 0.04, 0.02);
    b.box(0.44, 0.18, 0.02, m.woodDark, 0, 0.42, 0.23, 0.01);
    b.cyl(0.015, 0.015, 0.03, m.brass, 0, 0.42, 0.25, 8, Math.PI / 2);
    return b.g;
  },
  dresser() {
    const m = propMaterials();
    const b = new B();
    b.box(1.8, 0.86, 0.5, m.woodDark, 0, 0.47, 0, 0.02);
    b.box(1.86, 0.04, 0.54, m.woodMid, 0, 0.9, 0, 0.01);
    for (let r = 0; r < 3; r++)
      for (const x of [-0.45, 0.45]) {
        b.box(0.84, 0.22, 0.02, m.woodMid, x, 0.2 + r * 0.25, 0.26, 0.01);
        b.cyl(0.015, 0.015, 0.03, m.brass, x, 0.2 + r * 0.25, 0.28, 8, Math.PI / 2);
      }
    b.box(0.9, 0.9, 0.03, m.woodDark, 0, 1.4, -0.22, 0.02);
    b.box(0.78, 0.78, 0.01, m.glass, 0, 1.4, -0.2, 0.002);
    return b.g;
  },
  bookshelf() {
    const m = propMaterials();
    const b = new B();
    b.box(1.8, 2.2, 0.06, m.woodDark, 0, 1.1, -0.2, 0.01);
    for (const x of [-0.88, 0.88]) b.box(0.05, 2.2, 0.42, m.woodDark, x, 1.1, 0, 0.01);
    for (let k = 0; k < 5; k++) b.box(1.76, 0.04, 0.4, m.woodMid, 0, 0.08 + k * 0.48, 0, 0.005);
    const bookMats = [m.fabricRed, m.fabricGreen, m.fabricGrey, m.leather, m.woodPale];
    let seed = 7;
    for (let k = 0; k < 4; k++) {
      let x = -0.82;
      while (x < 0.8) {
        seed = (seed * 16807) % 2147483647;
        const w = 0.04 + (seed % 7) * 0.008;
        const h = 0.26 + (seed % 5) * 0.03;
        if (seed % 9 === 0) {
          x += w * 2;
          continue;
        }
        const bk = b.box(w, h, 0.28, bookMats[seed % 5], x + w / 2, 0.1 + k * 0.48 + h / 2, 0.02, 0.005);
        if (seed % 11 === 0) bk.rotation.z = 0.25;
        x += w + 0.004;
      }
    }
    return b.g;
  },
  sofa() {
    const m = propMaterials();
    const b = new B();
    b.box(1.85, 0.42, 0.8, m.fabricGreen, 0, 0.28, 0.02, 0.08);
    b.box(1.85, 0.6, 0.22, m.fabricGreen, 0, 0.62, -0.3, 0.1);
    for (const x of [-0.85, 0.85]) b.box(0.2, 0.55, 0.8, m.fabricGreen, x, 0.42, 0.02, 0.09);
    for (const x of [-0.45, 0.45]) b.box(0.82, 0.14, 0.62, m.fabricGreen, x, 0.52, 0.08, 0.06);
    b.legs(1.7, 0.7, 0.08, m.woodDark, 0.06, 0.025, true);
    return b.g;
  },
  armchair() {
    const m = propMaterials();
    const b = new B();
    b.box(0.78, 0.36, 0.72, m.fabricRed, 0, 0.3, 0.04, 0.08);
    b.box(0.78, 0.7, 0.18, m.fabricRed, 0, 0.66, -0.3, 0.08);
    for (const x of [-0.35, 0.35]) b.box(0.14, 0.45, 0.7, m.fabricRed, x, 0.42, 0.02, 0.07);
    b.legs(0.66, 0.62, 0.12, m.woodDark, 0.06, 0.025, true);
    return b.g;
  },
  fireplace() {
    const m = propMaterials();
    const b = new B();
    b.box(1.8, 1.15, 0.5, m.stone, 0, 0.575, -0.15, 0.03);
    b.box(2.0, 0.1, 0.6, m.woodDark, 0, 1.18, -0.12, 0.02);
    b.box(0.9, 0.7, 0.3, m.black, 0, 0.4, 0.0, 0.02);
    // köz
    for (let k = 0; k < 5; k++) b.box(0.16, 0.06, 0.06, m.fire, -0.3 + k * 0.15, 0.1, 0.02, 0.02, k * 0.6);
    b.box(0.5, 0.06, 0.06, m.woodDark, 0, 0.14, 0.05, 0.02, 0.3);
    return b.g;
  },
  dining_table() {
    const m = propMaterials();
    const b = new B();
    b.box(2.6, 0.07, 1.4, m.woodDark, 0, 0.76, 0, 0.02);
    b.box(2.4, 0.1, 1.2, m.woodMid, 0, 0.68, 0, 0.01);
    b.legs(2.4, 1.2, 0.68, m.woodDark, 0.08, 0.05, true);
    // sandalyeler
    for (const x of [-0.8, 0, 0.8])
      for (const sz of [-1, 1]) {
        const g = P.chair();
        g.position.set(x, 0, sz * 0.92);
        g.rotation.y = sz > 0 ? Math.PI : 0;
        b.g.add(g);
      }
    // şamdan
    b.lathe([[0, 0], [0.08, 0], [0.03, 0.05], [0.02, 0.25], [0.05, 0.3], [0, 0.32]], m.brass, 0, 0.8, 0, 10);
    return b.g;
  },
  chair() {
    const m = propMaterials();
    const b = new B();
    b.box(0.46, 0.05, 0.44, m.woodDark, 0, 0.46, 0, 0.01);
    b.legs(0.42, 0.4, 0.45, m.woodDark, 0.03, 0.018);
    for (const x of [-0.19, 0.19]) b.box(0.035, 0.55, 0.035, m.woodDark, x, 0.75, -0.2, 0.01);
    b.box(0.42, 0.12, 0.03, m.woodDark, 0, 0.94, -0.2, 0.01);
    b.box(0.42, 0.05, 0.03, m.woodDark, 0, 0.7, -0.2, 0.01);
    return b.g;
  },
  table() {
    const m = propMaterials();
    const b = new B();
    b.box(1.8, 0.06, 0.85, m.woodMid, 0, 0.75, 0, 0.02);
    b.box(1.65, 0.1, 0.72, m.woodDark, 0, 0.67, 0, 0.01);
    b.legs(1.66, 0.72, 0.68, m.woodDark, 0.06, 0.035, true);
    return b.g;
  },
  desk() {
    const m = propMaterials();
    const b = new B();
    b.box(1.7, 0.05, 0.75, m.woodDark, 0, 0.76, 0, 0.01);
    b.box(0.45, 0.72, 0.7, m.woodMid, -0.6, 0.37, 0, 0.02);
    for (let k = 0; k < 3; k++) b.box(0.4, 0.2, 0.02, m.woodDark, -0.6, 0.15 + k * 0.22, 0.36, 0.01);
    for (const z of [-0.3, 0.3]) b.box(0.05, 0.72, 0.05, m.woodDark, 0.78, 0.37, z, 0.01);
    // kâğıtlar ve lamba
    b.box(0.3, 0.01, 0.22, m.paper, 0.2, 0.79, 0.05, 0.002, 0.3);
    b.box(0.25, 0.01, 0.2, m.paper, 0.35, 0.795, -0.05, 0.002, -0.2);
    b.lathe([[0, 0], [0.07, 0], [0.015, 0.03], [0.012, 0.3], [0, 0.3]], m.brass, -0.5, 0.78, -0.2, 8);
    b.lathe([[0.01, 0.0], [0.11, -0.1], [0.1, -0.11], [0, 0.0]], m.metalPaint, -0.5, 1.12, -0.2, 12);
    return b.g;
  },
  computer_desk() {
    const m = propMaterials();
    const g = P.desk();
    const b = new B();
    b.g = g;
    b.box(0.5, 0.36, 0.38, m.metalWhite, 0.1, 0.98, -0.12, 0.03);
    b.box(0.42, 0.28, 0.01, m.ledGreen, 0.1, 0.99, 0.075, 0.005);
    b.box(0.45, 0.03, 0.16, m.metalWhite, 0.15, 0.79, 0.2, 0.01);
    return b.g;
  },
  counter() {
    const m = propMaterials();
    const b = new B();
    b.box(1.9, 0.86, 0.6, m.woodPale, 0, 0.43, 0, 0.02);
    b.box(1.96, 0.05, 0.66, m.stone, 0, 0.885, 0.02, 0.01);
    for (const x of [-0.48, 0.48]) {
      b.box(0.88, 0.7, 0.02, m.woodMid, x, 0.42, 0.31, 0.01);
      b.cyl(0.012, 0.012, 0.12, m.metal, x + 0.32, 0.65, 0.33, 6, 0, Math.PI / 2);
    }
    // şişe ve kavanozlar
    b.lathe([[0, 0], [0.04, 0], [0.045, 0.16], [0.015, 0.2], [0.015, 0.25], [0, 0.25]], m.glass, -0.6, 0.91, -0.1, 8);
    b.lathe([[0, 0], [0.05, 0], [0.05, 0.12], [0, 0.12]], m.porcelain, 0.5, 0.91, -0.12, 10);
    return b.g;
  },
  stove() {
    const m = propMaterials();
    const b = new B();
    b.box(0.9, 0.86, 0.62, m.metalWhite, 0, 0.43, 0, 0.03);
    b.box(0.92, 0.04, 0.64, m.black, 0, 0.88, 0, 0.01);
    for (const [x, z] of [[-0.22, -0.15], [0.22, -0.15], [-0.22, 0.15], [0.22, 0.15]]) b.cyl(0.09, 0.09, 0.02, m.metal, x, 0.91, z, 12);
    b.box(0.7, 0.4, 0.02, m.black, 0, 0.42, 0.31, 0.01);
    b.lathe([[0, 0], [0.12, 0], [0.13, 0.15], [0.11, 0.16], [0, 0.16]], m.rust, 0.22, 0.92, -0.15, 12);
    return b.g;
  },
  fridge() {
    const m = propMaterials();
    const b = new B();
    b.box(0.72, 1.8, 0.66, m.metalWhite, 0, 0.9, 0, 0.08);
    b.box(0.7, 0.012, 0.02, m.black, 0, 1.25, 0.335, 0.002);
    b.cyl(0.015, 0.015, 0.4, m.metal, 0.28, 1.5, 0.35, 6);
    b.cyl(0.015, 0.015, 0.5, m.metal, 0.28, 0.8, 0.35, 6);
    return b.g;
  },
  bathtub() {
    const m = propMaterials();
    const b = new B();
    const pts = [[0, 0.02], [0.38, 0.02], [0.42, 0.1], [0.44, 0.55], [0.47, 0.58], [0.44, 0.6], [0.4, 0.56], [0.38, 0.12], [0, 0.12]];
    const tub = b.lathe(pts, m.porcelain, 0, 0.08, 0, 24);
    tub.scale.set(2.0, 1, 0.92);
    for (const [x, z] of [[-0.75, -0.3], [0.75, -0.3], [-0.75, 0.3], [0.75, 0.3]]) b.lathe([[0, 0], [0.05, 0.0], [0.035, 0.1], [0, 0.12]], m.brass, x, 0, z, 6);
    b.box(1.5, 0.02, 0.6, m.liquid, 0, 0.35, 0, 0.01).material = new THREE.MeshStandardMaterial({ color: 0x1a120a, roughness: 0.05, transparent: true, opacity: 0.8 });
    return b.g;
  },
  toilet() {
    const m = propMaterials();
    const b = new B();
    b.lathe([[0, 0], [0.13, 0], [0.12, 0.25], [0.2, 0.38], [0.21, 0.42], [0, 0.42]], m.porcelain, 0, 0, 0.05, 16).scale.set(1, 1, 1.25);
    b.box(0.42, 0.4, 0.18, m.porcelain, 0, 0.62, -0.26, 0.04);
    b.box(0.38, 0.03, 0.42, m.woodPale, 0, 0.44, 0.06, 0.02);
    return b.g;
  },
  sink() {
    const m = propMaterials();
    const b = new B();
    b.lathe([[0, 0], [0.07, 0], [0.05, 0.55], [0.08, 0.7], [0, 0.7]], m.porcelain, 0, 0, 0, 12);
    b.box(0.55, 0.14, 0.42, m.porcelain, 0, 0.78, 0.0, 0.05);
    b.cyl(0.015, 0.015, 0.16, m.metal, 0, 0.9, -0.14, 6);
    b.box(0.5, 0.7, 0.02, m.glass, 0, 1.4, -0.22, 0.01);
    return b.g;
  },
  piano() {
    const m = propMaterials();
    const b = new B();
    b.box(1.6, 1.25, 0.55, m.black, 0, 0.75, -0.05, 0.03);
    b.box(1.5, 0.05, 0.25, m.porcelain, 0, 0.74, 0.3, 0.005);
    for (let k = 0; k < 20; k++) b.box(0.025, 0.02, 0.14, m.black, -0.7 + k * 0.074, 0.77, 0.26, 0.002);
    b.legs(1.5, 0.4, 0.12, m.black, 0.05, 0.03, true);
    b.box(1.2, 0.4, 0.04, m.woodDark, 0, 1.0, 0.24, 0.01).rotation.x = -0.3;
    return b.g;
  },
  crate() {
    const m = propMaterials();
    const b = new B();
    b.box(0.8, 0.78, 0.8, m.woodPale, 0, 0.39, 0, 0.015);
    for (const y of [0.06, 0.72]) for (const z of [-0.41, 0.41]) b.box(0.82, 0.08, 0.03, m.woodMid, 0, y, z, 0.01);
    for (const y of [0.06, 0.72]) for (const x of [-0.41, 0.41]) b.box(0.03, 0.08, 0.82, m.woodMid, x, y, 0, 0.01);
    return b.g;
  },
  crate_stack() {
    const g = new THREE.Group();
    const a = P.crate();
    const c = P.crate();
    c.position.set(0.04, 0.78, -0.02);
    c.rotation.y = 0.2;
    c.scale.setScalar(0.9);
    const d = P.crate();
    d.position.set(-0.05, 1.5, 0.02);
    d.rotation.y = -0.15;
    d.scale.setScalar(0.75);
    g.add(a, c, d);
    return g;
  },
  barrel() {
    const m = propMaterials();
    const b = new B();
    b.lathe([[0, 0], [0.26, 0], [0.31, 0.2], [0.33, 0.45], [0.31, 0.7], [0.26, 0.9], [0, 0.9]], m.woodMid, 0, 0, 0, 16);
    for (const y of [0.12, 0.45, 0.78]) b.cyl(0.33 - Math.abs(0.45 - y) * 0.15, 0.33 - Math.abs(0.45 - y) * 0.15, 0.04, m.rust, 0, y, 0, 16);
    return b.g;
  },
  shelf_rack() {
    const m = propMaterials();
    const b = new B();
    for (const x of [-1.38, 1.38]) for (const z of [-0.28, 0.28]) b.box(0.05, 2.2, 0.05, m.metalPaint, x, 1.1, z, 0.005);
    for (let k = 0; k < 4; k++) b.box(2.8, 0.03, 0.62, m.metal, 0, 0.12 + k * 0.62, 0, 0.005);
    // kutular
    let s = 3;
    for (let k = 0; k < 4; k++)
      for (let j = 0; j < 4; j++) {
        s = (s * 48271) % 2147483647;
        if (s % 3 === 0) continue;
        const w = 0.3 + (s % 4) * 0.06;
        const h = 0.22 + (s % 3) * 0.08;
        b.box(w, h, 0.4, s % 2 ? m.woodPale : m.fabricGrey, -1.0 + j * 0.65, 0.14 + k * 0.62 + h / 2, 0, 0.01);
      }
    return b.g;
  },
  med_cabinet() {
    const m = propMaterials();
    const b = new B();
    b.box(0.9, 1.9, 0.45, m.metalWhite, 0, 0.95, 0, 0.02);
    b.box(0.82, 1.1, 0.02, m.glass, 0, 1.3, 0.23, 0.01);
    for (let k = 0; k < 3; k++) b.box(0.8, 0.02, 0.38, m.metalWhite, 0, 0.9 + k * 0.35, 0, 0.005);
    for (let k = 0; k < 9; k++) b.lathe([[0, 0], [0.03, 0], [0.03, 0.1], [0.012, 0.12], [0, 0.13]], k % 2 ? m.porcelain : m.glass, -0.3 + (k % 5) * 0.15, 0.92 + Math.floor(k / 5) * 0.35, 0, 8);
    b.box(0.82, 0.6, 0.02, m.metalWhite, 0, 0.35, 0.23, 0.01);
    b.box(0.8, 0.02, 0.01, m.ledRed, 0, 1.85, 0.235, 0.002);
    return b.g;
  },
  gurney() {
    const m = propMaterials();
    const b = new B();
    b.box(0.7, 0.05, 1.9, m.metalWhite, 0, 0.8, 0, 0.01);
    b.box(0.66, 0.06, 1.84, m.fabricWhite, 0, 0.85, 0, 0.03);
    for (const [x, z] of [[-0.3, -0.85], [0.3, -0.85], [-0.3, 0.85], [0.3, 0.85]]) {
      b.cyl(0.02, 0.02, 0.75, m.metal, x, 0.42, z, 6);
      b.cyl(0.05, 0.05, 0.03, m.tire, x, 0.05, z, 10, 0, Math.PI / 2);
    }
    // örtülü bir şekil
    const sh = b.box(0.5, 0.25, 1.5, m.sheet, 0, 1.0, 0, 0.12);
    sh.scale.set(1, 1, 1);
    b.box(0.25, 0.22, 0.26, m.sheet, 0, 1.0, -0.82, 0.1);
    return b.g;
  },
  wheelchair() {
    const m = propMaterials();
    const b = new B();
    for (const x of [-0.3, 0.3]) {
      const w = b.mesh(new THREE.TorusGeometry(0.3, 0.02, 6, 20), m.metal, x, 0.32, 0);
      w.rotation.y = Math.PI / 2;
      b.cyl(0.04, 0.04, 0.02, m.tire, x * 0.8, 0.06, 0.35, 8, 0, Math.PI / 2);
    }
    b.box(0.5, 0.05, 0.45, m.leather, 0, 0.5, 0, 0.01);
    b.box(0.5, 0.45, 0.04, m.leather, 0, 0.75, -0.22, 0.01).rotation.x = -0.15;
    for (const x of [-0.25, 0.25]) b.cyl(0.012, 0.012, 0.9, m.metal, x, 0.6, -0.24, 6);
    return b.g;
  },
  lab_table() {
    const m = propMaterials();
    const b = new B();
    b.box(1.85, 0.05, 0.9, m.black, 0, 0.9, 0, 0.01);
    b.box(1.8, 0.8, 0.8, m.metalWhite, 0, 0.45, 0, 0.02);
    for (let k = 0; k < 4; k++) b.box(0.4, 0.6, 0.02, m.metalWhite, -0.65 + k * 0.43, 0.45, 0.41, 0.01);
    // cam eşyalar
    b.lathe([[0, 0], [0.08, 0], [0.08, 0.02], [0.02, 0.12], [0.02, 0.22], [0, 0.22]], m.glass, -0.5, 0.93, 0.1, 10);
    b.lathe([[0, 0], [0.04, 0], [0.04, 0.18], [0, 0.18]], m.liquid, 0.3, 0.93, -0.1, 8);
    b.cyl(0.03, 0.03, 0.22, m.glass, 0.45, 1.03, 0.1, 8);
    b.box(0.35, 0.04, 0.25, m.paper, 0.0, 0.93, 0.15, 0.002);
    return b.g;
  },
  tank() {
    const m = propMaterials();
    const b = new B();
    b.cyl(0.42, 0.42, 0.18, m.metal, 0, 0.09, 0, 20);
    b.cyl(0.42, 0.42, 0.14, m.metal, 0, 2.15, 0, 20);
    b.cyl(0.38, 0.38, 1.9, m.liquid, 0, 1.13, 0, 20);
    b.cyl(0.4, 0.4, 1.92, m.glass, 0, 1.13, 0, 20);
    // içinde belirsiz bir şekil
    b.lathe([[0, 0], [0.12, 0.1], [0.16, 0.5], [0.1, 0.85], [0.14, 1.05], [0.09, 1.25], [0, 1.3]], m.black, 0, 0.35, 0, 10).material = new THREE.MeshStandardMaterial({ color: 0x14100c, roughness: 0.4, transparent: true, opacity: 0.75 });
    for (let k = 0; k < 4; k++) b.cyl(0.02, 0.02, 0.5, m.rust, 0.3 * Math.cos(k * 1.57), 2.4, 0.3 * Math.sin(k * 1.57), 6);
    return b.g;
  },
  server_rack() {
    const m = propMaterials();
    const b = new B();
    b.box(0.7, 2.05, 0.8, m.black, 0, 1.025, 0, 0.02);
    for (let k = 0; k < 10; k++) {
      b.box(0.62, 0.15, 0.02, m.metal, 0, 0.25 + k * 0.18, 0.41, 0.005);
      b.box(0.03, 0.02, 0.01, k % 3 ? m.ledGreen : m.ledRed, 0.25, 0.25 + k * 0.18, 0.425, 0.002);
    }
    return b.g;
  },
  morgue_drawers() {
    const m = propMaterials();
    const b = new B();
    b.box(1.9, 1.95, 0.9, m.metal, 0, 0.975, -0.05, 0.02);
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) {
        b.box(0.56, 0.56, 0.02, m.metalWhite, -0.62 + c * 0.62, 0.36 + r * 0.62, 0.41, 0.01);
        b.box(0.2, 0.03, 0.03, m.metal, -0.62 + c * 0.62, 0.5 + r * 0.62, 0.43, 0.01);
        b.box(0.12, 0.06, 0.005, m.paper, -0.62 + c * 0.62, 0.2 + r * 0.62, 0.42, 0.001);
      }
    return b.g;
  },
  boiler() {
    const m = propMaterials();
    const b = new B();
    const t = b.cyl(0.5, 0.5, 1.6, m.rust, 0, 1.0, -0.05, 18, 0, Math.PI / 2);
    t.scale.set(1, 1, 1);
    b.box(1.8, 0.2, 0.8, m.concrete, 0, 0.1, -0.05, 0.02);
    for (const x of [-0.6, 0.6]) b.cyl(0.08, 0.08, 1.3, m.metal, x, 1.9, -0.25, 8);
    b.cyl(0.12, 0.12, 0.05, m.brass, 0, 1.0, 0.48, 16, Math.PI / 2);
    b.box(0.3, 0.3, 0.02, m.fire, 0.45, 0.6, 0.48, 0.01).material = new THREE.MeshStandardMaterial({ color: 0x200500, emissive: 0xff3a00, emissiveIntensity: 1.2 });
    return b.g;
  },
  altar() {
    const m = propMaterials();
    const b = new B();
    b.box(1.8, 0.95, 0.7, m.stone, 0, 0.475, 0, 0.04);
    b.box(1.9, 0.08, 0.8, m.stone, 0, 0.99, 0, 0.02);
    b.box(1.6, 0.02, 0.5, m.fabricRed, 0, 1.04, 0, 0.005);
    for (let k = 0; k < 5; k++) {
      const x = -0.7 + k * 0.35;
      const h = 0.12 + (k % 3) * 0.06;
      b.cyl(0.025, 0.03, h, m.wax, x, 1.04 + h / 2, -0.15 + (k % 2) * 0.2, 8);
      const f = b.mesh(new THREE.SphereGeometry(0.014, 6, 6), m.fire, x, 1.04 + h + 0.02, -0.15 + (k % 2) * 0.2);
      f.scale.y = 2;
    }
    b.mesh(new THREE.TorusGeometry(0.12, 0.012, 6, 24), m.brass, 0, 1.06, 0.1).rotation.x = Math.PI / 2;
    return b.g;
  },
  coffin() {
    const m = propMaterials();
    const b = new B();
    const s = new THREE.Shape();
    s.moveTo(-0.22, -1.0);
    s.lineTo(0.22, -1.0);
    s.lineTo(0.34, 0.45);
    s.lineTo(0.26, 1.0);
    s.lineTo(-0.26, 1.0);
    s.lineTo(-0.34, 0.45);
    s.lineTo(-0.22, -1.0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.55, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
    geo.rotateX(-Math.PI / 2);
    b.mesh(geo, m.woodDark, 0, 0.06, 0);
    const lid = b.box(0.5, 0.05, 1.8, m.woodMid, 0.08, 0.66, 0.05, 0.02);
    lid.rotation.y = 0.12;
    b.box(0.06, 0.02, 0.4, m.brass, 0.08, 0.7, 0.05, 0.005);
    b.box(0.3, 0.02, 0.06, m.brass, 0.08, 0.7, 0.15, 0.005);
    return b.g;
  },
  wine_rack() {
    const m = propMaterials();
    const b = new B();
    b.box(1.8, 2.0, 0.5, m.woodDark, 0, 1.0, -0.05, 0.01);
    for (let r = 0; r < 6; r++)
      for (let c = 0; c < 8; c++) {
        if ((r * 8 + c) % 5 === 2) continue;
        const bt = b.cyl(0.035, 0.035, 0.32, m.glass, -0.75 + c * 0.215, 0.2 + r * 0.32, 0.12, 8, Math.PI / 2);
        bt.material = new THREE.MeshStandardMaterial({ color: 0x17200e, roughness: 0.2, metalness: 0.1 });
      }
    return b.g;
  },
  grave() {
    const m = propMaterials();
    const b = new B();
    const s = new THREE.Shape();
    s.moveTo(-0.3, 0);
    s.lineTo(0.3, 0);
    s.lineTo(0.3, 0.7);
    s.absarc(0, 0.7, 0.3, 0, Math.PI, false);
    s.lineTo(-0.3, 0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 });
    const g = b.mesh(geo, m.stone, 0, 0, -0.2);
    g.rotation.z = 0.06;
    g.rotation.x = -0.05;
    b.box(0.7, 0.08, 1.1, m.stone, 0, 0.04, 0.25, 0.02);
    return b.g;
  },
  shrine() {
    const m = propMaterials();
    const b = new B();
    b.box(1.6, 0.9, 0.8, m.stone, 0, 0.45, 0, 0.06);
    b.box(1.8, 0.1, 1.0, m.stone, 0, 0.95, 0, 0.03);
    // yükselen taş levha
    const s = new THREE.Shape();
    s.moveTo(-0.45, 0);
    s.lineTo(0.45, 0);
    s.lineTo(0.35, 1.6);
    s.lineTo(0, 1.9);
    s.lineTo(-0.35, 1.6);
    s.lineTo(-0.45, 0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
    b.mesh(geo, m.stone, 0, 1.0, -0.4);
    b.mesh(new THREE.TorusGeometry(0.14, 0.03, 8, 24), m.black, 0, 2.0, -0.17);
    for (let k = 0; k < 6; k++) {
      b.cyl(0.03, 0.035, 0.1 + (k % 3) * 0.05, m.wax, -0.6 + k * 0.24, 1.05 + (k % 3) * 0.025, 0.25, 8);
    }
    return b.g;
  },
  car() {
    const m = propMaterials();
    const b = new B();
    b.box(1.75, 0.6, 3.9, m.carPaint, 0, 0.62, 0, 0.12);
    b.box(1.55, 0.55, 1.9, m.carPaint, 0, 1.18, -0.2, 0.15);
    b.box(1.5, 0.45, 0.04, m.glass, 0, 1.2, 0.76, 0.02).rotation.x = -0.45;
    b.box(1.5, 0.42, 0.04, m.glass, 0, 1.2, -1.15, 0.02).rotation.x = 0.4;
    for (const x of [-0.78, 0.78]) b.box(0.04, 0.4, 1.6, m.glass, x, 1.2, -0.2, 0.02);
    for (const [x, z] of [[-0.82, 1.2], [0.82, 1.2], [-0.82, -1.25], [0.82, -1.25]]) b.cyl(0.34, 0.34, 0.24, m.tire, x, 0.34, z, 16, 0, Math.PI / 2);
    for (const x of [-0.55, 0.55]) b.box(0.3, 0.15, 0.05, new THREE.MeshStandardMaterial({ color: 0x302010, emissive: 0x403010, emissiveIntensity: 0.5 }), x, 0.7, 1.96, 0.03);
    // açık kapı
    const door = b.box(0.05, 0.55, 1.0, m.carPaint, 1.2, 0.8, 0.3, 0.02);
    door.rotation.y = -0.7;
    return b.g;
  },
  corner_drape() {
    const m = propMaterials();
    const b = new B();
    // köşedeki eski bir çerçeveye asılmış çarşaf
    b.cyl(0.015, 0.015, 2.0, m.woodDark, 0.45, 1.0, 0.45, 6);
    const geo = new THREE.PlaneGeometry(1.0, 1.9, 10, 16);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      pos.setZ(i, Math.sin(x * 9) * 0.04 + Math.sin(y * 3 + x * 2) * 0.03 + (y < -0.6 ? (-0.6 - y) * 0.15 : 0));
    }
    geo.computeVertexNormals();
    const c1 = b.mesh(geo, m.sheet, 0, 1.0, 0.45);
    c1.rotation.y = 0;
    const c2 = b.mesh(geo, m.sheet, 0.45, 1.0, 0);
    c2.rotation.y = Math.PI / 2;
    c2.scale.x = 0.9;
    return b.g;
  },
};

export function buildProp(type) {
  const fn = P[type];
  if (!fn) return null;
  const g = fn();
  g.updateMatrixWorld(true);
  return g;
}

export const PROP_BUILDERS = P;
