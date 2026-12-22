// Dünya görünümü: sunucuyla aynı seed'den üretilen dünyayı Three.js sahnesine dönüştürür ve dinamik durumu (kapılar,
// eşyalar, elektrik, ışıklar, makineler) sunucu olaylarına göre günceller.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GAME, T, PROPS, LEVEL_NAME } from '@grim/shared';
import { buildLevelChunks } from './worldGeometry.js';
import { makeMat } from './textures.js';
import { buildProp, propMaterials } from './propModels.js';
import { DoorView } from './doors.js';
import { buildLamp, bulbMaterial, LAMP_LIGHT, buildMachine, wallMount, buildPortalEnd, buildWindow } from './fixtures.js';
import { TreeSystem } from './trees.js';
import { LightPool, flickerFn, fireFn } from './lights.js';
import { buildSky, buildFogWisps, buildDust, haloTexture } from './sky.js';
import { itemModel } from '../items/itemModels.js';
import { settings } from '../core/Settings.js';

const H = GAME.WALL_H;
// Ortam aydınlatması (tek yerden): gece gökyüzü + ay; yeraltında yalnızca çok zayıf bir ortam ışığı.
// Bu değerler setLevel'da da kullanılır.
const LIGHTING = { hemi: [3.7, 0.42], moon: 3.9, fog: [0x172030, 0x070606], bg: [0x0b1019, 0x030303] };
const REGION = 24;

function worldMaterials() {
  return {
    grass: makeMat('grass', 41, {}),
    path: makeMat('dirt', 42, {}, [70, 56, 42]),
    woodFloor: makeMat('woodFloor', 43, {}),
    carpet: makeMat('carpet', 44, {}),
    labFloor: makeMat('tileFloor', 45, {}, [128, 136, 140]),
    hospFloor: makeMat('tileFloor', 46, {}, [150, 156, 146]),
    tileFloor: makeMat('tileFloor', 47, {}, [160, 150, 132]),
    concrete: makeMat('concrete', 48, {}, 100),
    concreteDark: makeMat('concrete', 49, {}, 78),
    metalFloor: makeMat('metal', 50, { metalness: 0.5 }),
    dirtTunnel: makeMat('dirt', 51, {}, [48, 40, 32]),
    rock: makeMat('rock', 52, {}),
    plaster: makeMat('plaster', 53, {}),
    plasterHouse: makeMat('plaster', 54, {}, [104, 96, 84]),
    plasterExt: makeMat('plaster', 55, {}, [88, 84, 78]),
    wallpaper: makeMat('wallpaper', 56, {}),
    tileWall: makeMat('tileFloor', 57, {}, [170, 176, 168]),
    secretWall: makeMat('wallpaper', 58, {}, [40, 22, 26], [90, 40, 40]),
    hospWall: makeMat('hospitalWall', 59, {}),
    labWall: makeMat('labPanel', 60, {}),
    concreteWall: makeMat('concrete', 61, {}, 92),
    brick: makeMat('brick', 62, {}),
    metalWall: makeMat('metal', 63, { metalness: 0.4 }, [70, 74, 72]),
    rockCeil: makeMat('rock', 64, { color: 0x888888 }),
    plasterCeil: makeMat('plaster', 65, {}, [90, 86, 80]),
    panelCeil: makeMat('labPanel', 66, { color: 0x999999 }),
    concreteCeil: makeMat('concrete', 67, {}, 70),
    woodCeil: makeMat('wood', 68, {}, [50, 36, 26]),
    roof: makeMat('roofTiles', 69, {}),
    roofMetal: makeMat('metal', 70, { metalness: 0.5 }, [62, 66, 70]),
  };
}

export class WorldView {
  constructor(W, onProgress = () => {}) {
    this.W = W;
    this.power = false;
    this.time = 0;
    this.lvl = 0;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070b);
    this.scene.fog = new THREE.FogExp2(0x070b12, 0.045);
    this.levels = [new THREE.Group(), new THREE.Group()];
    this.levels[1].position.y = GAME.LEVEL_Y[1];
    this.scene.add(this.levels[0], this.levels[1]);
    this.cullables = [];
    this.mats = worldMaterials();
    onProgress(0.1, 'Dokular hazırlandı');

