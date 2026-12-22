// Post-processing zinciri: bloom, hareket bulanıklığı (açılıp kapanabilir), korku efektleri (vinyet, grenlilik,
// kromatik sapma, hasar nabzı, korku bozulması) ve son çıktı.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const GrimShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    grain: { value: 0.06 },
    vignette: { value: 0.95 },
    chroma: { value: 0.0015 },
    damage: { value: 0 },
    fear: { value: 0 },
    desat: { value: 0.18 },
    flash: { value: 0 },
    blackout: { value: 0 },
    glitch: { value: 0 },
    dead: { value: 0 },
    resolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time, grain, vignette, chroma, damage, fear, desat, flash, blackout, glitch, dead;
    uniform vec2 resolution;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float r2 = dot(c,c);
      // korku: hafif dalgalanma
      uv += c * fear * 0.012 * sin(time*7.0 + r2*30.0);
      // jumpscare bozulması: yatay yırtılma bantları
      if (glitch > 0.001) {
        float fr = floor(time * 30.0);
        float band = floor(uv.y * 22.0) + fr * 7.0;
        float n = hash(vec2(band, fr));
        uv.x += (n - 0.5) * 0.14 * glitch * step(1.0 - glitch * 0.55, n);
      }
      float ca = chroma * (1.0 + fear * 3.0 + damage * 4.0) * (0.4 + r2 * 3.0) + glitch * 0.012;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ca).b;
      float l = dot(col, vec3(0.299,0.587,0.114));
      col = mix(col, vec3(l), min(1.0, desat + fear*0.25 + dead*0.7));
      // ölüm/seyirci: soğuk, kansız, hafif kırmızımsı ton
      col *= mix(vec3(1.0), vec3(1.06, 0.88, 0.88), dead);
      col *= 1.0 - dead * 0.18;
      // soğuk gölgeler
      col *= mix(vec3(0.92,0.97,1.08), vec3(1.0), smoothstep(0.0, 0.35, l));
      // vinyet
      float v = smoothstep(0.85, 0.15, r2 * vignette * (1.0 + damage*0.8 + fear*0.5));
      col *= mix(0.25, 1.0, v);
      // hasar: kırmızı kenar nabzı
      col = mix(col, vec3(0.45,0.0,0.02), damage * smoothstep(0.08, 0.5, r2) * (0.75 + 0.25*sin(time*9.0)));
      // grenlilik
      // Film greni: parlaklıkla orantılı (çarpımsal) eklenir. Sabit miktarda eklense sonraki ton eşleme ve sRGB
      // dönüşümü karanlık bölgelerde onu katlarca büyütür ve ekran kumlanır.
      float g = hash(floor(uv * resolution) + fract(time * 61.0) * 97.0) - 0.5;
      col *= 1.0 + g * grain * (1.0 + fear * 0.6);
      col += flash;
      col *= 1.0 - blackout;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class PostFX {
  constructor(renderer) {
    this.renderer = renderer;
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.6, 0.82);
    this.after = new AfterimagePass(0.72);
    this.grim = new ShaderPass(GrimShader);
    this.output = new OutputPass();
    this.composer.addPass(this.renderPass);
    // Birinci şahıs eller ve eşyalar ayrı bir katmanda çizilir: derinlik temizlenir (duvarlara/nesnelere
    // girmez) ve kendi sabit görüş açılı kamerası vardır (dünya kamerasının görüş açısından etkilenmez).
    this.overlayPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.overlayPass.clear = false;
    this.overlayPass.clearDepth = true;
    this.overlayPass.enabled = false;
    this.composer.addPass(this.overlayPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.after);
    this.composer.addPass(this.grim);
    this.composer.addPass(this.output);
    this.state = { damage: 0, fear: 0, flash: 0, blackout: 0, glitch: 0, dead: 0 };
    this.enabled = true;
  }

  configure({ bloom, motionBlur, effects }) {
    this.bloom.enabled = !!bloom;
    this.after.enabled = !!motionBlur;
    const lvl = { low: 0, medium: 1, high: 2, ultra: 3 }[effects] ?? 1;
    this.grim.uniforms.grain.value = [0.06, 0.09, 0.11, 0.12][lvl];
    this.grim.uniforms.chroma.value = [0, 0.001, 0.0016, 0.002][lvl];
    this.bloom.strength = [0.35, 0.5, 0.55, 0.62][lvl];
  }

  setScene(scene, camera) {
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
  }

  setOverlay(scene, camera) {
    this.overlayPass.scene = scene || new THREE.Scene();
    this.overlayPass.camera = camera || new THREE.PerspectiveCamera();
    this.overlayPass.enabled = !!scene;
  }

  setSize(w, h, pr) {
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.grim.uniforms.resolution.value.set(w * pr, h * pr);
    this.bloom.resolution.set(w * pr * 0.5, h * pr * 0.5);
  }

  render(dt) {
    const u = this.grim.uniforms;
    u.time.value += dt;
    u.damage.value = this.state.damage;
    u.fear.value = this.state.fear;
    u.flash.value = this.state.flash;
    u.blackout.value = this.state.blackout;
    u.glitch.value = this.state.glitch;
    u.dead.value = this.state.dead;
    this.state.glitch = Math.max(0, this.state.glitch - dt * 2.2);
    this.state.damage = Math.max(0, this.state.damage - dt * 0.6);
    this.state.flash = Math.max(0, this.state.flash - dt * 3);
    this.composer.render(dt);
  }
}
