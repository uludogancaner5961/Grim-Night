// Gece gökyüzü: degrade kubbe, yıldızlar, ay ve sis bulutçukları; ayrıca ışıkla görünen toz parçacıkları.
import * as THREE from 'three';

export function buildSky() {
  const g = new THREE.Group();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: new THREE.Color(0x02040a) }, mid: { value: new THREE.Color(0x0b1422) }, bottom: { value: new THREE.Color(0x0a0d12) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader:
        'uniform vec3 top, mid, bottom; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(mid, top, pow(h, 0.6)) : mix(mid, bottom, min(1.0, -h*4.0)); gl_FragColor = vec4(c, 1.0); }',
    }),
  );
  dome.renderOrder = -10;
  g.add(dome);
  // yıldızlar
  const n = 1400;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let s = 1234;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const u = rnd() * Math.PI * 2;
    const v = 0.08 + rnd() * 0.92;
    const r = 380;
    pos[i * 3] = Math.cos(u) * Math.sqrt(1 - v * v) * r;
    pos[i * 3 + 1] = v * r;
    pos[i * 3 + 2] = Math.sin(u) * Math.sqrt(1 - v * v) * r;
    const b = 0.4 + rnd() * 0.6;
    col[i * 3] = b * (0.85 + rnd() * 0.15);
    col[i * 3 + 1] = b * 0.9;
    col[i * 3 + 2] = b;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.3, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, opacity: 0.85, depthWrite: false }));
  g.add(stars);
  // ay
  const moonTex = moonTexture();
  const moon = new THREE.Mesh(new THREE.CircleGeometry(14, 32), new THREE.MeshBasicMaterial({ map: moonTex, fog: false, transparent: true, depthWrite: false }));
  moon.position.set(-160, 210, -240);
  moon.lookAt(0, 0, 0);
  g.add(moon);
  const halo = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshBasicMaterial({ map: haloTexture(), fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.35 }));
  halo.position.copy(moon.position).multiplyScalar(1.01);
  halo.lookAt(0, 0, 0);
  g.add(halo);
  g.userData.moonDir = moon.position.clone().normalize();
  return g;
}

function moonTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(64, 64, 10, 64, 64, 62);
  gr.addColorStop(0, '#e8ecf2');
  gr.addColorStop(0.85, '#c2c8d4');
  gr.addColorStop(1, 'rgba(180,190,210,0)');
  x.fillStyle = gr;
  x.beginPath();
  x.arc(64, 64, 62, 0, Math.PI * 2);
  x.fill();
  for (let k = 0; k < 14; k++) {
    x.fillStyle = `rgba(120,125,140,${0.15 + Math.random() * 0.2})`;
    x.beginPath();
    x.arc(30 + Math.random() * 70, 30 + Math.random() * 70, 4 + Math.random() * 12, 0, Math.PI * 2);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function haloTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(200,215,255,0.9)');
  gr.addColorStop(0.3, 'rgba(160,180,230,0.25)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Sis bulutçukları (yere yakın, yavaş sürüklenen)
export function buildFogWisps(count = 40) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  for (let k = 0; k < 18; k++) {
    const gx = 20 + Math.random() * 88;
    const gy = 30 + Math.random() * 68;
    const r = 18 + Math.random() * 30;
    const gr = x.createRadialGradient(gx, gy, 0, gx, gy, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.22)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.SpriteMaterial({ map: tex, color: 0x5a6a80, transparent: true, opacity: 0.18, depthWrite: false, fog: true });
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const s = new THREE.Sprite(mat);
    s.scale.set(9 + Math.random() * 8, 2.5 + Math.random() * 1.5, 1);
    s.userData = { ox: (Math.random() - 0.5) * 80, oz: (Math.random() - 0.5) * 80, sp: 0.2 + Math.random() * 0.4, ph: Math.random() * 10 };
    g.add(s);
  }
  g.userData.update = (t, cx, cz) => {
    for (const s of g.children) {
      const u = s.userData;
      let x = u.ox + Math.sin(t * 0.05 * u.sp + u.ph) * 6 + t * u.sp * 0.5;
      let z = u.oz + Math.cos(t * 0.04 * u.sp + u.ph) * 6;
      x = ((((x - cx) % 80) + 120) % 80) - 40 + cx;
      z = ((((z - cz) % 80) + 120) % 80) - 40 + cz;
      s.position.set(x, 0.9, z);
    }
  };
  return g;
}

// El feneri ışığında görünen toz parçacıkları
export function buildDust(count = 350) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 14;
    pos[i * 3 + 1] = Math.random() * 3;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 14;
    seed[i] = Math.random() * 100;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      time: { value: 0 },
      center: { value: new THREE.Vector3() },
      lightPos: { value: new THREE.Vector3() },
      lightDir: { value: new THREE.Vector3(0, 0, -1) },
      lightOn: { value: 0 },
      baseY: { value: 0 },
    },
    vertexShader: `
      attribute float seed;
      uniform float time, baseY;
      uniform vec3 center, lightPos, lightDir;
      uniform float lightOn;
      varying float vA;
      void main(){
        vec3 p = position;
        p.x += sin(time*0.13 + seed)*0.6;
        p.y += sin(time*0.09 + seed*1.7)*0.3;
        p.z += cos(time*0.11 + seed*0.7)*0.6;
        // kameranın çevresinde sarmala
        p.x = mod(p.x - center.x + 7.0, 14.0) - 7.0 + center.x;
        p.z = mod(p.z - center.z + 7.0, 14.0) - 7.0 + center.z;
        p.y = mod(p.y, 3.0) + baseY;
        vec3 toP = p - lightPos;
        float d = length(toP);
        float cone = smoothstep(0.86, 0.97, dot(normalize(toP), lightDir));
        vA = lightOn * cone * smoothstep(14.0, 1.0, d) * (0.6 + 0.4*sin(time*2.0+seed));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = 1.4 * (6.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA;
      void main(){
        float r = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, r) * vA;
        gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * a * 0.45, a);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}
