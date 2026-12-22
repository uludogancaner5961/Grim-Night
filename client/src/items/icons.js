// Envanter ikonları: her eşyanın gerçek 3D modeli küçük bir sahnede render edilip resme dönüştürülür.
import * as THREE from 'three';
import { ITEM_IDS } from '@grim/shared';
import { itemModel } from './itemModels.js';

const icons = new Map();

export async function buildIcons(onProgress) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  let r;
  try {
    r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  } catch {
    return;
  }
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.3;
  r.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x2a2018, 1.6));
  const key = new THREE.DirectionalLight(0xfff0d8, 3);
  key.position.set(2, 3, 2);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8fb0ff, 2);
  rim.position.set(-3, 1, -2);
  scene.add(rim);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
  let k = 0;
  for (const id of ITEM_IDS) {
    const m = itemModel(id);
    const pivot = new THREE.Group();
    pivot.add(m);
    scene.add(pivot);
    const box = new THREE.Box3().setFromObject(pivot);
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    m.position.sub(c);
    pivot.rotation.set(0.55, -0.7, 0);
    const rad = Math.max(s.x, s.y, s.z) * 0.62;
    cam.position.set(0, 0, rad / Math.tan((15 * Math.PI) / 180) + 0.02);
    cam.lookAt(0, 0, 0);
    cam.near = 0.001;
    cam.updateProjectionMatrix();
    r.render(scene, cam);
    icons.set(id, canvas.toDataURL('image/png'));
    scene.remove(pivot);
    if (++k % 6 === 0) {
      onProgress?.(k / ITEM_IDS.length);
      await new Promise((res) => setTimeout(res, 0));
    }
  }
  r.dispose();
  r.forceContextLoss?.();
}

export function icon(id) {
  return icons.get(id) || '';
}
