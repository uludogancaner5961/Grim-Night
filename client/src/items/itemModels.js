// 38 eşyanın 3D modelleri (torna profilleri, ekstrüzyonlar ve çok parçalı yapılar).
// Aynı modeller dünyada, birinci şahıs elde ve envanter ikonlarında kullanılır.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ITEMS } from '@grim/shared';

const rb = (w, h, d, r = 0.005) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2));
const V = (a, b) => new THREE.Vector2(a, b);

let MAT = null;
function mats() {
  if (MAT) return MAT;
  const s = (color, rough = 0.6, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
  MAT = {
    black: s(0x151515, 0.5),
    rubber: s(0x1d1d1d, 0.85),
    alu: s(0x9aa0a6, 0.35, 0.85),
    steel: s(0x7c8288, 0.4, 0.9),
    brass: s(0xb08a40, 0.35, 0.9),
    gold: s(0xd2a640, 0.3, 1),
    silver: s(0xc8ccd0, 0.25, 1),
    iron: s(0x3a3a3c, 0.6, 0.8),
    rust: s(0x6e4130, 0.9, 0.3),
    red: s(0xa8231f, 0.55),
    redPlastic: s(0xb3261e, 0.4),
    yellow: s(0xd8b02a, 0.5),
    green: s(0x2a7a3a, 0.5),
    blue: s(0x2a5aa8, 0.45),
    white: s(0xe8e4d8, 0.6),
    porcelain: s(0xeeeadc, 0.3),
    paper: s(0xd9cfb4, 0.95, 0, { side: THREE.DoubleSide }),
    oldPaper: s(0xbfa978, 0.95, 0, { side: THREE.DoubleSide }),
    leather: s(0x4a2a1a, 0.6),
    cloth: s(0xc9c0aa, 0.95),
    rope: s(0x9c8a64, 0.95),
    wood: s(0x6b4a30, 0.7),
    woodDark: s(0x3a2418, 0.7),
    stone: s(0x4c4a50, 0.9),
    wax: s(0xeae0c6, 0.55, 0, { emissive: 0x201400, emissiveIntensity: 0.2 }),
    glass: s(0xbfe0ff, 0.1, 0, { transparent: true, opacity: 0.45 }),
    lens: s(0xfff4d0, 0.05, 0, { emissive: 0xfff0c0, emissiveIntensity: 0.25 }),
    glow: s(0x2a8040, 0.3, 0, { emissive: 0x40ff70, emissiveIntensity: 1.2, transparent: true, opacity: 0.9 }),
    purple: s(0x4a2a7a, 0.5, 0, { emissive: 0x2a1050, emissiveIntensity: 0.5 }),
    pink: s(0xd87aa0, 0.5),
    cardBlue: s(0x2f6fb0, 0.35),
    cardRed: s(0xa02828, 0.35),
    fuse: s(0xe8e0c8, 0.35),
    hair: s(0x2a2018, 0.9),
    led: s(0x200000, 0.3, 0, { emissive: 0xff2020, emissiveIntensity: 1.5 }),
  };
  return MAT;
}

function grp() {
  const g = new THREE.Group();
  g.add2 = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  return g;
}

function lathe(pts, seg = 16) {
  return new THREE.LatheGeometry(pts.map(([a, b]) => V(a, b)), seg);
}

function keyShape(bowR, len) {
  const s = new THREE.Shape();
  s.absarc(0, 0, bowR, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, bowR * 0.45, 0, Math.PI * 2, true);
  s.holes.push(hole);
  return s;
}

function key(bowMat, shaftMat, bowR = 0.018, len = 0.08, teeth = 3) {
  const m = mats();
  const g = grp();
  const bow = new THREE.ExtrudeGeometry(keyShape(bowR, len), { depth: 0.004, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 1, curveSegments: 16 });
  g.add2(bow, bowMat, 0, 0, -0.002);
  g.add2(new THREE.CylinderGeometry(0.0035, 0.0035, len, 8), shaftMat, bowR + len / 2, 0, 0, 0, 0, Math.PI / 2);
  for (let k = 0; k < teeth; k++) g.add2(rb(0.006, 0.012 + (k % 2) * 0.005, 0.003), shaftMat, bowR + len * 0.7 + k * 0.009, -0.008, 0);
  void m;
  return g;
}

const BUILD = {
  energy_drink() {
    // 330 ml teneke kutu: ince gövde, boyun daralması, açma halkası; mavi-gümüş renk
    const m = mats();
    const g = grp();
    const can = g.add2(lathe([[0, 0], [0.024, 0], [0.0265, 0.006], [0.0265, 0.098], [0.022, 0.112], [0.021, 0.114], [0, 0.114]], 22), m.canBlue || (m.canBlue = new THREE.MeshStandardMaterial({ color: 0x1f5fae, roughness: 0.3, metalness: 0.75 })));
    void can;
    g.add2(new THREE.CylinderGeometry(0.0268, 0.0268, 0.018, 22), m.silver, 0, 0.055, 0);
    g.add2(new THREE.CylinderGeometry(0.019, 0.019, 0.002, 18), m.alu, 0, 0.115, 0);
    g.add2(rb(0.012, 0.0015, 0.018, 0.0006), m.alu, 0.004, 0.1165, 0);
    return g;
  },
  lockpick() {
    // deri rulo kılıf + gerdirme anahtarı + iki kanca
    const m = mats();
    const g = grp();
    g.add2(rb(0.085, 0.008, 0.06, 0.003), m.leather, 0, 0.004, 0);
    g.add2(rb(0.08, 0.002, 0.004), m.steel, 0.004, 0.0095, -0.014);
    g.add2(rb(0.004, 0.002, 0.014), m.steel, 0.046, 0.0095, -0.009);
    for (const [z, len] of [[0.004, 0.09], [0.016, 0.085]]) {
      g.add2(new THREE.CylinderGeometry(0.0011, 0.0011, len, 6), m.silver, 0.006, 0.0105, z, 0, 0, Math.PI / 2);
      g.add2(rb(0.022, 0.004, 0.006, 0.0015), m.black, -0.036, 0.0105, z);
    }
    return g;
  },
  map_piece() {
    // yırtık, yanık kenarlı harita parçası (düzensiz kontur)
    const m = mats();
    const g = grp();
    const sh = new THREE.Shape();
    const pts = [[-0.07, -0.05], [-0.02, -0.058], [0.03, -0.045], [0.072, -0.052], [0.065, 0.0], [0.074, 0.048], [0.01, 0.056], [-0.04, 0.047], [-0.075, 0.052], [-0.066, 0.0]];
    sh.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts.slice(1)) sh.lineTo(x, y);
    const geo = new THREE.ShapeGeometry(sh, 2);
    const mat = m.mapPaper || (m.mapPaper = new THREE.MeshStandardMaterial({ color: 0xc8b07c, roughness: 0.95, side: THREE.DoubleSide }));
    g.add2(geo, mat, 0, 0.003, 0, -Math.PI / 2);
    // çizilmiş yollar ve bina karelerinin izleri
    const ink = m.ink || (m.ink = new THREE.MeshBasicMaterial({ color: 0x4a3218 }));
    g.add2(new THREE.PlaneGeometry(0.11, 0.003), ink, 0, 0.0035, 0.01, -Math.PI / 2, 0, 0.3);
    g.add2(new THREE.PlaneGeometry(0.003, 0.07), ink, -0.02, 0.0035, 0, -Math.PI / 2);
    g.add2(new THREE.PlaneGeometry(0.02, 0.016), ink, 0.03, 0.0035, -0.02, -Math.PI / 2);
    g.add2(new THREE.PlaneGeometry(0.014, 0.014), ink, -0.045, 0.0035, 0.025, -Math.PI / 2);
    return g;
  },
  photo() {
    // beyaz çerçeveli eski fotoğraf; koyu, sepya bir manzara
    const m = mats();
    const g = grp();
    g.add2(rb(0.09, 0.0015, 0.108, 0.0008), m.white, 0, 0.001, 0);
    const pic = m.sepia || (m.sepia = new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: 0.4 }));
    g.add2(new THREE.PlaneGeometry(0.076, 0.076), pic, 0, 0.0019, -0.008, -Math.PI / 2);
    // fotoğraftaki ev silueti
    const sil = m.silhouette || (m.silhouette = new THREE.MeshBasicMaterial({ color: 0x1a120a }));
    g.add2(new THREE.PlaneGeometry(0.03, 0.02), sil, 0.008, 0.002, -0.004, -Math.PI / 2);
    g.add2(new THREE.CircleGeometry(0.014, 3), sil, 0.008, 0.002, -0.019, -Math.PI / 2, 0, Math.PI / 2);
    return g;
  },
  cable() {
    // kalın turuncu kablo makarası, bakır uçlar
    const m = mats();
    const g = grp();
    const orange = m.cableOrange || (m.cableOrange = new THREE.MeshStandardMaterial({ color: 0xc8571f, roughness: 0.55 }));
    for (let k = 0; k < 5; k++) g.add2(new THREE.TorusGeometry(0.085 - k * 0.004, 0.0075, 8, 28), orange, 0, 0.008 + k * 0.012, 0, Math.PI / 2, 0, k * 0.4);
    const copper = m.copper || (m.copper = new THREE.MeshStandardMaterial({ color: 0xb8733a, roughness: 0.3, metalness: 0.9 }));
    g.add2(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 8), copper, 0.1, 0.012, 0.02, 0, 0, Math.PI / 2);
    g.add2(rb(0.022, 0.014, 0.014, 0.003), m.black, 0.08, 0.012, 0.02);
    return g;
  },
  fuel_can() {
    // 10 litrelik kırmızı metal bidon (jerrycan): gövde, X baskısı, tutamak, ağız
    const m = mats();
    const g = grp();
    const red = m.canRed || (m.canRed = new THREE.MeshStandardMaterial({ color: 0x8e1d15, roughness: 0.55, metalness: 0.45 }));
    g.add2(rb(0.17, 0.3, 0.1, 0.012), red, 0, 0.15, 0);
    g.add2(rb(0.12, 0.012, 0.104, 0.004), red, 0, 0.1, 0, 0, 0, 0.62);
    g.add2(rb(0.12, 0.012, 0.104, 0.004), red, 0, 0.1, 0, 0, 0, -0.62);
    for (const x of [-0.045, 0, 0.045]) g.add2(rb(0.018, 0.05, 0.03, 0.004), red, x, 0.325, 0);
    g.add2(rb(0.12, 0.016, 0.03, 0.006), red, 0, 0.35, 0);
    g.add2(new THREE.CylinderGeometry(0.016, 0.018, 0.04, 12), m.iron, 0.06, 0.32, 0, 0, 0, -0.5);
    g.add2(rb(0.17, 0.3, 0.1, 0.012), m.rust, 0, 0.15, 0.0005).scale.set(0.98, 0.25, 1.01);
    return g;
  },
  valve_handle() {
    // dökme demir el çarkı: dış halka, dört kol, göbek
    const m = mats();
    const g = grp();
    const cast = m.castIron || (m.castIron = new THREE.MeshStandardMaterial({ color: 0x3d4448, roughness: 0.7, metalness: 0.7 }));
    g.add2(new THREE.TorusGeometry(0.075, 0.009, 8, 28), cast, 0, 0.01, 0, Math.PI / 2);
    for (let k = 0; k < 4; k++) g.add2(rb(0.15, 0.01, 0.012, 0.003), cast, 0, 0.01, 0, 0, (k * Math.PI) / 4, 0);
    g.add2(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 12), cast, 0, 0.015, 0);
    g.add2(new THREE.CylinderGeometry(0.007, 0.007, 0.032, 6), m.steel, 0, 0.016, 0);
    g.add2(new THREE.TorusGeometry(0.075, 0.0095, 6, 28, 1.1), m.rust, 0, 0.0105, 0, Math.PI / 2);
    return g;
  },
  flashlight() {
    const m = mats();
    const g = grp();
    const body = g.add2(lathe([[0, 0], [0.016, 0], [0.017, 0.005], [0.017, 0.12], [0.02, 0.13], [0.027, 0.16], [0.028, 0.185], [0.024, 0.19], [0, 0.19]], 18), m.alu);
    body.rotation.x = Math.PI / 2;
    g.add2(new THREE.CylinderGeometry(0.0235, 0.0235, 0.003, 18), m.lens, 0, 0, 0.191, Math.PI / 2);
    for (let k = 0; k < 6; k++) g.add2(new THREE.TorusGeometry(0.0172, 0.0012, 4, 16), m.rubber, 0, 0, 0.03 + k * 0.012);
    g.add2(rb(0.008, 0.006, 0.018), m.rubber, 0, 0.017, 0.1);
    g.add2(new THREE.TorusGeometry(0.006, 0.0015, 4, 10), m.steel, 0, 0, -0.004);
    return g;
  },
  battery() {
    const m = mats();
    const g = grp();
    g.add2(new THREE.CylinderGeometry(0.0085, 0.0085, 0.05, 14), m.black, 0, 0.025, 0);
    g.add2(new THREE.CylinderGeometry(0.0086, 0.0086, 0.018, 14), m.yellow, 0, 0.04, 0);
    g.add2(new THREE.CylinderGeometry(0.003, 0.003, 0.003, 8), m.steel, 0, 0.0515, 0);
    g.scale.setScalar(1.6);
    return g;
  },
  medkit() {
    const m = mats();
    const g = grp();
    g.add2(rb(0.26, 0.09, 0.18, 0.015), m.red, 0, 0.045, 0);
    g.add2(rb(0.04, 0.012, 0.12, 0.002), m.white, 0, 0.092, 0);
    g.add2(rb(0.12, 0.012, 0.04, 0.002), m.white, 0, 0.092, 0);
    g.add2(rb(0.1, 0.015, 0.02, 0.005), m.black, 0, 0.1, -0.06);
    for (const x of [-0.11, 0.11]) g.add2(rb(0.012, 0.03, 0.03, 0.003), m.steel, x, 0.09, 0.08);
    return g;
  },
  bandage() {
    const m = mats();
    const g = grp();
    g.add2(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 18), m.cloth, 0, 0.025, 0);
    g.add2(new THREE.CylinderGeometry(0.008, 0.008, 0.051, 10), m.white, 0, 0.025, 0);
    g.add2(rb(0.05, 0.001, 0.05), m.cloth, 0.04, 0.001, 0.01, 0, 0.4, 0);
    return g;
  },
  glowstick() {
    const m = mats();
    const g = grp();
    g.add2(new THREE.CylinderGeometry(0.007, 0.007, 0.15, 10), m.glow, 0, 0.0075, 0, 0, 0, Math.PI / 2);
    g.add2(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10), m.black, 0.078, 0.0075, 0, 0, 0, Math.PI / 2);
    g.add2(new THREE.TorusGeometry(0.006, 0.0015, 4, 10), m.black, 0.088, 0.0075, 0);
    return g;
  },
  lighter() {
    const m = mats();
    const g = grp();
    g.add2(rb(0.038, 0.055, 0.013, 0.004), m.silver, 0, 0.0275, 0);
    g.add2(rb(0.038, 0.02, 0.013, 0.004), m.silver, 0, 0.065, 0);
    g.add2(new THREE.CylinderGeometry(0.004, 0.004, 0.012, 8), m.steel, 0.008, 0.07, 0, 0, 0, Math.PI / 2);
    return g;
  },
  candle() {
    const m = mats();
    const g = grp();
    g.add2(lathe([[0, 0], [0.018, 0], [0.018, 0.1], [0.014, 0.106], [0.009, 0.103], [0, 0.103]], 14), m.wax);
    g.add2(new THREE.CylinderGeometry(0.0012, 0.0012, 0.012, 4), m.black, 0, 0.11, 0);
    for (let k = 0; k < 3; k++) g.add2(new THREE.SphereGeometry(0.004, 6, 6), m.wax, Math.cos(k * 2) * 0.018, 0.09 - k * 0.02, Math.sin(k * 2) * 0.018).scale.y = 2.2;
    return g;
  },
  radio() {
    const m = mats();
    const g = grp();
    g.add2(rb(0.06, 0.12, 0.035, 0.008), m.black, 0, 0.06, 0);
    g.add2(new THREE.CylinderGeometry(0.004, 0.006, 0.1, 8), m.rubber, -0.018, 0.17, 0);
    g.add2(rb(0.045, 0.03, 0.002), new THREE.MeshStandardMaterial({ color: 0x0a1a10, emissive: 0x30a060, emissiveIntensity: 0.6 }), 0, 0.09, 0.0185);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) g.add2(new THREE.CylinderGeometry(0.002, 0.002, 0.002, 6), m.steel, -0.015 + c * 0.01, 0.045 - r * 0.009, 0.0185, Math.PI / 2);
    g.add2(new THREE.CylinderGeometry(0.006, 0.006, 0.01, 10), m.redPlastic, 0.018, 0.125, 0);
    return g;
  },
  mansion_key() {
    const m = mats();
    const g = key(m.gold, m.brass, 0.022, 0.09, 3);
    g.scale.setScalar(1.3);
    return g;
  },
  basement_key() {
    const m = mats();
    const g = key(m.rust, m.iron, 0.018, 0.08, 2);
    g.scale.setScalar(1.3);
    return g;
  },
  storage_key() {
    const m = mats();
    const g = key(m.steel, m.steel, 0.012, 0.05, 4);
    g.add2(rb(0.035, 0.022, 0.002, 0.003), m.yellow, -0.03, 0, 0);
    g.scale.setScalar(1.4);
    return g;
  },
  secret_key() {
    const m = mats();
    const g = key(m.black, m.iron, 0.02, 0.09, 3);
    g.add2(new THREE.SphereGeometry(0.008, 8, 6), m.porcelain, 0, 0, 0.004).scale.set(1, 1.2, 0.4);
    g.scale.setScalar(1.3);
    return g;
  },
  lab_card() {
    const m = mats();
    const g = grp();
    g.add2(rb(0.085, 0.002, 0.054, 0.004), m.white, 0, 0.001, 0);
    g.add2(rb(0.085, 0.0022, 0.012, 0.001), m.cardBlue, 0, 0.0012, -0.015);
    g.add2(rb(0.02, 0.0024, 0.025, 0.001), m.oldPaper, -0.025, 0.0013, 0.01);
    g.add2(rb(0.014, 0.0024, 0.011, 0.001), m.gold, 0.025, 0.0013, 0.012);
    g.scale.setScalar(1.6);
    return g;
  },
  special_card() {
    const m = mats();
    const g = BUILD.lab_card();
    g.children[1].material = m.cardRed;
    g.children[0].material = m.black;
    return g;
  },
  code_note() {
    const m = mats();
    const g = grp();
    const geo = new THREE.PlaneGeometry(0.1, 0.13, 4, 4);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 40) * 0.003 + Math.cos(p.getY(i) * 30) * 0.002);
    geo.computeVertexNormals();
    const sheet = g.add2(geo, m.paper, 0, 0.003, 0, -Math.PI / 2);
    // karalama çizgileri
    for (let k = 0; k < 4; k++) g.add2(new THREE.PlaneGeometry(0.06 - k * 0.008, 0.004), m.black, 0, 0.0045, -0.04 + k * 0.022, -Math.PI / 2);
    void sheet;
    return g;
  },
  old_map() {
    const m = mats();
    const g = grp();
    g.add2(new THREE.CylinderGeometry(0.014, 0.014, 0.18, 12), m.oldPaper, 0, 0.014, 0, 0, 0, Math.PI / 2);
    g.add2(new THREE.TorusGeometry(0.0145, 0.002, 4, 12), m.red, 0, 0.014, 0, 0, Math.PI / 2, 0);
    const flap = g.add2(new THREE.PlaneGeometry(0.18, 0.06), m.oldPaper, 0, 0.002, 0.04, -Math.PI / 2 + 0.1);
    void flap;
    return g;
  },
  diary() {
    const m = mats();
    const g = grp();
    g.add2(rb(0.11, 0.025, 0.15, 0.004), m.leather, 0, 0.0125, 0);
    g.add2(rb(0.104, 0.021, 0.144, 0.002), m.oldPaper, 0.004, 0.0125, 0);
    g.add2(rb(0.012, 0.027, 0.15, 0.003), m.leather, -0.054, 0.0125, 0);
    g.add2(new THREE.TorusGeometry(0.01, 0.002, 4, 10), m.brass, 0.055, 0.0125, 0, 0, Math.PI / 2, 0);
    return g;
  },
  fuse() {
    const m = mats();
    const g = grp();
    g.add2(new THREE.CylinderGeometry(0.012, 0.012, 0.05, 12), m.fuse, 0, 0.012, 0, 0, 0, Math.PI / 2);
    for (const x of [-0.03, 0.03]) g.add2(new THREE.CylinderGeometry(0.013, 0.013, 0.012, 12), m.brass, x, 0.012, 0, 0, 0, Math.PI / 2);
    g.add2(rb(0.02, 0.002, 0.008), m.red, 0, 0.0245, 0);
    g.scale.setScalar(1.6);
    return g;
  },
  gate_part() {
    const m = mats();
    const g = grp();
    const gear = new THREE.CylinderGeometry(0.07, 0.07, 0.025, 20);
    g.add2(gear, m.steel, 0, 0.0125, 0);
    for (let t = 0; t < 14; t++) {
      const a = (t / 14) * Math.PI * 2;
      g.add2(rb(0.02, 0.025, 0.018), m.steel, Math.cos(a) * 0.078, 0.0125, Math.sin(a) * 0.078, 0, -a, 0);
    }
    g.add2(new THREE.CylinderGeometry(0.016, 0.016, 0.09, 10), m.iron, 0, 0.045, 0);
    g.add2(new THREE.CylinderGeometry(0.025, 0.025, 0.03, 6), m.rust, 0, 0.03, 0);
    return g;
  },
  screwdriver() {
    const m = mats();
    const g = grp();
    g.add2(lathe([[0, 0], [0.012, 0.002], [0.014, 0.03], [0.012, 0.08], [0.009, 0.09], [0, 0.09]], 10), m.yellow, 0, 0.012, 0, 0, 0, Math.PI / 2);
    g.add2(new THREE.CylinderGeometry(0.003, 0.003, 0.1, 8), m.steel, -0.14, 0.012, 0, 0, 0, Math.PI / 2);
    g.add2(rb(0.012, 0.002, 0.006), m.steel, -0.195, 0.012, 0);
    return g;
  },
  pliers() {
    const m = mats();
    const g = grp();
    for (const s of [-1, 1]) {
      const h = g.add2(rb(0.13, 0.012, 0.016, 0.005), m.redPlastic, 0.06, 0.008, s * 0.018, 0, s * 0.18, 0);
      void h;
      g.add2(rb(0.07, 0.01, 0.014, 0.003), m.steel, -0.06, 0.008, s * 0.006, 0, -s * 0.06, 0);
    }
    g.add2(new THREE.CylinderGeometry(0.01, 0.01, 0.016, 10), m.steel, -0.02, 0.008, 0);
    return g;
  },
  hammer() {
    const m = mats();
    const g = grp();
    g.add2(rb(0.26, 0.022, 0.03, 0.008), m.wood, 0, 0.015, 0);
    g.add2(rb(0.035, 0.03, 0.11, 0.004), m.iron, 0.13, 0.015, 0.01);
    for (const s of [-1, 1]) g.add2(rb(0.01, 0.022, 0.05, 0.003), m.iron, 0.13, 0.015, -0.06 + s * 0.008, 0.3 * s, 0, 0);
    g.add2(rb(0.06, 0.026, 0.034, 0.008), m.rubber, -0.09, 0.015, 0);
    return g;
  },
  rope() {
    const m = mats();
    const g = grp();
    for (let k = 0; k < 6; k++) g.add2(new THREE.TorusGeometry(0.07 - k * 0.002, 0.008, 6, 20), m.rope, 0, 0.008 + k * 0.012, 0, Math.PI / 2, 0, k * 0.2);
    g.add2(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 6), m.rope, 0.08, 0.02, 0.02, 0.3, 0, 1.2);
    return g;
  },
  charger() {
    const m = mats();
    const g = grp();
    g.add2(rb(0.08, 0.04, 0.12, 0.01), m.green, 0, 0.02, 0);
    g.add2(new THREE.CylinderGeometry(0.004, 0.004, 0.05, 6), m.steel, 0.045, 0.04, 0, 0, 0, Math.PI / 2);
    g.add2(rb(0.012, 0.012, 0.04, 0.004), m.black, 0.07, 0.04, 0.02);
    g.add2(rb(0.03, 0.002, 0.02), m.led, 0, 0.041, -0.03);
    return g;
  },
  noise_toy() {
    const m = mats();
    const g = grp();
    g.add2(rb(0.09, 0.07, 0.07, 0.008), m.pink, 0, 0.035, 0);
    g.add2(rb(0.092, 0.012, 0.072, 0.004), m.gold, 0, 0.074, 0);
    g.add2(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 6), m.brass, 0.055, 0.04, 0, 0, 0, Math.PI / 2);
    g.add2(rb(0.006, 0.03, 0.012, 0.002), m.brass, 0.07, 0.05, 0);
    // dans eden figür
    g.add2(new THREE.ConeGeometry(0.014, 0.035, 10), m.white, 0, 0.098, 0);
    g.add2(new THREE.SphereGeometry(0.008, 8, 6), m.porcelain, 0, 0.12, 0);
    return g;
  },
  sensor() {
    const m = mats();
    const g = grp();
    g.add2(lathe([[0, 0], [0.035, 0], [0.035, 0.015], [0.028, 0.03], [0, 0.032]], 14), m.white);
    g.add2(new THREE.SphereGeometry(0.014, 10, 8), new THREE.MeshStandardMaterial({ color: 0x220a00, emissive: 0xff5a10, emissiveIntensity: 0.6, roughness: 0.1 }), 0, 0.03, 0);
    g.add2(rb(0.01, 0.005, 0.004), m.led, 0.022, 0.016, 0.018);
    return g;
  },
  camera() {
    const m = mats();
    const g = grp();
    g.add2(rb(0.13, 0.08, 0.05, 0.008), m.black, 0, 0.04, 0);
    g.add2(rb(0.13, 0.03, 0.051, 0.004), m.silver, 0, 0.065, 0);
    g.add2(new THREE.CylinderGeometry(0.025, 0.028, 0.04, 16), m.black, 0.01, 0.04, 0.04, Math.PI / 2);
    g.add2(new THREE.CylinderGeometry(0.019, 0.019, 0.002, 16), m.glass, 0.01, 0.04, 0.061, Math.PI / 2);
    g.add2(rb(0.035, 0.018, 0.012, 0.003), m.white, -0.035, 0.07, 0.02);
    g.add2(new THREE.CylinderGeometry(0.006, 0.006, 0.008, 8), m.silver, 0.045, 0.085, 0);
    return g;
  },
  recorder() {
    const m = mats();
    const g = grp();
    g.add2(rb(0.12, 0.035, 0.08, 0.006), m.alu, 0, 0.0175, 0);
    g.add2(rb(0.06, 0.002, 0.04, 0.002), m.glass, -0.015, 0.0355, 0);
    for (const x of [-0.03, 0]) g.add2(new THREE.CylinderGeometry(0.01, 0.01, 0.003, 10), m.black, x, 0.036, 0);
    for (let k = 0; k < 4; k++) g.add2(rb(0.012, 0.006, 0.012, 0.002), k === 0 ? m.redPlastic : m.black, 0.035, 0.037, -0.025 + k * 0.016);
    return g;
  },
  medallion() {
    const m = mats();
    const g = grp();
    g.add2(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 24), m.silver, 0, 0.003, 0);
    g.add2(new THREE.TorusGeometry(0.03, 0.003, 6, 24), m.silver, 0, 0.004, 0, Math.PI / 2);
    g.add2(new THREE.TorusGeometry(0.007, 0.0015, 4, 10), m.silver, 0, 0.004, -0.036);
    const chain = new THREE.TorusGeometry(0.05, 0.0012, 4, 30);
    g.add2(chain, m.silver, 0, 0.002, -0.08, Math.PI / 2);
    g.add2(new THREE.CircleGeometry(0.02, 16), m.oldPaper, 0, 0.0065, 0, -Math.PI / 2);
    return g;
  },
  mystic_symbol() {
    const m = mats();
    const g = grp();
    g.add2(rb(0.14, 0.025, 0.1, 0.01), m.stone, 0, 0.0125, 0);
    // oyulmuş semboller
    for (let k = 0; k < 5; k++) g.add2(rb(0.012, 0.004, 0.05, 0.001), m.purple, -0.05 + k * 0.025, 0.026, 0, 0, k * 0.4, 0);
    g.add2(new THREE.TorusGeometry(0.03, 0.003, 4, 16), m.purple, 0, 0.026, 0, Math.PI / 2);
    return g;
  },
  ritual_doll() {
    const m = mats();
    const g = grp();
    g.add2(lathe([[0, 0], [0.025, 0], [0.03, 0.04], [0.022, 0.08], [0, 0.085]], 10), m.cloth, 0, 0, 0);
    g.add2(new THREE.SphereGeometry(0.025, 10, 8), m.cloth, 0, 0.105, 0);
    for (const s of [-1, 1]) {
      g.add2(new THREE.CylinderGeometry(0.007, 0.007, 0.05, 6), m.cloth, s * 0.03, 0.06, 0, 0, 0, s * 1.0);
      g.add2(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 4), m.black, s * 0.008, 0.11, 0.022, Math.PI / 2, 0, s * 0.8);
    }
    g.add2(new THREE.SphereGeometry(0.027, 10, 8, 0, Math.PI * 2, 0, 1.3), m.hair, 0, 0.11, -0.004);
    for (let k = 0; k < 3; k++) g.add2(new THREE.CylinderGeometry(0.0008, 0.0008, 0.05, 4), m.steel, -0.01 + k * 0.01, 0.06, 0.02, 0.6, 0, k - 1);
    g.add2(new THREE.TorusGeometry(0.026, 0.002, 4, 16), m.red, 0, 0.06, 0, Math.PI / 2);
    return g;
  },
};

const cache = new Map();
export function itemModel(type) {
  if (!BUILD[type]) {
    const g = grp();
    g.add2(rb(0.08, 0.08, 0.08), mats().white, 0, 0.04, 0);
    return g;
  }
  if (!cache.has(type)) cache.set(type, BUILD[type]());
  return cache.get(type).clone();
}

// Tüm eşyaların bir modeli olduğunu kontrol etmek için
export function missingModels() {
  return Object.keys(ITEMS).filter((t) => !BUILD[t]);
}
