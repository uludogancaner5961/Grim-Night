// Prosedürel ağaçlar (çam + kuru ağaç), çalı/kaya/kütük; mesafeye göre LOD ve örnekleme (instancing).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RNG, T, hash2 } from '@grim/shared';
import { makeMat } from './textures.js';

function jitter(geo, amt, rng, keepBottom = true) {
  const p = geo.attributes.position;
  const map = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!map.has(key)) map.set(key, [(rng.next() - 0.5) * amt, (rng.next() - 0.5) * amt * 0.6, (rng.next() - 0.5) * amt]);
    const d = map.get(key);
    if (keepBottom && p.getY(i) < 0.01) continue;
    p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
  }
  geo.computeVertexNormals();
  return geo;
}

function pine(rng, lod) {
  const h = 10 + rng.next() * 6;
  const seg = lod ? 5 : 9;
  const trunk = new THREE.CylinderGeometry(0.08, 0.28, h, seg, lod ? 2 : 6);
  trunk.translate(0, h / 2, 0);
  jitter(trunk, 0.05, rng);
  const cones = [];
  const layers = lod ? 5 : 9;
  const base = 1.8 + rng.next() * 0.8;
  const step = (h - base) / layers;
  for (let k = 0; k < layers; k++) {
    const t = k / layers;
    const r = (1.75 - t * 1.45) * (0.85 + rng.next() * 0.3);
    const ch = step * 2.1;
    const c = new THREE.ConeGeometry(r, ch, lod ? 7 : 12, lod ? 1 : 3, false);
    // alt kenarı dalgalı, sarkan dal uçları
    const p = c.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y < -ch * 0.35) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const droop = (Math.sin(a * 9 + k * 1.3) * 0.5 + 0.5) * 0.35 + rng.next() * 0.12;
        p.setY(i, y - droop);
        const rr = Math.hypot(p.getX(i), p.getZ(i));
        if (rr > 0.01) {
          const ext = 1 + (Math.sin(a * 5 + k) * 0.5 + 0.5) * 0.18;
          p.setX(i, p.getX(i) * ext);
          p.setZ(i, p.getZ(i) * ext);
        }
      }
    }
    c.computeVertexNormals();
    c.translate(0, base + k * step + ch / 2, 0);
    c.rotateY(rng.next() * 6.28);
    cones.push(jitter(c, lod ? 0.1 : 0.14, rng, false));
  }
  const fol = mergeGeometries(cones.map((g) => g.toNonIndexed()));
  return { trunk, fol };
}

function deadTree(rng, lod) {
  const parts = [];
  const h = 6 + rng.next() * 4;
  const branch = (start, dir, len, rad, depth) => {
    const pts = [start.clone()];
    let p = start.clone();
    const d = dir.clone();
    const steps = 4;
    for (let s = 0; s < steps; s++) {
      d.add(new THREE.Vector3((rng.next() - 0.5) * 0.5, (rng.next() - 0.3) * 0.3, (rng.next() - 0.5) * 0.5)).normalize();
      p = p.clone().addScaledVector(d, len / steps);
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, lod ? 3 : 6, rad, lod ? 4 : 6, false);
    // uca doğru incelt
    const pos = tube.attributes.position;
    const segs = lod ? 3 : 6;
    const rs = lod ? 5 : 7;
    for (let i = 0; i <= segs; i++) {
      const taper = 1 - (i / segs) * 0.75;
      const c = curve.getPoint(i / segs);
      for (let j = 0; j < rs; j++) {
        const vi = i * rs + j;
        if (vi >= pos.count) continue;
        pos.setXYZ(vi, c.x + (pos.getX(vi) - c.x) * taper, c.y + (pos.getY(vi) - c.y) * taper, c.z + (pos.getZ(vi) - c.z) * taper);
      }
    }
    tube.computeVertexNormals();
    parts.push(tube);
    if (depth <= 0) return;
    const n = lod ? 2 : 3 + (rng.next() < 0.5 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const t = 0.45 + rng.next() * 0.5;
      const from = curve.getPoint(t);
      const nd = new THREE.Vector3((rng.next() - 0.5) * 2, 0.4 + rng.next() * 0.8, (rng.next() - 0.5) * 2).normalize();
      branch(from, nd, len * (0.45 + rng.next() * 0.2), rad * 0.45, depth - 1);
    }
  };
  branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), h, 0.24, lod ? 2 : 3);
  const trunk = mergeGeometries(parts.map((g) => g.toNonIndexed()));
  return { trunk, fol: null };
}

