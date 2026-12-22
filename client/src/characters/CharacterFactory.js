// Karakter fabrikası: SDF heykelden iskeletli (SkinnedMesh) PBR model üretir. Yüzey ayrıntısı (deri kırışıkları,
// damarlar, kumaş dokusu) shader içinde prosedürel normal/roughness olarak eklenir. Opsiyonel GLB değiştirme desteği vardır.
import * as THREE from 'three';
import { sculpt, bindVertices } from './sdf.js';
import * as D from './designs.js';

const DETAIL_GLSL = /* glsl */ `
  float gnHash(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float gnNoise(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
    return mix(mix(mix(gnHash(i+vec3(0,0,0)),gnHash(i+vec3(1,0,0)),f.x),mix(gnHash(i+vec3(0,1,0)),gnHash(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(gnHash(i+vec3(0,0,1)),gnHash(i+vec3(1,0,1)),f.x),mix(gnHash(i+vec3(0,1,1)),gnHash(i+vec3(1,1,1)),f.x),f.y),f.z); }
  float gnFbm(vec3 p){ float s=0.0, a=0.5; for(int i=0;i<4;i++){ s+=a*gnNoise(p); p*=2.03; a*=0.5; } return s; }
`;

function detailMaterial(spec) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  const rough = new Array(8).fill(0.7);
  spec.rough.forEach((r, i) => (rough[i] = r));
  mat.userData.uniforms = {
    uRough: { value: rough },
    uBump: { value: spec.bump ?? 1 },
    uFreq: { value: spec.freq ?? 38 },
    uVeins: { value: spec.veins ?? 0 },
    uGlowRegion: { value: spec.glowRegion ?? -1 },
    uGlow: { value: spec.glow ?? 0 },
    uGlowColor: { value: new THREE.Color(spec.glowColor ?? 0xffffff) },
    uClothRegions: { value: spec.cloth ?? [-1, -1, -1, -1] },
    uDirt: { value: spec.dirt ?? 0.3 },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, mat.userData.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float region;\nvarying float vRegion;\nvarying vec3 vRest;\nvarying vec3 vBX; varying vec3 vBY; varying vec3 vBZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;\nvRegion = region;')
      .replace(
        '#include <defaultnormal_vertex>',
        `#include <defaultnormal_vertex>
        {
          vec3 bX = vec3(1.0,0.0,0.0); vec3 bY = vec3(0.0,1.0,0.0); vec3 bZ = vec3(0.0,0.0,1.0);
          #ifdef USE_SKINNING
          bX = (skinMatrix * vec4(bX,0.0)).xyz; bY = (skinMatrix * vec4(bY,0.0)).xyz; bZ = (skinMatrix * vec4(bZ,0.0)).xyz;
          #endif
          vBX = normalMatrix * bX; vBY = normalMatrix * bY; vBZ = normalMatrix * bZ;
        }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vRegion; varying vec3 vRest; varying vec3 vBX; varying vec3 vBY; varying vec3 vBZ;
        uniform float uRough[8]; uniform float uBump, uFreq, uVeins, uGlowRegion, uGlow, uDirt; uniform vec3 uGlowColor; uniform float uClothRegions[4];
        ${DETAIL_GLSL}
        bool isCloth(int r){ for(int i=0;i<4;i++){ if(int(uClothRegions[i]+0.5)==r) return true; } return false; }
        float detailH(vec3 p, int r){
          if (isCloth(r)) {
            float folds = gnNoise(vec3(p.x*12.0, p.y*26.0, p.z*12.0));
            float fine = gnNoise(p*uFreq*1.6);
            return folds*0.9 + fine*0.25;
          }
          float n = gnNoise(p*uFreq) * 0.6 + gnNoise(p*uFreq*2.1) * 0.3;
          float wr = gnNoise(p*uFreq*4.3);
          return n + wr*0.18;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          int rr = int(vRegion+0.5);
          float n = gnFbm(vRest*uFreq*0.5);
          diffuseColor.rgb *= 0.82 + 0.36*n;
          float dirt = smoothstep(0.55, 0.8, gnFbm(vRest*6.0 + 3.1));
          diffuseColor.rgb *= 1.0 - dirt*uDirt;
          if (uVeins > 0.0 && rr <= 1) {
            float v = abs(gnNoise(vRest*vec3(22.0, 7.0, 22.0)) - 0.5);
            float aaV = clamp(1.0 - length(fwidth(vRest)) * 40.0, 0.0, 1.0);
            float vein = smoothstep(0.03, 0.0, v) * uVeins * aaV;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22,0.12,0.18), vein*0.7);
          }
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness;
         { int rr = int(vRegion+0.5); float rv = 0.7; for(int i=0;i<8;i++){ if(i==rr) rv = uRough[i]; } roughnessFactor = rv * (0.85 + 0.3*gnNoise(vRest*60.0)); }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          int rr = int(vRegion+0.5);
          float e = 0.0025;
          float h0 = detailH(vRest, rr);
          vec3 g = vec3(detailH(vRest + vec3(e,0.0,0.0), rr) - h0, detailH(vRest + vec3(0.0,e,0.0), rr) - h0, detailH(vRest + vec3(0.0,0.0,e), rr) - h0) / e;
          vec3 gv = g.x * vBX + g.y * vBY + g.z * vBZ;
          gv -= dot(gv, normal) * normal;
          float aa = clamp(1.0 - length(fwidth(vRest)) * uFreq * 0.9, 0.0, 1.0);
          normal = normalize(normal - gv * uBump * 0.012 * aa);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (abs(vRegion - uGlowRegion) < 0.5) totalEmissiveRadiance += uGlowColor * uGlow;`,
      );
  };
  mat.customProgramCacheKey = () => 'grim-detail';
  return mat;
}