    // portal tile'ları (zemin/tavan boşluğu)
    this.buildChunks();
    onProgress(0.35, 'Yapılar inşa ediliyor');
    this.buildRoofs();
    this.buildFences();
    this.buildDoors();
    onProgress(0.5, 'Mobilyalar yerleştiriliyor');
    this.buildProps();
    onProgress(0.65, 'Işıklar');
    this.buildLighting();
    this.buildLamps();
    this.buildMachines();
    this.buildPortals();
    onProgress(0.75, 'Orman büyüyor');
    this.trees = new TreeSystem(W, this.levels[0], { density: settings.get('treeDensity'), drawDistance: settings.get('drawDistance') });
    this.sky = buildSky();
    this.scene.add(this.sky);
    this.wisps = buildFogWisps(settings.get('fogDetail') >= 1 ? 40 : 12);
    this.levels[0].add(this.wisps);
    this.dust = buildDust(settings.get('effects') === 'low' ? 120 : 350);
    this.scene.add(this.dust);
    this.items = new Map();
    this.dynLights = new Map();
    this.sensors = new Map();
    this.glintTex = haloTexture();
    onProgress(0.9, 'Eşyalar');
    this.settingsOff = settings.on((k) => {
      if (k === 'lights' || k === 'preset') this.pool.setCount(settings.get('lights'));
      if (k === 'drawDistance' || k === 'preset') this.trees.setDrawDistance(settings.get('drawDistance'));
      if (k === 'shadows' || k === 'preset') this.applyShadowQuality();
    });
  }

  dispose() {
    this.settingsOff?.();
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }

  addCullable(obj, lvl, x, z, r = 2) {
    this.cullables.push({ obj, lvl, x, z, r });
  }

  // ---------------- statik yapı ----------------
  buildChunks() {
    const W = this.W;
    const portalTiles = [new Set(), new Set()];
    for (const p of W.portals) {
      portalTiles[p.a.lvl].add(W.levels[p.a.lvl].i(p.a.x, p.a.z));
      portalTiles[p.b.lvl].add(W.levels[p.b.lvl].i(p.b.x, p.b.z));
    }
    this.chunkGroups = [];
    for (let lvl = 0; lvl < 2; lvl++) {
      const { chunks, windows } = buildLevelChunks(W, lvl);
      for (const ch of chunks) {
        const g = new THREE.Group();
        for (const [key, qs] of ch.sets) {
          if (!qs.pos.length) continue;
          const mesh = new THREE.Mesh(qs.geometry(), this.mats[key] || this.mats.plaster);
          mesh.receiveShadow = true;
          mesh.castShadow = !['grass', 'path', 'dirtTunnel'].includes(key);
          g.add(mesh);
        }
        this.levels[lvl].add(g);
        this.chunkGroups.push({ g, lvl, x: ch.x, z: ch.z });
      }
      // pencereler
      for (const w of windows) {
        const wg = buildWindow(w.dir, w.h);
        wg.position.set(w.x + 0.5, 0, w.z + 0.5);
        this.levels[lvl].add(wg);
        this.addCullable(wg, lvl, w.x + 0.5, w.z + 0.5, 1);
      }
      // portal tile'larında zemin/tavanı kapatan kısımları gizlemek için siyah örtüler eklenmez; portal modelleri kendi boşluğunu çizer
    }
    // portal karelerinin zeminini "delik" gibi göstermek için zemine koyu bir kapak (merdiven boşluğu)
    void portalTiles;
  }

  buildRoofs() {
    const W = this.W;
    for (const b of W.buildings) {
      if (b.lvl !== 0) continue;
      const g = new THREE.Group();
      const ov = 0.35;
      const x0 = b.x - ov;
      const z0 = b.z - ov;
      const x1 = b.x + b.w + ov;
      const z1 = b.z + b.h + ov;
      if (b.ruined) {
        // yıkık ev: çatı çökmüş, yalnızca kırık kirişler kalmış
        const beams = Math.max(2, Math.floor(Math.max(b.w, b.h) / 3));
        for (let k = 0; k < beams; k++) {
          const t = (k + 0.5) / beams;
          const along = b.w >= b.h;
          const len = (along ? b.h : b.w) * (0.55 + ((k * 37) % 5) * 0.08);
          const beam = new THREE.Mesh(new THREE.BoxGeometry(along ? 0.2 : len, 0.22, along ? len : 0.2), this.mats.woodCeil);
          beam.position.set(along ? b.x + b.w * t : b.x + len / 2, H - 0.1 - (k % 2) * 0.6, along ? b.z + len / 2 : b.z + b.h * t);
          beam.rotation.set(along ? 0.25 * (k % 2 ? 1 : -1) : 0, 0, along ? 0 : 0.25 * (k % 2 ? 1 : -1));
          g.add(beam);
        }
        g.traverse((o) => {
          if (o.isMesh) o.castShadow = true;
        });
        this.levels[0].add(g);
        continue;
      }
      // çok katlı yapılar: üst katların dış cephesi (pencereler, kat döşemesi); çatı en üst katın üstüne oturur
      const stories = b.stories || 1;
      const top = H * stories;
      if (stories > 1) this.buildUpperStories(g, b, stories);
      if (b.kind === 'garage') {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.5, 0.18, b.h + 0.5), this.mats.roofMetal);
        slab.position.set(b.x + b.w / 2, H + 0.12, b.z + b.h / 2);
        slab.rotation.z = 0.04;
        g.add(slab);
      } else if (b.kind === 'apartment') {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.3, 0.35, b.h + 0.3), this.mats.concreteCeil);
        slab.position.set(b.x + b.w / 2, top + 0.17, b.z + b.h / 2);
        g.add(slab);
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 14), this.mats.roofMetal);
        tank.position.set(b.x + b.w * 0.7, top + 1.15, b.z + b.h * 0.35);
        g.add(tank);
      } else if (b.kind === 'hospital') {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.2, 0.3, b.h + 0.2), this.mats.concreteCeil);
        slab.position.set(b.x + b.w / 2, H + 0.15, b.z + b.h / 2);
        g.add(slab);
        for (const [w, d, x, z] of [[b.w + 0.2, 0.3, b.x + b.w / 2, b.z], [b.w + 0.2, 0.3, b.x + b.w / 2, b.z + b.h], [0.3, b.h, b.x, b.z + b.h / 2], [0.3, b.h, b.x + b.w, b.z + b.h / 2]]) {
          const p = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, d), this.mats.brick);
          p.position.set(x, H + 0.5, z);
          g.add(p);
        }
        const sign = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.8, 0.12), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, emissive: 0x330000, emissiveIntensity: 0.3 }));
        sign.position.set(b.x + b.w / 2, H + 1.2, b.z);
        g.add(sign);
      } else {
        const alongX = b.w >= b.h;
        const ridgeH = b.kind === 'mansion' ? 4.2 : b.kind === 'warehouse' ? 1.3 : b.kind === 'cabin' ? 2.0 : 2.6;
        const span = alongX ? z1 - z0 : x1 - x0;
        const len = alongX ? x1 - x0 : z1 - z0;
        const shape = new THREE.Shape();
        shape.moveTo(-span / 2, 0);
        shape.lineTo(span / 2, 0);
        shape.lineTo(0, ridgeH);
        shape.lineTo(-span / 2, 0);
        const geo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false });
        // UV'yi büyüt
        const uv = geo.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.35, uv.getY(i) * 0.35);
        const roof = new THREE.Mesh(geo, b.kind === 'warehouse' ? this.mats.roofMetal : this.mats.roof);
        if (alongX) {
          roof.rotation.y = Math.PI / 2;
          roof.position.set(x0, top, (z0 + z1) / 2);
        } else roof.position.set((x0 + x1) / 2, top, z0);
        g.add(roof);
        // bacalar
        if (b.kind !== 'warehouse') {
          const n = b.kind === 'mansion' ? 2 : 1;
          for (let k = 0; k < n; k++) {
            const t = (k + 1) / (n + 1);
            const ch = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.6, 0.8), this.mats.brick);
            ch.position.set(alongX ? x0 + len * t : (x0 + x1) / 2 + 1, top + ridgeH * 0.6, alongX ? (z0 + z1) / 2 + 1 : z0 + len * t);
            g.add(ch);
          }
        }
      }
      g.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      this.levels[0].add(g);
    }
  }

  // Üst katlar: zemin kattan yukarı uzanan dış duvar kabuğu, kat döşemesi ve pencereler. Üst katlara girilemez
  // (oyun alanı zemin kat ve bodrumdur); bazı pencerelerde soluk bir ışık yanar.
  buildUpperStories(g, b, stories) {
    const wallMat = b.kind === 'apartment' ? this.mats.concreteWall : this.mats.brick;
    const t = 0.32;
    const h = H * (stories - 1);
    const y0 = H;
    const cx = b.x + b.w / 2;
    const cz = b.z + b.h / 2;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(b.w, 0.2, b.h), this.mats.woodCeil);
    slab.position.set(cx, y0 + 0.02, cz);
    g.add(slab);
    for (const [w, d, x, z] of [[b.w, t, cx, b.z + t / 2], [b.w, t, cx, b.z + b.h - t / 2], [t, b.h, b.x + t / 2, cz], [t, b.h, b.x + b.w - t / 2, cz]]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      wall.position.set(x, y0 + h / 2, z);
      g.add(wall);
    }
    // kat arası kornişi
    for (let s = 1; s < stories; s++) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.2, 0.16, b.h + 0.2), this.mats.concreteCeil);
      band.position.set(cx, H * s, cz);
      g.add(band);
    }
    const glass = this.mats.upperGlass || (this.mats.upperGlass = new THREE.MeshStandardMaterial({ color: 0x0a0e15, roughness: 0.18, metalness: 0.7 }));
    const lit = this.mats.upperLit || (this.mats.upperLit = new THREE.MeshStandardMaterial({ color: 0x1a1208, emissive: 0xffa850, emissiveIntensity: 0.55, roughness: 0.6 }));
    const frame = this.mats.woodCeil;
    let seed = b.id * 9301 + 49297;
    const rnd = () => ((seed = (seed * 233280 + 49297) % 1000003) / 1000003);
    const sides = [
      // rotY: pencerenin dışa bakan yönü (düzlemin normali)
      { len: b.w, pos: (u) => [b.x + u, b.z - 0.01], rotY: Math.PI },
      { len: b.w, pos: (u) => [b.x + u, b.z + b.h + 0.01], rotY: 0 },
      { len: b.h, pos: (u) => [b.x - 0.01, b.z + u], rotY: -Math.PI / 2 },
      { len: b.h, pos: (u) => [b.x + b.w + 0.01, b.z + u], rotY: Math.PI / 2 },
    ];
    for (const sd of sides) {
      const n = Math.max(1, Math.floor(sd.len / 2.8));
      for (let s = 1; s < stories; s++)
        for (let k = 0; k < n; k++) {
          const u = ((k + 0.5) / n) * sd.len;
          const [x, z] = sd.pos(u);
          const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.25), rnd() < 0.12 ? lit : glass);
          win.position.set(x, H * s + 1.55, z);
          win.rotation.y = sd.rotY;
          g.add(win);
          const fr = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 0.1), frame);
          fr.position.set(x, H * s + 0.9, z);
          fr.rotation.y = sd.rotY;
          g.add(fr);
        }
    }
  }

  buildFences() {
    const L = this.W.levels[0];
    const posts = [];
    for (let z = 0; z < L.h; z++)
      for (let x = 0; x < L.w; x++) {
        if (L.tiles[L.i(x, z)] !== T.FENCE) continue;
        const horiz = L.get(x - 1, z) === T.FENCE || L.get(x + 1, z) === T.FENCE || L.door[L.i(x - 1, z)] >= 0 || L.door[L.i(x + 1, z)] >= 0;
        posts.push({ x, z, horiz });
      }
    if (!posts.length) return;
    const m = propMaterials();
    const iron = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, metalness: 0.8, roughness: 0.5 });
    const parts = [];
    for (let k = 0; k < 5; k++) {
      const bar = new THREE.CylinderGeometry(0.018, 0.018, 2.4, 5);
      bar.translate(-0.4 + k * 0.2, 1.2, 0);
      parts.push(bar);
      const sp = new THREE.ConeGeometry(0.035, 0.12, 5);
      sp.translate(-0.4 + k * 0.2, 2.45, 0);
      parts.push(sp);
    }
    for (const y of [0.3, 2.1]) {
      const rail = new THREE.BoxGeometry(1.0, 0.05, 0.04);
      rail.translate(0, y, 0);
      parts.push(rail);
    }
    const post = new THREE.BoxGeometry(0.12, 2.7, 0.12);
    post.translate(0.5, 1.35, 0);
    parts.push(post);
    const geo = mergeGeometries(parts.map((p) => p.toNonIndexed()));
    const im = new THREE.InstancedMesh(geo, iron, posts.length);
    const mtx = new THREE.Matrix4();
    posts.forEach((p, i) => {
      mtx.makeRotationY(p.horiz ? 0 : Math.PI / 2);
      mtx.setPosition(p.x + 0.5, 0, p.z + 0.5);
      im.setMatrixAt(i, mtx);
    });
    im.castShadow = true;
    this.levels[0].add(im);
    void m;
  }

  buildDoors() {
    this.doors = this.W.doors.map((d) => {
      const lvlMats = () => (d.lvl === 1 ? this.mats.rock : this.mats.plaster);
      const dv = new DoorView(this.W, d, 0, lvlMats);
      dv.setState(false, !!d.lock, d.hidden);
      this.levels[d.lvl].add(dv.group);
      this.addCullable(dv.group, d.lvl, d.x + 0.5, d.z + 0.5, 1.5);
      return dv;
    });
  }

  buildProps() {
    const W = this.W;
    // (seviye, bölge, tür) bazında grupla
    const groups = new Map();
    for (const p of W.props) {
      const rx = Math.floor(p.cx / REGION);
      const rz = Math.floor(p.cz / REGION);
      const key = p.lvl + ':' + rx + ':' + rz;
      if (!groups.has(key)) groups.set(key, { lvl: p.lvl, rx, rz, byType: new Map() });
      const g = groups.get(key);
      if (!g.byType.has(p.type)) g.byType.set(p.type, []);
      g.byType.get(p.type).push(p);
    }
    // şablonlar: tür -> [{geo, mat}]
    const templates = new Map();
    const templateFor = (type) => {
      if (templates.has(type)) return templates.get(type);
      const root = buildProp(type);
      const byMat = new Map();
      if (root) {
        root.updateMatrixWorld(true);
        root.traverse((o) => {
          if (!o.isMesh) return;
          const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
          const nonIdx = geo.index ? geo.toNonIndexed() : geo;
          if (!nonIdx.attributes.uv) nonIdx.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(nonIdx.attributes.position.count * 2), 2));
          for (const k of Object.keys(nonIdx.attributes)) if (!['position', 'normal', 'uv'].includes(k)) nonIdx.deleteAttribute(k);
          if (!byMat.has(o.material)) byMat.set(o.material, []);
          byMat.get(o.material).push(nonIdx);
        });
      }
      const list = [...byMat].map(([mat, geos]) => ({ mat, geo: mergeGeometries(geos) }));
      templates.set(type, list);
      return list;
    };
    const mtx = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const one = new THREE.Vector3(1, 1, 1);
    for (const g of groups.values()) {
      const grp = new THREE.Group();
      for (const [type, list] of g.byType) {
        const tpl = templateFor(type);
        for (const { mat, geo } of tpl) {
          const im = new THREE.InstancedMesh(geo, mat, list.length);
          list.forEach((p, i) => {
            q.setFromAxisAngle(up, (p.rot * Math.PI) / 2);
            mtx.compose(new THREE.Vector3(p.cx, 0, p.cz), q, one);
            im.setMatrixAt(i, mtx);
          });
          im.computeBoundingSphere();
          im.castShadow = PROPS[type]?.tall || type === 'car' || type === 'shrine' || type === 'bed' || type === 'dining_table';
          im.receiveShadow = true;
          grp.add(im);
        }
      }
      this.levels[g.lvl].add(grp);
      this.addCullable(grp, g.lvl, (g.rx + 0.5) * REGION, (g.rz + 0.5) * REGION, REGION * 0.75);
    }
  }

  // ---------------- ışıklandırma ----------------
  buildLighting() {
    this.hemi = new THREE.HemisphereLight(0x5a74a8, 0x1c1812, LIGHTING.hemi[0]);
    this.scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0x9ab3ea, LIGHTING.moon);
    this.moon.castShadow = true;
    this.moon.shadow.camera.left = -32;
    this.moon.shadow.camera.right = 32;
    this.moon.shadow.camera.top = 32;
    this.moon.shadow.camera.bottom = -32;
    this.moon.shadow.camera.near = 1;
    this.moon.shadow.camera.far = 140;
    this.moon.shadow.bias = -0.0008;
    this.moon.shadow.normalBias = 0.04;
    this.scene.add(this.moon, this.moon.target);
    this.pool = new LightPool(this.scene, settings.get('lights'));
    // Yüksek/Ultra ışık kalitesinde en yakın lamba gölge düşürür (sabit sayı: shader yeniden derlenmez)
    const lampShadow = settings.get('shadows') !== 'off' && settings.get('lights') >= 8;
    const l0 = this.pool.lights[0];
    l0.castShadow = lampShadow;
    l0.shadow.mapSize.set(256, 256);
    l0.shadow.bias = -0.006;
    l0.shadow.camera.near = 0.15;
    // uzak oyuncuların fenerleri için sabit spot havuzu
    this.remoteSpots = [];
    for (let i = 0; i < 3; i++) {
      const s = new THREE.SpotLight(0xfff1d6, 0, 24, 0.42, 0.45, 2);
      this.scene.add(s, s.target);
      this.remoteSpots.push(s);
    }
    this.applyShadowQuality();
  }

  applyShadowQuality() {
    const q = settings.get('shadows');
    const size = { off: 512, low: 1024, medium: 1024, high: 2048, ultra: 4096 }[q] || 1024;
    if (this.moon.shadow.map) {
      this.moon.shadow.map.dispose();
      this.moon.shadow.map = null;
    }
    this.moon.shadow.mapSize.set(size, size);
  }

  buildLamps() {
    const W = this.W;
    this.lamps = W.lamps.map((l) => {
      const conf = LAMP_LIGHT[l.type] || LAMP_LIGHT.ceiling;
      const bulb = bulbMaterial(conf.color);
      const g = buildLamp(l.type, bulb);
      const y = l.type === 'street' ? l.y : l.type === 'lantern' || l.type === 'candles' ? l.y : l.y - 0.35;
      g.position.set(l.x, y, l.z);
      this.levels[l.lvl].add(g);
      this.addCullable(g, l.lvl, l.x, l.z, 2);
      const st = { lamp: l, bulb, conf, flickUntil: 0, onAt: 0, on: false };
      const fl = flickerFn(l.id * 1.7, l.flicker ? 1 : 0.15);
      const fire = fireFn(l.id);
      const src = {
        x: l.x,
        y: y - (l.type === 'lantern' || l.type === 'candles' ? -0.15 : 0.25),
        z: l.z,
        lvl: l.lvl,
        color: conf.color,
        intensity: conf.intensity,
        distance: conf.distance,
        priority: l.type === 'street' ? 0.3 : 0,
        active: () => st.on,
        factor: (t) => {
          let f = l.type === 'lantern' || l.type === 'candles' ? fire(t) : l.flicker ? fl(t) : 1;
          if (t < st.flickUntil) f *= Math.random() < 0.35 ? 0.05 : 0.6 + Math.random() * 0.4;
          if (t < st.onAt) f = Math.random() < 0.5 ? 0 : 0.5;
          return f;
        },
      };
      st.src = src;
      this.pool.add(src);
      return st;
    });
    // ateş/tank gibi ışıklı mobilyalar
    for (const p of W.props) {
      const def = PROPS[p.type];
      if (!def || !def.light || def.light === 'leds') continue;
      const color = def.light === 'tank' ? 0x3cff7a : 0xff7a2a;
      const fire = fireFn(p.id);
      this.pool.add({ x: p.cx, y: def.light === 'tank' ? 1.2 : 0.5, z: p.cz, lvl: p.lvl, color, intensity: def.light === 'tank' ? 2.2 : 4, distance: def.light === 'tank' ? 5 : 7, active: () => def.light !== 'tank' || this.power, factor: def.light === 'tank' ? () => 1 : fire });
    }
    this.refreshLamps();
  }

  lampOn(st) {
    const l = st.lamp;
    if (l.broken) return false;
    // çalışan bir jeneratörün binasındaki bütün lambalar yanar
    if (this.genBuildings?.size && l.room >= 0 && this.genBuildings.has(this.W.rooms[l.room]?.building)) return true;
    return l.powered ? this.power : l.lit;
  }

  refreshLamps() {
    for (const st of this.lamps) {
      st.on = this.lampOn(st);
      st.bulb.emissiveIntensity = st.on ? 2.4 : 0;
    }
  }

  buildMachines() {
    this.machineViews = this.W.machines.map((mc) => {
      if (mc.type === 'shrine') {
        const { group, parts } = buildMachine(mc);
        group.position.set(mc.x + 1, 0, mc.z + 0.5);
        this.levels[mc.lvl].add(group);
        return { mc, group, parts };
      }
      const { group, parts } = buildMachine(mc);
      const wm = wallMount(mc.x, mc.z, mc.face);
      group.position.set(wm.x, 0, wm.z);
      group.rotation.y = wm.rot;
      this.levels[mc.lvl].add(group);
      return { mc, group, parts, progress: 0, done: false, held: false, jammed: false };
    });
  }

  buildPortals() {
    this.portalViews = this.W.portals.map((p) => {
      const top = buildPortalEnd(p.kind, true, !!p.lock);
      const bot = buildPortalEnd(p.kind, false, !!p.lock);
      top.group.position.set(p.a.x + 0.5, 0, p.a.z + 0.5);
      bot.group.position.set(p.b.x + 0.5, 0, p.b.z + 0.5);
      // merdiven, duvara yaslı tarafa baksın
      for (const [end, g] of [[p.a, top.group], [p.b, bot.group]]) {
        const L = this.W.levels[end.lvl];
        const sides = [[0, 1, 0], [1, 0, Math.PI / 2], [0, -1, Math.PI], [-1, 0, -Math.PI / 2]];
        for (const [dx, dz, ry] of sides) if (L.get(end.x + dx, end.z + dz) === T.WALL) {
          g.rotation.y = ry + Math.PI;
          break;
        }
      }
      this.levels[p.a.lvl].add(top.group);
      this.levels[p.b.lvl].add(bot.group);
      return { p, top, bot, locked: !!p.lock };
    });
  }

  // ---------------- dinamik durum ----------------
  setDoor(id, open, lock, hidden, slam = false) {
    const dv = this.doors[id];
    if (!dv) return;
    dv.slam = slam;
    dv.setState(open, lock, hidden);
  }

  setPower(on) {
    this.power = on;
    const t = this.time;
    for (const st of this.lamps) {
      if (st.lamp.powered && on) st.onAt = t + Math.random() * 1.8;
    }
    this.refreshLamps();
    for (const mv of this.machineViews) this.updateMachineView(mv);
  }

  flicker(lampIds, dur) {
    const set = new Set(lampIds);
    for (const st of this.lamps) if (set.has(st.lamp.id)) st.flickUntil = this.time + dur;
  }

  setMachine(id, progress, done) {
    const mv = this.machineViews[id];
    if (!mv) return;
    mv.progress = progress;
    mv.done = done;
    this.updateMachineView(mv);
    if (mv.mc.type === 'generator' && done) {
      this.genBuildings ||= new Set();
      if (!this.genBuildings.has(mv.mc.building)) {
        this.genBuildings.add(mv.mc.building);
        for (const st of this.lamps) if (st.lamp.room >= 0 && this.W.rooms[st.lamp.room]?.building === mv.mc.building) st.onAt = this.time + Math.random() * 1.2;
        this.refreshLamps();
      }
    }
  }

  setLever(id, held, jammed) {
    const mv = this.machineViews[id];
    if (!mv) return;
    mv.held = held;
    if (jammed) mv.jammed = true;
    this.updateMachineView(mv);
  }

  updateMachineView(mv) {
    const { mc, parts } = mv;
    const green = (mat) => {
      mat.emissive.setHex(0x22ff55);
      mat.color.setHex(0x002200);
    };
    if (parts.slots) parts.slots.forEach((s, i) => (s.visible = i < mv.progress));
    if (mc.type === 'fusebox' && parts.led && (mv.done || this.power)) green(parts.led.material = parts.led.material.clone());
    if (mc.type === 'generator' && parts.led && mv.done) green(parts.led.material = parts.led.material.clone());
    if (mc.type === 'gate_mech' && parts.led && mv.done) green(parts.led.material = parts.led.material.clone());
    if (mc.type === 'lever') {
      mv.targetArm = mv.held || mv.jammed ? 0.9 : -0.6;
      if (parts.rope) parts.rope.visible = !!mv.jammed;
      if (this.power && parts.led) green(parts.led.material = parts.led.material.clone());
    }
    if (mc.type === 'shrine' && mv.banished) parts.glow.material.emissiveIntensity = 2;
  }

  setPortalLock(id, locked) {
    const pv = this.portalViews[id];
    if (!pv) return;
    pv.locked = locked;
    for (const end of [pv.top, pv.bot]) {
      if (end.parts.rope) end.parts.rope.visible = !locked;
      if (end.parts.chain) end.parts.chain.visible = locked;
      if (end.parts.lid) end.parts.lid.rotation.x = locked ? 0 : -1.9;
    }
  }

  banish() {
    for (const mv of this.machineViews) if (mv.mc.type === 'shrine') {
      mv.banished = true;
      this.updateMachineView(mv);
    }
  }

  // eşyalar
  addItem(it) {
    if (this.items.has(it.id)) this.removeItem(it.id);
    const g = new THREE.Group();
    const model = itemModel(it.type);
    model.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    g.add(model);
    g.position.set(it.x, it.y, it.z);
    g.rotation.y = it.rot || 0;
    const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glintTex, color: 0xfff2c8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
    glint.scale.set(0.18, 0.18, 1);
    glint.position.y = 0.08;
    g.add(glint);
    // temas gölgesi: eşyanın zemine/yüzeye oturduğunu belli eder (kontur yerine)
    const box = new THREE.Box3().setFromObject(model);
    const size = Math.max(0.12, Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 1.5);
    this.contactMat ||= new THREE.MeshBasicMaterial({ map: this.glintTex, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false });
    const shadow = new THREE.Mesh(this.contactGeo || (this.contactGeo = new THREE.PlaneGeometry(1, 1)), this.contactMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.004;
    shadow.scale.set(size, size, 1);
    shadow.renderOrder = -1;
    g.add(shadow);
    g.userData = { item: it, glint, phase: Math.random() * 6 };
    this.levels[it.lvl].add(g);
    this.items.set(it.id, g);
  }

  // flyTo verilirse eşya, toplayan oyuncuya doğru küçülerek uçar (toplama animasyonu) ve sonra kaybolur
  removeItem(id, flyTo = null) {
    const g = this.items.get(id);
    if (!g) return null;
    this.items.delete(id);
    if (flyTo && g.parent) {
      this.flying ||= [];
      this.flying.push({ g, t: 0, from: g.position.clone(), to: new THREE.Vector3(flyTo.x, flyTo.y, flyTo.z) });
      g.userData.glint.material.opacity = 0;
      return g;
    }
    g.parent?.remove(g);
    return g;
  }

  highlightItem(id) {
    this.hlItem = id;
  }

  updateFlying(dt) {
    if (!this.flying?.length) return;
    for (let k = this.flying.length - 1; k >= 0; k--) {
      const f = this.flying[k];
      f.t += dt / 0.32;
      const e = Math.min(1, f.t);
      const ease = e * e * (3 - 2 * e);
      f.g.position.lerpVectors(f.from, f.to, ease);
      f.g.position.y += Math.sin(e * Math.PI) * 0.25;
      f.g.scale.setScalar(Math.max(0.05, 1 - ease * 0.9));
      f.g.rotation.y += dt * 8;
      if (e >= 1) {
        f.g.parent?.remove(f.g);
        this.flying.splice(k, 1);
      }
    }
  }

  moveItem(id, x, y, z) {
    const g = this.items.get(id);
    if (!g) return;
    g.position.set(x, y, z);
    g.userData.item.x = x;
    g.userData.item.y = y;
    g.userData.item.z = z;
  }

  addLight(l) {
    if (this.dynLights.has(l.id)) return;
    const g = new THREE.Group();
    const model = itemModel(l.kind === 'glow' ? 'glowstick' : 'candle');
    g.add(model);
    if (l.kind === 'candle') {
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), new THREE.MeshStandardMaterial({ color: 0x401000, emissive: 0xffa040, emissiveIntensity: 4 }));
      flame.position.y = 0.125;
      flame.scale.y = 2;
      g.add(flame);
    }
    g.position.set(l.x, 0.02, l.z);
    g.rotation.y = l.id;
    this.levels[l.lvl].add(g);
    const fire = fireFn(l.id);
    const src = this.pool.add({ x: l.x, y: 0.35, z: l.z, lvl: l.lvl, color: l.kind === 'glow' ? 0x3dff6e : 0xff9a40, intensity: l.kind === 'glow' ? 3 : 2.5, distance: l.kind === 'glow' ? 8 : 6, priority: 1, active: () => true, factor: l.kind === 'glow' ? () => 1 : fire });
    this.dynLights.set(l.id, { g, src });
  }

  removeLight(id) {
    const d = this.dynLights.get(id);
    if (!d) return;
    d.g.parent?.remove(d.g);
    this.pool.remove(d.src);
    this.dynLights.delete(id);
  }

  addSensor(s) {
    const g = itemModel('sensor');
    g.position.set(s.x, 0.02, s.z);
    this.levels[s.lvl].add(g);
    this.sensors.set(s.id, g);
  }

  setEscapeOpen() {
    const esc = this.W.escape;
    const [x, z] = esc.tiles[Math.floor(esc.tiles.length / 2)];
    const flare = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff2a1a, emissiveIntensity: 5 }));
    flare.position.set(x + 0.5, 0.1, z + 0.5);
    this.levels[esc.lvl].add(flare);
    const fire = fireFn(9);
    this.pool.add({ x: x + 0.5, y: 0.4, z: z + 0.5, lvl: esc.lvl, color: 0xff2a1a, intensity: 6, distance: 16, priority: 3, active: () => true, factor: fire });
  }

  // ---------------- seviye ----------------
  setLevel(lvl) {
    this.lvl = lvl;
    this.levels[0].visible = lvl === 0;
    this.levels[1].visible = lvl === 1;
    this.sky.visible = lvl === 0;
    this.moon.intensity = lvl === 0 ? LIGHTING.moon : 0;
    this.moon.castShadow = lvl === 0;
    this.hemi.intensity = LIGHTING.hemi[lvl] ?? LIGHTING.hemi[1];
    this.scene.fog.color.setHex(LIGHTING.fog[lvl] ?? LIGHTING.fog[1]);
    this.scene.fog.density = lvl === 0 ? 0.025 : 0.05;
    this.scene.background.setHex(LIGHTING.bg[lvl] ?? LIGHTING.bg[1]);
    this.cullTimer = 0;
    this.trees.update(0, 0, true);
  }

  levelName() {
    return LEVEL_NAME[this.lvl];
  }

  // ---------------- kare güncellemesi ----------------
  update(dt, camera, flashlight) {
    this.time += dt;
    this.updateFlying(dt);
    const t = this.time;
    const cam = camera.position;
    const lvl = this.lvl;
    const ly = GAME.LEVEL_Y[lvl];
    const camX = cam.x;
    const camZ = cam.z;
    // kırpma
    this.cullTimer = (this.cullTimer || 0) - dt;
    if (this.cullTimer <= 0) {
      this.cullTimer = 0.2;
      const dd = settings.get('drawDistance') || 60;
      for (const c of this.chunkGroups) {
        if (c.lvl !== lvl) continue;
        const d = Math.hypot(c.x - camX, c.z - camZ);
        c.g.visible = d < dd + 14;
      }
      for (const c of this.cullables) {
        if (c.lvl !== lvl) continue;
        const d = Math.hypot(c.x - camX, c.z - camZ) - c.r;
        c.obj.visible = d < Math.min(dd, 48);
      }
      if (lvl === 0) this.trees.update(camX, camZ);
    }
    // ay ışığı oyuncuyu takip eder
    if (lvl === 0) {
      const md = this.sky.userData.moonDir;
      this.moon.position.set(camX + md.x * 60, md.y * 60, camZ + md.z * 60);
      this.moon.target.position.set(camX, 0, camZ);
      this.sky.position.set(camX, 0, camZ);
      this.wisps.userData.update(t, camX, camZ);
    }
    for (const dv of this.doors) if (dv.d.lvl === lvl) dv.update(dt);
    for (const mv of this.machineViews) {
      if (mv.mc.type === 'lever' && mv.parts.arm) {
        const tgt = mv.targetArm ?? -0.6;
        mv.parts.arm.rotation.x += (tgt - mv.parts.arm.rotation.x) * Math.min(1, dt * 6);
      }
    }
    // eşya parıltısı
    for (const g of this.items.values()) {
      const it = g.userData.item;
      if (it.lvl !== lvl) continue;
      const d = Math.hypot(it.x - camX, it.z - camZ);
      const glint = g.userData.glint;
      if (this.hlItem === g.userData.item.id) {
        // nişan alınan eşya: yumuşak, nefes alan bir parıltı (kontur yok)
        glint.material.opacity = 0.55 + 0.2 * Math.sin(t * 4);
        glint.scale.setScalar(0.26);
      } else {
        glint.material.opacity = d < 7 ? (0.25 + 0.25 * Math.sin(t * 2.5 + g.userData.phase)) * (1 - d / 7) : 0;
        glint.scale.setScalar(0.18);
      }
    }
    this.pool.update(dt, t, cam, lvl, ly);
    // toz
    const du = this.dust.material.uniforms;
    du.time.value = t;
    du.center.value.set(camX, 0, camZ);
    du.baseY.value = ly;
    if (flashlight) {
      du.lightOn.value = flashlight.visible && flashlight.intensity > 0 ? 1 : 0;
      flashlight.getWorldPosition(du.lightPos.value);
      const tp = new THREE.Vector3();
      flashlight.target.getWorldPosition(tp);
      du.lightDir.value.copy(tp).sub(du.lightPos.value).normalize();
    }
  }
}