function bushGeo(rng) {
  const parts = [];
  const n = 4 + rng.int(0, 3);
  for (let k = 0; k < n; k++) {
    const g = new THREE.IcosahedronGeometry(0.35 + rng.next() * 0.35, 1);
    jitter(g, 0.18, rng, false);
    g.translate((rng.next() - 0.5) * 0.8, 0.3 + rng.next() * 0.35, (rng.next() - 0.5) * 0.8);
    parts.push(g.toNonIndexed());
  }
  return mergeGeometries(parts);
}

function rockGeo(rng) {
  const g = new THREE.DodecahedronGeometry(0.45, 1);
  jitter(g, 0.25, rng, false);
  g.scale(1.2, 0.6, 1);
  g.translate(0, 0.15, 0);
  return g;
}

function stumpGeo(rng) {
  const g = new THREE.CylinderGeometry(0.22, 0.32, 0.45, 8, 2);
  jitter(g, 0.06, rng);
  g.translate(0, 0.22, 0);
  return g;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export class TreeSystem {
  constructor(W, group, opts = {}) {
    this.W = W;
    this.group = group;
    const L = W.levels[0];
    const rng = new RNG(W.seed ^ 0x7733);
    this.bark = makeMat('bark', 21, {});
    this.foliage = new THREE.MeshStandardMaterial({ color: 0x142019, roughness: 0.95, flatShading: true });
    this.deadBark = makeMat('bark', 22, { color: 0x9a9a9a });
    // ağaç konumları
    this.trees = [];
    const density = opts.density ?? 1;
    for (let z = 0; z < L.h; z++)
      for (let x = 0; x < L.w; x++) {
        if (L.tiles[L.i(x, z)] !== T.TREE) continue;
        const h = hash2(x, z, W.seed);
        const border = x < 4 || z < 4 || x >= L.w - 4 || z >= L.h - 4;
        if (density < 1 && !border && (h % 1000) / 1000 > density) continue;
        // sınırdaki ağaçları seyrelt (her tile yerine her 2. tile) – yine de geçilmez
        if (border && (x + z) % 2 === 1 && (h & 7) > 2) continue;
        const variant = (h >>> 8) % 10 < 7 ? (h >>> 12) % 2 : 2 + ((h >>> 14) % 2);
        this.trees.push({
          x: x + 0.5 + (((h >>> 3) % 100) / 100 - 0.5) * 0.4,
          z: z + 0.5 + (((h >>> 10) % 100) / 100 - 0.5) * 0.4,
          s: 0.75 + ((h >>> 17) % 100) / 180,
          r: ((h >>> 20) % 628) / 100,
          v: variant,
        });
      }
    // varyantlar: 0,1 çam ; 2,3 kuru ağaç
    this.variants = [];
    for (let v = 0; v < 4; v++) {
      const vr = new RNG(W.seed + v * 101);
      const near = v < 2 ? pine(vr, false) : deadTree(vr, false);
      const vr2 = new RNG(W.seed + v * 101);
      const far = v < 2 ? pine(vr2, true) : deadTree(vr2, true);
      const count = this.trees.filter((t) => t.v === v).length + 1;
      const mk = (geo, mat) => {
        if (!geo) return null;
        const im = new THREE.InstancedMesh(geo, mat, count);
        im.count = 0;
        im.frustumCulled = false;
        im.castShadow = true;
        im.receiveShadow = true;
        group.add(im);
        return im;
      };
      const barkMat = v < 2 ? this.bark : this.deadBark;
      this.variants.push({
        near: [mk(near.trunk, barkMat), mk(near.fol, this.foliage)],
        far: [mk(far.trunk, barkMat), mk(far.fol, this.foliage)],
      });
    }
    // dekor (çalı, kaya, kütük) + saklanma çalıları
    const decor = W.decor.filter((d) => d.lvl === 0 && (d.type === 'bush' || d.type === 'rock' || d.type === 'stump'));
    const hideBushes = W.bushes.map((b) => ({ type: 'bush', x: b.x, z: b.z, s: 1.6, rot: 0, hide: true }));
    const all = decor.concat(hideBushes);
    const bmat = new THREE.MeshStandardMaterial({ color: 0x1b2a17, roughness: 1, flatShading: true });
    const rmat = makeMat('rock', 23, {});
    const smat = this.bark;
    const geos = { bush: bushGeo(new RNG(5)), rock: rockGeo(new RNG(6)), stump: stumpGeo(new RNG(7)) };
    const mats = { bush: bmat, rock: rmat, stump: smat };
    for (const type of ['bush', 'rock', 'stump']) {
      const list = all.filter((d) => d.type === type);
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(geos[type], mats[type], list.length);
      list.forEach((d, i) => {
        _q.setFromAxisAngle(_up, (d.rot || 0) * 1.57 + d.x);
        const sc = d.hide ? 1.7 : d.s || 1;
        _s.set(sc, d.hide ? 1.4 : sc, sc);
        _p.set(d.x, 0, d.z);
        im.setMatrixAt(i, _m.compose(_p, _q, _s));
      });
      im.castShadow = true;
      im.receiveShadow = true;
      group.add(im);
    }
    this.lastX = -9999;
    this.lastZ = -9999;
    this.nearDist = 26;
    this.farDist = opts.drawDistance || 70;
  }

  update(cx, cz, force = false) {
    if (!force && Math.abs(cx - this.lastX) + Math.abs(cz - this.lastZ) < 3) return;
    this.lastX = cx;
    this.lastZ = cz;
    const nearD2 = this.nearDist * this.nearDist;
    const farD2 = this.farDist * this.farDist;
    const counts = this.variants.map(() => [0, 0]);
    for (const t of this.trees) {
      const dx = t.x - cx;
      const dz = t.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 > farD2) continue;
      const lod = d2 < nearD2 ? 0 : 1;
      const v = this.variants[t.v];
      const set = lod === 0 ? v.near : v.far;
      const idx = counts[t.v][lod]++;
      _q.setFromAxisAngle(_up, t.r);
      _s.set(t.s, t.s, t.s);
      _p.set(t.x, 0, t.z);
      _m.compose(_p, _q, _s);
      for (const im of set) if (im) im.setMatrixAt(idx, _m);
    }
    this.variants.forEach((v, k) => {
      for (const im of v.near) if (im) {
        im.count = counts[k][0];
        im.instanceMatrix.needsUpdate = true;
      }
      for (const im of v.far) if (im) {
        im.count = counts[k][1];
        im.instanceMatrix.needsUpdate = true;
      }
    });
  }

  setDrawDistance(d) {
    this.farDist = d;
    this.lastX = -9999;
  }
}