const DESIGNS = {
  human: (style) => ({ rig: D.HUMAN_RIG, prims: D.humanPrims(style), cell: 0.0115, spec: { rough: D.HUMAN_ROUGH, bump: 0.7, freq: 55, cloth: [1, 2, 6, 7], dirt: 0.25 } }),
  warden: () => ({ rig: D.WARDEN_RIG, prims: D.wardenPrims(), cell: 0.0125, spec: { rough: D.WARDEN_ROUGH, bump: 1.4, freq: 42, veins: 1, glowRegion: 5, glow: 3.5, glowColor: 0xffe8a0, dirt: 0.45 }, colors: D.WARDEN_COLORS }),
  crawler: () => ({ rig: D.CRAWLER_RIG, prims: D.crawlerPrims(), cell: 0.012, spec: { rough: D.CRAWLER_ROUGH, bump: 1.5, freq: 48, veins: 0.8, dirt: 0.5 }, colors: D.CRAWLER_COLORS }),
  mannequin: () => ({ rig: D.HUMAN_RIG, prims: D.mannequinPrims(), cell: 0.0115, spec: { rough: D.MANNEQUIN_ROUGH, bump: 0.35, freq: 30, cloth: [2, 3, 4, -1], dirt: 0.55 }, colors: D.MANNEQUIN_COLORS }),
  hollow: () => ({ rig: D.HOLLOW_RIG, prims: D.hollowPrims(), cell: 0.0135, spec: { rough: D.HOLLOW_ROUGH, bump: 1.2, freq: 30, glowRegion: 5, glow: 4, glowColor: 0xd8e4ff, dirt: 0 }, colors: D.HOLLOW_COLORS }),
};

const geoCache = new Map();

function buildGeometry(key, design) {
  if (geoCache.has(key)) return geoCache.get(key);
  const t0 = performance.now();
  const { positions, normals, indices } = sculpt(design.prims, { cell: design.cell });
  const boneIndex = {};
  design.rig.forEach(([name], i) => (boneIndex[name] = i));
  const { skinIndex, skinWeight, region } = bindVertices(design.prims, positions, boneIndex, { falloff: 0.028 });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  geo.setAttribute('region', new THREE.BufferAttribute(region, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  geo.userData.buildMs = performance.now() - t0;
  geoCache.set(key, geo);
  return geo;
}

function colorize(geo, palette) {
  const g = geo.clone();
  const region = g.attributes.region.array;
  const col = new Float32Array(region.length * 3);
  const c = new THREE.Color();
  for (let i = 0; i < region.length; i++) {
    c.setHex(palette[Math.round(region[i])] ?? 0xff00ff).convertSRGBToLinear();
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function buildSkeleton(rig) {
  const bones = [];
  const byName = {};
  for (const [name, parent, pos] of rig) {
    const b = new THREE.Bone();
    b.name = name;
    const pp = parent ? rig.find((r) => r[0] === parent)[2] : [0, 0, 0];
    b.position.set(pos[0] - pp[0], pos[1] - pp[1], pos[2] - pp[2]);
    b.userData.rest = b.position.clone();
    if (parent) byName[parent].add(b);
    bones.push(b);
    byName[name] = b;
  }
  return { bones, byName, skeleton: new THREE.Skeleton(bones) };
}

// Ek parçalar: dişler, parlayan gözler, kumaş paçavralar
function addExtras(type, byName) {
  if (type === 'warden') {
    const toothMat = new THREE.MeshStandardMaterial({ color: 0xd8cfb0, roughness: 0.35 });
    const jaw = byName.jaw;
    const jp = D.WARDEN_RIG.find((r) => r[0] === 'jaw')[2];
    for (const [x, y, z, len, dir] of D.WARDEN_TEETH) {
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.0045, len, 5), toothMat);
      t.position.set(x - jp[0], y - jp[1] + (dir * len) / 2 * 0.6, z - jp[2]);
      t.rotation.x = dir > 0 ? 0 : Math.PI;
      jaw.add(t);
    }
    // bel paçavraları
    const rag = new THREE.MeshStandardMaterial({ color: 0x2a2620, roughness: 1, side: THREE.DoubleSide });
    const hp = D.WARDEN_RIG[0][2];
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      const geo = new THREE.PlaneGeometry(0.09 + (k % 3) * 0.02, 0.35 + (k % 4) * 0.12, 2, 6);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getY(i) * 12 + k) * 0.015);
      geo.translate(0, -geo.parameters.height / 2, 0);
      const m = new THREE.Mesh(geo, rag);
      m.position.set(Math.sin(a) * 0.155, 1.4 - hp[1], Math.cos(a) * 0.105);
      m.rotation.y = a;
      m.rotation.x = 0.12;
      byName.hips.add(m);
    }
  }
  if (type === 'crawler') {
    const toothMat = new THREE.MeshStandardMaterial({ color: 0xcfc4a0, roughness: 0.3 });
    const head = byName.head;
    const hp = D.CRAWLER_RIG.find((r) => r[0] === 'head')[2];
    for (let k = 0; k < 10; k++) {
      for (const s of [-1, 1]) {
        const t = new THREE.Mesh(new THREE.ConeGeometry(0.005, 0.03, 4), toothMat);
        t.position.set(s * 0.02 - hp[0], 0.49 + k * 0.017 - hp[1], 0.94 - hp[2]);
        t.rotation.z = (s * Math.PI) / 2;
        head.add(t);
      }
    }
  }
  if (type === 'hollow') {
    // ayaklarda süzülen duman
    const n = 60;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 0.6;
      pos[i * 3 + 1] = Math.random() * 0.9;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    const smoke = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x050507, size: 0.45, map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.5, depthWrite: false }));
    smoke.name = 'smoke';
    smoke.position.y = -1.6;
    byName.hips.add(smoke);
  }
}

