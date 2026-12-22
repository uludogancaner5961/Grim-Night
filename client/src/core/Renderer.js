// WebGL render yöneticisi: çözünürlük ölçeği, gölge kalitesi, FPS sınırı ve post-processing.
import * as THREE from 'three';
import { settings } from './Settings.js';
import { PostFX } from './PostFX.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.r.outputColorSpace = THREE.SRGBColorSpace;
    this.r.toneMapping = THREE.ACESFilmicToneMapping;
    this.r.toneMappingExposure = 1.45;
    this.r.shadowMap.type = THREE.PCFShadowMap;
    this.fx = new PostFX(this.r);
    this.scene = null;
    this.camera = null;
    this.onFrame = null;
    this.last = performance.now();
    this.acc = 0;
    this.fps = 0;
    this.fpsFrames = 0;
    this.fpsT = 0;
    this.running = false;
    this.applySettings();
    settings.on(() => this.applySettings());
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  applySettings() {
    // Parlaklık ayarı (Ayarlar > Görüntü): pozlamayı ölçekler
    this.r.toneMappingExposure = 1.45 * (Number(settings.get('brightness')) || 1);
    const sh = settings.get('shadows');
    this.r.shadowMap.enabled = sh !== 'off';
    this.r.shadowMap.needsUpdate = true;
    this.fx.configure({
      bloom: settings.get('bloom'),
      motionBlur: settings.get('motionBlur'),
      effects: settings.get('effects'),
    });
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, 2) * (settings.get('renderScale') || 1);
    this.r.setPixelRatio(pr);
    this.r.setSize(w, h, false);
    this.fx.setSize(w, h, pr);
    if (this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    const oc = this.fx.overlayPass?.camera;
    if (oc && oc.isPerspectiveCamera) {
      oc.aspect = w / h;
      oc.updateProjectionMatrix();
    }
  }

  setView(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.fx.setScene(scene, camera);
    this.resize();
  }

  start() {
    if (this.running) return;
    this.running = true;
    const loop = (now) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      const cap = settings.get('fpsCap') || 0;
      const elapsed = now - this.last;
      if (cap > 0 && elapsed < 1000 / cap - 1.5) return;
      this.last = now;
      const dt = Math.min(0.1, elapsed / 1000);
      this.fpsFrames++;
      this.fpsT += elapsed;
      if (this.fpsT >= 500) {
        this.fps = Math.round((this.fpsFrames * 1000) / this.fpsT);
        this.fpsFrames = 0;
        this.fpsT = 0;
      }
      if (this.onFrame) this.onFrame(dt, now / 1000);
      if (this.scene && this.camera) this.fx.render(dt);
    };
    requestAnimationFrame(loop);
  }

  // Tek kare (testler / ekran görüntüsü için)
  renderOnce(dt = 1 / 60) {
    if (this.onFrame) this.onFrame(dt, performance.now() / 1000);
    if (this.scene && this.camera) this.fx.render(dt);
  }

  stop() {
    this.running = false;
  }
}