// Menü/lobi sahneleri için bağımsız küçük orman parçası
export function makeForest(rng, count, rMin, rMax, filter = () => true) {
  const g = new THREE.Group();
  const bark = makeMat('bark', 21, {});
  const dead = makeMat('bark', 22, { color: 0x9a9a9a });
  const fol = new THREE.MeshStandardMaterial({ color: 0x142019, roughness: 0.95, flatShading: true });
  const vars = [pine(new RNG(11), false), pine(new RNG(12), false), deadTree(new RNG(13), false)];
  const pts = [[], [], []];
  for (let k = 0; k < count * 4 && pts[0].length + pts[1].length + pts[2].length < count; k++) {
    const x = (rng.next() * 2 - 1) * rMax;
    const z = -rng.next() * rMax * 1.2 + 6;
    if (Math.hypot(x, z - 6) < rMin || !filter(x, z)) continue;
    pts[rng.next() < 0.8 ? (rng.next() < 0.5 ? 0 : 1) : 2].push([x, z, 0.7 + rng.next() * 0.6, rng.next() * 6.28]);
  }
  vars.forEach((v, i) => {
    const list = pts[i];
    if (!list.length) return;
    for (const [geo, mat] of [[v.trunk, i === 2 ? dead : bark], [v.fol, fol]]) {
      if (!geo) continue;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, z, s, r], j) => {
        _q.setFromAxisAngle(_up, r);
        _s.set(s, s, s);
        _p.set(x, 0, z);
        im.setMatrixAt(j, _m.compose(_p, _q, _s));
      });
      im.castShadow = true;
      im.receiveShadow = true;
      g.add(im);
    }
  });
  return g;
}
