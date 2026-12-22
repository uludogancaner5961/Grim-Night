// Lobi sahnesi: eski bir bodrumda yay şeklinde dizilmiş 8 kaide; oyuncuların 3D karakter modelleri, sallanan
// ampul, hazır olanların altında turkuaz ışık halkası, hareketli toz ve sis.
import * as THREE from 'three';
import { makeMat } from '../world/textures.js';
import { createCharacter } from '../characters/CharacterFactory.js';
import { animatorFor } from '../characters/Animator.js';
import { buildLamp, bulbMaterial } from '../world/fixtures.js';
import { buildDust, buildFogWisps } from '../world/sky.js';
import { flickerFn } from '../world/lights.js';

export class LobbyScene {
  constructor() {
    const s = (this.scene = new THREE.Scene());
    s.background = new THREE.Color(0x030408);
    s.fog = new THREE.FogExp2(0x05070c, 0.045);
    this.camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 100);
    this.camera.position.set(0, 2.1, 7.4);
    this.camera.lookAt(0, 1.0, 0);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), makeMat('woodFloor', 43, {}));
    for (const k of ['map', 'normalMap', 'roughnessMap']) floor.material[k].repeat.set(10, 10);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    s.add(floor);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 10), makeMat('wallpaper', 56, {}));
    for (const k of ['map', 'normalMap', 'roughnessMap']) wall.material[k].repeat.set(10, 2.5);
    wall.position.set(0, 5, -5);
    wall.receiveShadow = true;
    s.add(wall);
    this.pedestals = [];
    this.slots = [];
    const pedMat = makeMat('rock', 52, {});
    for (let i = 0; i < 8; i++) {
      const a = ((i - 3.5) / 3.5) * 0.85;
      const x = Math.sin(a) * 5.2;
      const z = -Math.cos(a) * 3.2 + 1.2;
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.22, 24), pedMat);
      ped.position.set(x, 0.11, z);
      ped.receiveShadow = true;
      ped.castShadow = true;
      s.add(ped);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.72, 40), new THREE.MeshBasicMaterial({ color: 0x6fc3c9, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.015, z);
      s.add(ring);
      this.slots.push({ x, z, ry: -a * 0.8, ring, ch: null, an: null, skin: -1, id: null, appear: 0 });
    }
    // sallanan ampul
    const bulb = bulbMaterial(0xffc27a);
    bulb.emissiveIntensity = 2.5;
    this.lamp = buildLamp('bulb', bulb);
    this.lampPivot = new THREE.Group();
    this.lampPivot.position.set(0, 5, 0.5);
    this.lamp.position.set(0, -1.6, 0);
    this.lampPivot.add(this.lamp);
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 1.5, 4), new THREE.MeshBasicMaterial({ color: 0x111111 }));
    wire.position.y = -0.8;
    this.lampPivot.add(wire);
    s.add(this.lampPivot);
    this.light = new THREE.SpotLight(0xffc27a, 70, 16, 1.1, 0.7, 1.6);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(1024, 1024);
    this.lamp.add(this.light);
    this.light.position.set(0, -0.05, 0);
    this.lightTarget = new THREE.Object3D();
    this.lightTarget.position.set(0, -5, 0);
    this.lamp.add(this.lightTarget);
    this.light.target = this.lightTarget;
    s.add(new THREE.HemisphereLight(0x2a3a58, 0x0a0806, 0.45));
    const rim = new THREE.DirectionalLight(0x6a88d8, 1.1);
    rim.position.set(-4, 3, -6);
    s.add(rim);
    // karakterlerin yüzlerini okunur kılan, kameranın yanından gelen zayıf sıcak ana ışık (gölgesiz)
    const key = new THREE.SpotLight(0xffd6a0, 38, 18, 0.55, 0.85, 1.2);
    key.position.set(2.2, 3.2, 6.2);
    key.target.position.set(0, 0.9, -1.4);
    s.add(key, key.target);
    this.flick = flickerFn(5, 0.4);
    this.dust = buildDust(200);
    this.dust.material.uniforms.lightOn.value = 1;
    s.add(this.dust);
    this.wisps = buildFogWisps(10);
    s.add(this.wisps);
    this.t = 0;
  }

  // players: [{id, skin, ready, connected}]
  setPlayers(players) {
    const order = [3, 4, 2, 5, 1, 6, 0, 7];
    for (let k = 0; k < 8; k++) {
      const sl = this.slots[order[k]];
      const p = players[k];
      if (!p) {
        if (sl.ch) this.scene.remove(sl.ch.root);
        sl.ch = null;
        sl.id = null;
        sl.ring.material.opacity = 0;
        continue;
      }
      if (sl.id !== p.id || sl.skin !== p.skin) {
        if (sl.ch) this.scene.remove(sl.ch.root);
        sl.ch = createCharacter('human', p.skin);
        sl.an = animatorFor(sl.ch);
        sl.ch.root.position.set(sl.x, 0.22, sl.z);
        sl.ch.root.rotation.y = sl.ry;
        this.scene.add(sl.ch.root);
        sl.id = p.id;
        sl.skin = p.skin;
        sl.appear = 0;
      }
      sl.ready = p.ready || p.host;
      sl.dc = !p.connected;
    }
  }

  update(dt) {
    this.t += dt;
    const t = this.t;
    this.lampPivot.rotation.z = Math.sin(t * 0.9) * 0.08;
    this.lampPivot.rotation.x = Math.sin(t * 0.6) * 0.05;
    this.light.intensity = 70 * this.flick(t);
    for (const sl of this.slots) {
      if (!sl.ch) continue;
      sl.appear = Math.min(1, sl.appear + dt * 1.5);
      sl.ch.root.scale.setScalar(0.7 + sl.appear * 0.3);
      sl.ch.root.position.y = 0.22 - (1 - sl.appear) * 0.4;
      sl.an.update(dt, { speed: 0, flashlight: !!sl.ready, pitch: -0.1 });
      sl.ch.root.visible = !sl.dc || Math.sin(t * 6) > 0;
      sl.ring.material.opacity += ((sl.ready ? 0.65 : 0.08) - sl.ring.material.opacity) * Math.min(1, dt * 4);
    }
    const du = this.dust.material.uniforms;
    du.time.value = t;
    this.lamp.getWorldPosition(du.lightPos.value);
    du.lightDir.value.set(0, -1, 0);
    du.center.value.set(0, 0, 0);
    this.wisps.userData.update(t, 0, 0);
    this.camera.position.x = Math.sin(t * 0.08) * 0.3;
    this.camera.lookAt(0, 1.0, 0);
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }
}