// GLB değiştirme: client/public/models/<tür>.glb varsa yüklenir (bkz. public/models/README.md)
const glbOverrides = new Map();
export async function loadOverrides(list) {
  if (!list || !list.length) return;
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  for (const entry of list) {
    try {
      const gltf = await loader.loadAsync('/models/' + entry.file);
      glbOverrides.set(entry.type, { gltf, entry });
    } catch (e) {
      console.warn('GLB yüklenemedi', entry.file, e);
    }
  }
}

export function hasOverride(type) {
  return glbOverrides.has(type);
}

// type: 'human' | 'warden' | 'crawler' | 'mannequin' | 'hollow'; skin: insan görünüm indeksi
export function createCharacter(type, skin = 0) {
  const ov = glbOverrides.get(type);
  if (ov) {
    const scene = ov.gltf.scene.clone(true);
    scene.scale.setScalar(ov.entry.scale || 1);
    return { root: scene, bones: {}, type, glb: ov.gltf, mixer: new THREE.AnimationMixer(scene) };
  }
  const skinDef = type === 'human' ? D.HUMAN_SKINS[skin % D.HUMAN_SKINS.length] : null;
  const design = type === 'human' ? DESIGNS.human(skinDef.hair) : DESIGNS[type]();
  const key = type === 'human' ? 'human:' + skinDef.hair : type;
  const base = buildGeometry(key, design);
  const geo = colorize(base, skinDef ? skinDef.colors : design.colors);
  const mat = detailMaterial(design.spec);
  const { bones, byName, skeleton } = buildSkeleton(design.rig);
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(bones[0]);
  mesh.bind(skeleton);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  addExtras(type, byName);
  const root = new THREE.Group();
  root.add(mesh);
  return { root, mesh, bones: byName, skeleton, type, skin };
}

export async function prebuildAll(onProgress = () => {}) {
  const jobs = [
    ['human:0', () => buildGeometry('human:0', DESIGNS.human(0))],
    ['human:1', () => buildGeometry('human:1', DESIGNS.human(1))],
    ['human:2', () => buildGeometry('human:2', DESIGNS.human(2))],
    ['human:3', () => buildGeometry('human:3', DESIGNS.human(3))],
    ['warden', () => buildGeometry('warden', DESIGNS.warden())],
    ['crawler', () => buildGeometry('crawler', DESIGNS.crawler())],
    ['mannequin', () => buildGeometry('mannequin', DESIGNS.mannequin())],
    ['hollow', () => buildGeometry('hollow', DESIGNS.hollow())],
  ];
  let k = 0;
  for (const [name, fn] of jobs) {
    if (!glbOverrides.has(name.split(':')[0])) fn();
    onProgress(++k / jobs.length, name);
    await new Promise((r) => setTimeout(r, 0));
  }
}

// Birinci şahıs el (statik mesh, feneri kavrar)
let handGeo = null;
export function createFPHand(skin = 0) {
  if (!handGeo) {
    const prims = D.fpHandPrims();
    const { positions, normals, indices } = sculpt(prims, { cell: 0.0045 });
    const { region } = bindVertices(prims, positions, { hand: 0 });
    handGeo = new THREE.BufferGeometry();
    handGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    handGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    handGeo.setAttribute('region', new THREE.BufferAttribute(region, 1));
    handGeo.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  const skinDef = D.HUMAN_SKINS[skin % D.HUMAN_SKINS.length];
  const geo = colorize(handGeo, skinDef.colors);
  const mat = detailMaterial({ rough: D.HUMAN_ROUGH, bump: 0.5, freq: 140, cloth: [1, -1, -1, -1], dirt: 0.2 });
  const mesh = new THREE.Mesh(geo, mat);
  return mesh;
}
