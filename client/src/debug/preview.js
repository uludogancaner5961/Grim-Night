// Geliştirici önizlemesi: ?preview=world|models ile dünyayı/modelleri tek başına render eder (görsel kalite kontrolü için).
import * as THREE from 'three';
import { generateWorld, GAME } from '@grim/shared';
import { WorldView } from '../world/WorldView.js';
import { setTextureSize } from '../world/textures.js';

export async function runPreview(renderer, params) {
  if (params.get('preview') === 'models') return runModels(renderer, params);
  const seed = Number(params.get('seed') || 12345);
  const diff = params.get('diff') || 'normal';
  setTextureSize(Number(params.get('tex') || 256));
  const W = generateWorld(seed, diff);
  const view = new WorldView(W);
  const lvl = Number(params.get('lvl') || 0);
  view.setLevel(lvl);
  view.setPower(params.get('power') === '1');
  for (const it of W.items) view.addItem(it);
  const cam = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 400);
  let x;
  let z;
  const target = params.get('at');
  if (target === 'spawn') {
    x = W.spawn.x;
    z = W.spawn.z;
  } else if (target && target.startsWith('b:')) {
    const kind = target.slice(2);
    const b = W.buildings.find((bb) => bb.kind === kind);
    const room = W.rooms[b.rooms[Number(params.get('room') || 0)]];
    x = (room.x0 + room.x1 + 1) / 2;
    z = (room.z0 + room.z1 + 1) / 2;
  } else if (target === 'outside') {
    const b = W.buildings.find((bb) => bb.kind === (params.get('kind') || 'mansion'));
    const d = W.doors[b.entrances[0]];
    x = d.outside[0] + 0.5 + (d.side === 'E' ? 8 : d.side === 'W' ? -8 : 0);
    z = d.outside[1] + 0.5 + (d.side === 'S' ? 8 : d.side === 'N' ? -8 : 0);
  } else {
    x = Number(params.get('x') || W.spawn.x);
    z = Number(params.get('z') || W.spawn.z);
  }
  const y = Number(params.get('y') || 1.65);
  cam.position.set(x, GAME.LEVEL_Y[lvl] + y, z);
  const yaw = Number(params.get('yaw') || 0);
  const pitch = Number(params.get('pitch') || -0.05);
  cam.rotation.order = 'YXZ';
  cam.rotation.set(pitch, yaw, 0);
  if (params.get('look') === 'building') {
    const b = W.buildings.find((bb) => bb.kind === (params.get('kind') || 'mansion'));
    cam.lookAt(b.x + b.w / 2, 2, b.z + b.h / 2);
  }
  // fener
  const fl = new THREE.SpotLight(0xfff0d8, params.get('fl') === '0' ? 0 : 140, 32, 0.55, 0.6, 1.5);
  fl.castShadow = true;
  fl.shadow.mapSize.set(1024, 1024);
  cam.add(fl);
  fl.position.set(0.2, -0.2, 0);
  fl.target.position.set(0, -0.3, -5);
  cam.add(fl.target);
  view.scene.add(cam);
  if (params.get('bright') === '1') {
    view.hemi.intensity = 2.2;
    view.scene.fog.density = 0.008;
  }
  renderer.setView(view.scene, cam);
  view.update(0.016, cam, fl);
  view.update(0.3, cam, fl);
  window.__preview = { W, view, cam };
  const frames = Number(params.get('frames') || 2);
  for (let k = 0; k < frames; k++) {
    view.update(0.05, cam, fl);
    renderer.renderOnce(0.05);
  }
  document.title = 'PREVIEW_READY';
}

async function runModels(renderer, params) {
  const { createCharacter, prebuildAll } = await import('../characters/CharacterFactory.js');
  const { animatorFor } = await import('../characters/Animator.js');
  const t0 = performance.now();
  await prebuildAll();
  const ms = performance.now() - t0;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0d12);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const which = (params.get('which') || 'human,warden,crawler,mannequin,hollow').split(',');
  const list = [];
  which.forEach((w, i) => {
    const [type, skin] = w.split(':');
    const ch = createCharacter(type, Number(skin || 0));
    ch.root.position.set((i - (which.length - 1) / 2) * 1.6, 0, 0);
    ch.root.rotation.y = Number(params.get('ry') || 0.35);
    scene.add(ch.root);
    const an = animatorFor(ch);
    if (params.get('nodetail') === '1' && ch.mesh) { ch.mesh.material.userData.uniforms.uBump.value = 0; }
    list.push({ ch, an });
  });
  const key = new THREE.SpotLight(0xfff2e0, 260, 30, 0.6, 0.5, 1.5);
  key.position.set(3, 5, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8aa6ff, 1.2);
  rim.position.set(-4, 3, -5);
  scene.add(rim);
  scene.add(new THREE.HemisphereLight(0x5a6478, 0x111111, params.get('dark') === '1' ? 0.05 : 0.9));
  const cam = new THREE.PerspectiveCamera(Number(params.get('fov') || 40), innerWidth / innerHeight, 0.05, 100);
  const cy = Number(params.get('cy') || 1.3);
  cam.position.set(Number(params.get('cx') || 0), cy, Number(params.get('cz') || 7.5));
  cam.lookAt(Number(params.get('lx') || cam.position.x), Number(params.get('ly') || 1.1), 0);
  renderer.setView(scene, cam);
  const anim = params.get('anim') || 'walk';
  for (let k = 0; k < 8; k++) {
    for (const { ch, an } of list) an.update(0.08, { speed: anim === 'idle' ? 0 : anim === 'run' ? 5 : 1.6, running: anim === 'run', anim, flashlight: params.get('fl') === '1', crouch: anim === 'crouch', frozen: anim === 'frozen', pose: 1 });
    renderer.renderOnce(0.016);
  }
  const verts = list.map(({ ch }) => (ch.mesh ? ch.mesh.geometry.attributes.position.count : 0));
  console.log('MODELS built in', Math.round(ms), 'ms verts', verts.join(','));
  document.title = 'PREVIEW_READY';
}
