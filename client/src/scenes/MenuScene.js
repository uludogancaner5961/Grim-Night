// Ana menü için sinematik 3D arka plan: sisli orman, uzakta ışığı yanan malikâne silueti, ağaçların arasında
// belirip kaybolan yaratık silueti, titreyen fener, fare hareketine duyarlı paralaks.
import * as THREE from 'three';
import { RNG } from '@grim/shared';
import { buildSky, buildFogWisps, buildDust } from '../world/sky.js';
import { makeForest } from '../world/trees.js';
import { makeMat } from '../world/textures.js';
import { createCharacter } from '../characters/CharacterFactory.js';
import { animatorFor } from '../characters/Animator.js';
import { buildLamp, bulbMaterial } from '../world/fixtures.js';
import { flickerFn } from '../world/lights.js';

export class MenuScene {
  constructor() {
    const s = (this.scene = new THREE.Scene());
    s.background = new THREE.Color(0x0c1320);
    s.fog = new THREE.FogExp2(0x111a2a, 0.026);
    this.camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.05, 500);
    this.camera.position.set(0, 1.6, 6);
    this.sky = buildSky();
    s.add(this.sky);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200, 1, 1), makeMat('grass', 41, {}));
    ground.material.map.repeat.set(60, 60);
    ground.material.normalMap.repeat.set(60, 60);
    ground.material.roughnessMap.repeat.set(60, 60);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    s.add(ground);
    const path = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 60), makeMat('dirt', 42, {}, [70, 56, 42]));
    path.rotation.x = -Math.PI / 2;
    path.position.set(0.4, 0.01, -22);
    path.receiveShadow = true;
    s.add(path);
    s.add(makeForest(new RNG(77), 260, 4, 60, (x, z) => Math.abs(x - 0.4) > 3.2 || z > 4));
    // malikâne silueti
    const mansion = new THREE.Group();
    const wallMat = makeMat('brick', 62, { color: 0x555560 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(22, 9, 10), wallMat);
    body.position.y = 4.5;
    mansion.add(body);
    const roofShape = new THREE.Shape([new THREE.Vector2(-6, 0), new THREE.Vector2(6, 0), new THREE.Vector2(0, 6)]);
    const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(roofShape, { depth: 23, bevelEnabled: false }), makeMat('roofTiles', 69, {}));
    roof.rotation.y = Math.PI / 2;
    roof.position.set(-11.5, 9, 0);
    mansion.add(roof);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 15, 12), wallMat);
    tower.position.set(8, 7.5, 3);
    mansion.add(tower);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.8, 6, 12), makeMat('roofTiles', 69, {}));
    spire.position.set(8, 18, 3);
    mansion.add(spire);
    const winMat = new THREE.MeshStandardMaterial({ color: 0x100800, emissive: 0xffa040, emissiveIntensity: 2.2 });
    this.window = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2), winMat);
    this.window.position.set(-3, 5.5, 5.02);
    mansion.add(this.window);
    for (const [x, y] of [[-7, 5.5], [3, 5.5], [-3, 1.8], [8, 11]]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2), new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.2 }));
      w.position.set(x, y, x === 8 ? 5.25 : 5.01);
      mansion.add(w);
    }
    mansion.position.set(2, 0, -52);
    s.add(mansion);
    this.winLight = new THREE.PointLight(0xffa040, 30, 16, 2);
    this.winLight.position.set(-1, 5.5, -45.5);
    s.add(this.winLight);
    // ay ışığı
    const moon = new THREE.DirectionalLight(0x8aa0d8, 0.9);
    moon.position.set(-30, 40, -20);
    moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024);
    moon.shadow.camera.left = -25;
    moon.shadow.camera.right = 25;
    moon.shadow.camera.top = 25;
    moon.shadow.camera.bottom = -25;
    s.add(moon);
    s.add(new THREE.HemisphereLight(0x3a4c70, 0x0a0806, 0.55));
    // ön plandaki fener
    const bulb = bulbMaterial(0xff9a40);
    bulb.emissiveIntensity = 2.6;
    const lantern = buildLamp('lantern', bulb);
    lantern.scale.setScalar(2.2);
    lantern.position.set(2.3, 0, 2.2);
    s.add(lantern);
    this.lanternLight = new THREE.PointLight(0xff9a40, 6, 9, 2);
    this.lanternLight.position.set(2.3, 0.4, 2.2);
    this.lanternLight.castShadow = true;
    s.add(this.lanternLight);
    this.flick = flickerFn(3, 0.6);
    // ağaçların arasındaki yaratık
    this.creature = createCharacter('warden');
    this.creatureAn = animatorFor(this.creature);
    this.creature.root.position.set(4.5, 0, -14);
    this.creature.root.rotation.y = 0.35;
    s.add(this.creature.root);
    this.creatureT = 0;
    this.wisps = buildFogWisps(26);
    s.add(this.wisps);
    this.dust = buildDust(160);
    this.t = 0;
    this.mx = 0;
    this.my = 0;
    this.onMove = (e) => {
      this.mx = (e.clientX / innerWidth) * 2 - 1;
      this.my = (e.clientY / innerHeight) * 2 - 1;
    };
    window.addEventListener('mousemove', this.onMove);
  }

  update(dt) {
    this.t += dt;
    const t = this.t;
    // yavaş kamera kayması + paralaks
    const cx = Math.sin(t * 0.05) * 0.8 + this.mx * 0.6;
    const cy = 1.6 + Math.sin(t * 0.07) * 0.1 - this.my * 0.25;
    this.camera.position.x += (cx - this.camera.position.x) * Math.min(1, dt * 1.5);
    this.camera.position.y += (cy - this.camera.position.y) * Math.min(1, dt * 1.5);
    this.camera.lookAt(this.mx * 2 + 2.5, 2.4 - this.my * 0.6, -30);
    this.lanternLight.intensity = 6 * this.flick(t);
    this.winLight.intensity = 30 * (0.85 + Math.sin(t * 3) * 0.05 + (Math.sin(t * 0.9) > 0.97 ? -0.6 : 0));
    // yaratık: 20 sn'de bir ağaçların arasından görünüp kaybolur
    this.creatureT += dt;
    const cyc = this.creatureT % 22;
    const vis = cyc > 9 && cyc < 15;
    this.creature.root.visible = vis;
    if (vis) {
      this.creature.root.position.x = 4.5 + (cyc - 9) * 0.3;
      this.creatureAn.update(dt, { anim: cyc > 13.5 ? 'look' : 'sneak', speed: 0.6 });
    }
    this.wisps.userData.update(t, 0, -10);
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    window.removeEventListener('mousemove', this.onMove);
  }
}
