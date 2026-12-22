// Prosedürel PBR dokuları: canvas üzerinde albedo + yükseklik çizilir, yükseklikten normal haritası,
// ayrıca roughness haritası üretilir. Hepsi seed'li olduğundan her istemcide aynı görünür.
import * as THREE from 'three';
import { RNG } from '@grim/shared';

let SIZE = 512;
export function setTextureSize(s) {
  SIZE = s;
}

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

// Katmanlı değer gürültüsü (küçük rastgele tuvalleri büyüterek)
function noiseLayer(size, cells, rng, alpha, ctx) {
  const small = canvas(cells);
  const sctx = small.getContext('2d');
  const img = sctx.createImageData(cells, cells);
  for (let i = 0; i < cells * cells; i++) {
    const v = Math.floor(rng.next() * 255);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  sctx.putImageData(img, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // kenarları sarmalamak için 3x3 döşe
  const s = size;
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) ctx.drawImage(small, ox * s, oy * s, s, s);
  ctx.globalAlpha = 1;
}

export function fbmCanvas(size, rng, octaves = [4, 8, 16, 32, 64], base = 128) {
  const c = canvas(size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = `rgb(${base},${base},${base})`;
  ctx.fillRect(0, 0, size, size);
  let a = 0.55;
  for (const o of octaves) {
    noiseLayer(size, o, rng, a, ctx);
    a *= 0.62;
  }
  return c;
}

function heightToNormal(hc, strength = 2) {
  const size = hc.width;
  const src = hc.getContext('2d').getImageData(0, 0, size, size).data;
  const out = canvas(size);
  const octx = out.getContext('2d');
  const img = octx.createImageData(size, size);
  const h = (x, y) => src[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const len = Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * size + x) * 4;
      img.data[i] = (-dx / len) * 127 + 128;
      img.data[i + 1] = (dy / len) * 127 + 128;
      img.data[i + 2] = (1 / len) * 127 + 128;
      img.data[i + 3] = 255;
    }
  octx.putImageData(img, 0, 0);
  return out;
}

function tex(c, srgb, rep = 1) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function tint(ctx, size, noise, r, g, b, amount, mode = 'multiply') {
  ctx.globalCompositeOperation = mode;
  ctx.globalAlpha = amount;
  ctx.drawImage(noise, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  void r, g, b, size;
}

// Bir dokuyu oluşturan genel yardımcı: draw(ctxA, ctxH, size, rng) albedo ve yüksekliği çizer
function build(seed, draw, opts = {}) {
  const size = opts.size || SIZE;
  const rng = new RNG(seed);
  const A = canvas(size);
  const H = canvas(size);
  const R = canvas(size);
  const a = A.getContext('2d');
  const h = H.getContext('2d');
  const r = R.getContext('2d');
  h.fillStyle = '#808080';
  h.fillRect(0, 0, size, size);
  r.fillStyle = opts.rough || '#c8c8c8';
  r.fillRect(0, 0, size, size);
  draw(a, h, size, rng, r);
  return {
    map: tex(A, true),
    normalMap: tex(heightToNormal(H, opts.normal || 2.5), false),
    roughnessMap: tex(R, false),
  };
}

function grime(ctx, size, rng, color, count, maxR, alpha) {
  for (let k = 0; k < count; k++) {
    const x = rng.next() * size;
    const y = rng.next() * size;
    const rr = maxR * (0.3 + rng.next());
    const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
    g.addColorStop(0, color.replace('A', String(alpha * (0.4 + rng.next() * 0.6))));
    g.addColorStop(1, color.replace('A', '0'));
    ctx.fillStyle = g;
    ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
}

function cracks(ctx, size, rng, n, color, width = 1) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  for (let k = 0; k < n; k++) {
    let x = rng.next() * size;
    let y = rng.next() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    let ang = rng.next() * Math.PI * 2;
    const len = 4 + rng.int(4, 14);
    for (let s = 0; s < len; s++) {
      ang += (rng.next() - 0.5) * 1.2;
      x += Math.cos(ang) * size * 0.02;
      y += Math.sin(ang) * size * 0.02;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

// ---------------- malzemeler ----------------
const LIB = {
  woodFloor: (s) =>
    build(s, (a, h, size, rng, r) => {
      const rows = 6;
      const ph = size / rows;
      for (let row = 0; row < rows; row++) {
        let x = -rng.next() * size * 0.5;
        while (x < size) {
          const len = size * (0.35 + rng.next() * 0.45);
          const tone = 70 + rng.int(-14, 14);
          a.fillStyle = `rgb(${tone + 18},${tone - 8},${tone - 32})`;
          a.fillRect(x, row * ph, len, ph);
          // damar
          for (let g = 0; g < 14; g++) {
            a.strokeStyle = `rgba(30,16,8,${0.08 + rng.next() * 0.12})`;
            a.lineWidth = 1 + rng.next() * 1.5;
            const gy = row * ph + rng.next() * ph;
            a.beginPath();
            a.moveTo(x, gy);
            a.bezierCurveTo(x + len * 0.3, gy + (rng.next() - 0.5) * 6, x + len * 0.6, gy + (rng.next() - 0.5) * 6, x + len, gy);
            a.stroke();
          }
          h.fillStyle = `rgb(${120 + rng.int(-10, 10)},0,0)`;
          h.fillStyle = `rgb(${130 + rng.int(-12, 12)},${130},${130})`;
          h.fillRect(x + 1, row * ph + 1, len - 2, ph - 2);
          h.fillStyle = '#202020';
          h.fillRect(x, row * ph, 2, ph);
          x += len;
        }
        h.fillStyle = '#1a1a1a';
        h.fillRect(0, row * ph, size, 2);
        a.fillStyle = 'rgba(10,5,2,0.8)';
        a.fillRect(0, row * ph, size, 2);
      }
      grime(a, size, rng, 'rgba(15,10,5,A)', 18, size * 0.15, 0.35);
      r.fillStyle = '#a0a0a0';
      r.fillRect(0, 0, size, size);
      grime(r, size, rng, 'rgba(230,230,230,A)', 20, size * 0.12, 0.5);
    }),
  carpet: (s) =>
    build(s, (a, h, size, rng, r) => {
      a.fillStyle = '#4a1218';
      a.fillRect(0, 0, size, size);
      const n = fbmCanvas(size, rng, [16, 64, 128]);
      a.globalCompositeOperation = 'multiply';
      a.drawImage(n, 0, 0);
      a.globalCompositeOperation = 'source-over';
      // desen
      a.strokeStyle = 'rgba(160,120,50,0.35)';
      a.lineWidth = size * 0.012;
      for (let k = 0; k < 4; k++) {
        const c = size * (0.125 + k * 0.25);
        a.beginPath();
        a.moveTo(c, c - size * 0.1);
        a.lineTo(c + size * 0.1, c);
        a.lineTo(c, c + size * 0.1);
        a.lineTo(c - size * 0.1, c);
        a.closePath();
        a.stroke();
      }
      a.strokeRect(size * 0.04, size * 0.04, size * 0.92, size * 0.92);
      h.drawImage(fbmCanvas(size, rng, [128, 256]), 0, 0);
      grime(a, size, rng, 'rgba(10,5,5,A)', 14, size * 0.18, 0.4);
      r.fillStyle = '#f0f0f0';
      r.fillRect(0, 0, size, size);
    }, { normal: 1.5 }),
  tileFloor: (s, color = [150, 152, 148]) =>
    build(s, (a, h, size, rng, r) => {
      const n = 8;
      const t = size / n;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const v = rng.int(-10, 10);
          const checker = (x + y) % 2 === 0 ? 0 : -22;
          a.fillStyle = `rgb(${color[0] + v + checker},${color[1] + v + checker},${color[2] + v + checker})`;
          a.fillRect(x * t, y * t, t, t);
          h.fillStyle = '#a0a0a0';
          h.fillRect(x * t + 2, y * t + 2, t - 4, t - 4);
        }
      a.strokeStyle = 'rgba(40,38,34,0.9)';
      a.lineWidth = 3;
      for (let k = 0; k <= n; k++) {
        a.beginPath();
        a.moveTo(k * t, 0);
        a.lineTo(k * t, size);
        a.moveTo(0, k * t);
        a.lineTo(size, k * t);
        a.stroke();
      }
      h.fillStyle = 'rgba(0,0,0,0)';
      cracks(a, size, rng, 6, 'rgba(30,30,28,0.7)', 1.2);
      grime(a, size, rng, 'rgba(40,30,20,A)', 22, size * 0.14, 0.45);
      r.fillStyle = '#707070';
      r.fillRect(0, 0, size, size);
      grime(r, size, rng, 'rgba(220,220,220,A)', 25, size * 0.14, 0.6);
    }),
  concrete: (s, tone = 105) =>
    build(s, (a, h, size, rng, r) => {
      a.fillStyle = `rgb(${tone},${tone},${tone - 4})`;
      a.fillRect(0, 0, size, size);
      const n = fbmCanvas(size, rng);
      a.globalCompositeOperation = 'overlay';
      a.drawImage(n, 0, 0);
      a.globalCompositeOperation = 'source-over';
      h.drawImage(n, 0, 0);
      for (let k = 0; k < 400; k++) {
        a.fillStyle = `rgba(${rng.next() < 0.5 ? '30,30,30' : '200,200,200'},${0.15 + rng.next() * 0.2})`;
        const rr = rng.next() * 2 + 0.5;
        a.fillRect(rng.next() * size, rng.next() * size, rr, rr);
      }
      cracks(a, size, rng, 5, 'rgba(25,25,25,0.8)', 1.4);
      cracks(h, size, rng, 5, 'rgba(20,20,20,0.9)', 2);
      grime(a, size, rng, 'rgba(30,25,20,A)', 16, size * 0.2, 0.4);
      r.fillStyle = '#e0e0e0';
      r.fillRect(0, 0, size, size);
    }),
  wallpaper: (s, base = [74, 66, 58], motif = [120, 96, 62]) =>
    build(s, (a, h, size, rng, r) => {
      a.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
      a.fillRect(0, 0, size, size);
      // dikey çizgiler
      for (let k = 0; k < 8; k++) {
        a.fillStyle = `rgba(${motif[0]},${motif[1]},${motif[2]},0.18)`;
        a.fillRect((k * size) / 8, 0, size / 40, size);
      }
      // damask motifi
      const m = 4;
      for (let y = 0; y < m; y++)
        for (let x = 0; x < m; x++) {
          const cx = ((x + (y % 2) * 0.5) * size) / m + size / (m * 2);
          const cy = (y * size) / m + size / (m * 2);
          a.fillStyle = `rgba(${motif[0]},${motif[1]},${motif[2]},0.45)`;
          a.beginPath();
          const w = size / (m * 3.2);
          a.moveTo(cx, cy - w * 1.6);
          a.bezierCurveTo(cx + w * 1.2, cy - w, cx + w * 0.4, cy, cx + w, cy + w * 0.6);
          a.bezierCurveTo(cx + w * 0.3, cy + w * 0.8, cx, cy + w * 1.6, cx, cy + w * 1.6);
          a.bezierCurveTo(cx, cy + w * 1.6, cx - w * 0.3, cy + w * 0.8, cx - w, cy + w * 0.6);
          a.bezierCurveTo(cx - w * 0.4, cy, cx - w * 1.2, cy - w, cx, cy - w * 1.6);
          a.fill();
        }
      const n = fbmCanvas(size, rng, [4, 8, 32, 128]);
      a.globalCompositeOperation = 'multiply';
      a.globalAlpha = 0.6;
      a.drawImage(n, 0, 0);
      a.globalAlpha = 1;
      a.globalCompositeOperation = 'source-over';
      // su lekeleri ve küf
      grime(a, size, rng, 'rgba(25,22,12,A)', 10, size * 0.3, 0.5);
      grime(a, size, rng, 'rgba(40,48,30,A)', 6, size * 0.15, 0.35);
      for (let k = 0; k < 6; k++) {
        const x = rng.next() * size;
        const g = a.createLinearGradient(x, 0, x, size);
        g.addColorStop(0, 'rgba(30,20,10,0)');
        g.addColorStop(1, 'rgba(30,20,10,0.35)');
        a.fillStyle = g;
        a.fillRect(x, rng.next() * size * 0.5, 2 + rng.next() * 6, size);
      }
      h.drawImage(fbmCanvas(size, rng, [64, 128, 256]), 0, 0);
      r.fillStyle = '#d0d0d0';
      r.fillRect(0, 0, size, size);
    }, { normal: 1.2 }),
  plaster: (s, base = [118, 110, 98]) =>
    build(s, (a, h, size, rng, r) => {
      a.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
      a.fillRect(0, 0, size, size);
      const n = fbmCanvas(size, rng);
      a.globalCompositeOperation = 'multiply';
      a.drawImage(n, 0, 0);
      a.globalCompositeOperation = 'source-over';
      h.drawImage(n, 0, 0);
      cracks(a, size, rng, 4, 'rgba(40,35,30,0.7)', 1);
      cracks(h, size, rng, 4, 'rgba(30,30,30,0.9)', 2);
      grime(a, size, rng, 'rgba(30,26,18,A)', 14, size * 0.25, 0.45);
      r.fillStyle = '#e8e8e8';
      r.fillRect(0, 0, size, size);
    }),
  hospitalWall: (s) =>
    build(s, (a, h, size, rng, r) => {
      // alt yarı karo, üst yarı boya (doku dikeyde 1 tile = 1.6m tekrar eder)
      a.fillStyle = '#8f9a94';
      a.fillRect(0, 0, size, size);
      const t = size / 8;
      for (let y = 5; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          const v = rng.int(-8, 8);
          a.fillStyle = `rgb(${150 + v},${166 + v},${160 + v})`;
          a.fillRect(x * t + 1, y * t + 1, t - 2, t - 2);
          h.fillStyle = '#a8a8a8';
          h.fillRect(x * t + 2, y * t + 2, t - 4, t - 4);
        }
      a.fillStyle = '#4e5a55';
      a.fillRect(0, 5 * t - 6, size, 6);
      const n = fbmCanvas(size, rng);
      a.globalCompositeOperation = 'multiply';
      a.drawImage(n, 0, 0);
      a.globalCompositeOperation = 'source-over';
      grime(a, size, rng, 'rgba(50,40,25,A)', 16, size * 0.25, 0.5);
      for (let k = 0; k < 5; k++) {
        const x = rng.next() * size;
        a.fillStyle = 'rgba(70,30,20,0.25)';
        a.fillRect(x, rng.next() * size * 0.6, 3, size * 0.4);
      }
      r.fillStyle = '#909090';
      r.fillRect(0, 0, size, size);
    }),
  brick: (s) =>
    build(s, (a, h, size, rng, r) => {
      a.fillStyle = '#3b3531';
      a.fillRect(0, 0, size, size);
      const rows = 16;
      const bh = size / rows;
      const bw = size / 4;
      for (let y = 0; y < rows; y++) {
        const off = (y % 2) * bw * 0.5;
        for (let x = -1; x < 5; x++) {
          const v = rng.int(-14, 14);
          a.fillStyle = `rgb(${92 + v},${52 + v * 0.6},${40 + v * 0.5})`;
          a.fillRect(x * bw + off + 2, y * bh + 2, bw - 4, bh - 4);
          h.fillStyle = `rgb(${160 + v},${160 + v},${160 + v})`;
          h.fillRect(x * bw + off + 2, y * bh + 2, bw - 4, bh - 4);
        }
      }
      const n = fbmCanvas(size, rng);
      a.globalCompositeOperation = 'multiply';
      a.drawImage(n, 0, 0);
      a.globalCompositeOperation = 'source-over';
      grime(a, size, rng, 'rgba(20,25,15,A)', 12, size * 0.3, 0.5);
      r.fillStyle = '#e8e8e8';
      r.fillRect(0, 0, size, size);
    }, { normal: 3 }),
  rock: (s) =>
    build(s, (a, h, size, rng, r) => {
      const n = fbmCanvas(size, rng, [4, 8, 16, 32, 64, 128]);
      a.fillStyle = '#4a4540';
      a.fillRect(0, 0, size, size);
      a.globalCompositeOperation = 'overlay';
      a.drawImage(n, 0, 0);
      a.drawImage(n, 0, 0);
      a.globalCompositeOperation = 'source-over';
      h.drawImage(n, 0, 0);
      cracks(a, size, rng, 10, 'rgba(15,12,10,0.8)', 2);
      cracks(h, size, rng, 10, 'rgba(0,0,0,0.9)', 3);
      grime(a, size, rng, 'rgba(30,40,25,A)', 8, size * 0.2, 0.4);
      r.fillStyle = '#d8d8d8';
      r.fillRect(0, 0, size, size);
    }, { normal: 4 }),
  grass: (s) =>
    build(s, (a, h, size, rng, r) => {
      a.fillStyle = '#1f2a16';
      a.fillRect(0, 0, size, size);
      const n = fbmCanvas(size, rng, [4, 8, 16, 32]);
      a.globalCompositeOperation = 'overlay';
      a.drawImage(n, 0, 0);
      a.globalCompositeOperation = 'source-over';
      for (let k = 0; k < 2600; k++) {
        const x = rng.next() * size;
        const y = rng.next() * size;
        const g = 40 + rng.int(0, 40);
        a.strokeStyle = `rgba(${g * 0.6},${g},${g * 0.35},0.7)`;
        a.lineWidth = 1;
        a.beginPath();
        a.moveTo(x, y);
        a.lineTo(x + (rng.next() - 0.5) * 4, y - 3 - rng.next() * 6);
        a.stroke();
      }
      // kuru yapraklar
      for (let k = 0; k < 140; k++) {
        a.fillStyle = `rgba(${70 + rng.int(0, 40)},${45 + rng.int(0, 20)},${20},0.7)`;
        a.beginPath();
        a.ellipse(rng.next() * size, rng.next() * size, 2 + rng.next() * 3, 1 + rng.next() * 2, rng.next() * 3, 0, Math.PI * 2);
        a.fill();
      }
      h.drawImage(n, 0, 0);
      r.fillStyle = '#e8e8e8';
      r.fillRect(0, 0, size, size);
    }),
  dirt: (s, tone = [62, 48, 36]) =>
    build(s, (a, h, size, rng, r) => {
      a.fillStyle = `rgb(${tone[0]},${tone[1]},${tone[2]})`;
      a.fillRect(0, 0, size, size);
      const n = fbmCanvas(size, rng);
      a.globalCompositeOperation = 'overlay';
      a.drawImage(n, 0, 0);
      a.globalCompositeOperation = 'source-over';
      h.drawImage(n, 0, 0);
      for (let k = 0; k < 500; k++) {
        const x = rng.next() * size;
        const y = rng.next() * size;
        const rr = 1 + rng.next() * 3.5;
        const v = 60 + rng.int(0, 50);
        a.fillStyle = `rgba(${v},${v * 0.9},${v * 0.8},0.8)`;
        a.beginPath();
        a.arc(x, y, rr, 0, Math.PI * 2);
        a.fill();
        h.fillStyle = 'rgba(220,220,220,0.8)';
        h.beginPath();
        h.arc(x, y, rr, 0, Math.PI * 2);
        h.fill();
      }
      r.fillStyle = '#f0f0f0';
      r.fillRect(0, 0, size, size);
    }, { normal: 3 }),
  labPanel: (s) =>
    build(s, (a, h, size, rng, r) => {
      a.fillStyle = '#b8bec2';
      a.fillRect(0, 0, size, size);
      const n = fbmCanvas(size, rng, [8, 32, 128]);
      a.globalCompositeOperation = 'multiply';
      a.globalAlpha = 0.5;
      a.drawImage(n, 0, 0);
      a.globalAlpha = 1;
      a.globalCompositeOperation = 'source-over';
      const p = size / 2;
      for (let y = 0; y < 2; y++)
        for (let x = 0; x < 2; x++) {
          h.fillStyle = '#b0b0b0';
          h.fillRect(x * p + 4, y * p + 4, p - 8, p - 8);
          a.strokeStyle = 'rgba(40,45,50,0.8)';
          a.lineWidth = 3;
          a.strokeRect(x * p + 2, y * p + 2, p - 4, p - 4);
          for (const [sx, sy] of [[12, 12], [p - 12, 12], [12, p - 12], [p - 12, p - 12]]) {
            a.fillStyle = '#5a6066';
            a.beginPath();
            a.arc(x * p + sx, y * p + sy, 4, 0, Math.PI * 2);
            a.fill();
          }
        }
      grime(a, size, rng, 'rgba(60,40,20,A)', 10, size * 0.2, 0.4);
      grime(a, size, rng, 'rgba(90,10,10,A)', 3, size * 0.06, 0.35);
      r.fillStyle = '#606060';
      r.fillRect(0, 0, size, size);
    }),
  metal: (s, base = [90, 94, 98]) =>
    build(s, (a, h, size, rng, r) => {
      a.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
      a.fillRect(0, 0, size, size);
      for (let k = 0; k < 800; k++) {
        a.strokeStyle = `rgba(${rng.next() < 0.5 ? '255,255,255' : '0,0,0'},0.05)`;
        const y = rng.next() * size;
        a.beginPath();
        a.moveTo(0, y);
        a.lineTo(size, y + (rng.next() - 0.5) * 3);
        a.stroke();
      }
      grime(a, size, rng, 'rgba(110,55,20,A)', 18, size * 0.1, 0.6);
      h.drawImage(fbmCanvas(size, rng, [32, 128]), 0, 0);
      r.fillStyle = '#707070';
      r.fillRect(0, 0, size, size);
      grime(r, size, rng, 'rgba(240,240,240,A)', 18, size * 0.1, 0.8);
    }, { normal: 1 }),
  bark: (s) =>
    build(s, (a, h, size, rng, r) => {
      a.fillStyle = '#2b2420';
      a.fillRect(0, 0, size, size);
      for (let k = 0; k < 90; k++) {
        const x = rng.next() * size;
        const w = 2 + rng.next() * 7;
        const v = 30 + rng.int(0, 30);
        a.fillStyle = `rgb(${v},${v * 0.85},${v * 0.75})`;
        a.fillRect(x, 0, w, size);
        h.fillStyle = `rgb(${90 + rng.int(0, 120)},0,0)`;
        h.fillStyle = `rgba(${rng.next() < 0.5 ? '230,230,230' : '20,20,20'},0.6)`;
        h.fillRect(x, 0, w, size);
      }
      const n = fbmCanvas(size, rng, [4, 16, 64]);
      a.globalCompositeOperation = 'multiply';
      a.drawImage(n, 0, 0);
      a.globalCompositeOperation = 'source-over';
      grime(a, size, rng, 'rgba(50,60,35,A)', 10, size * 0.2, 0.5);
      r.fillStyle = '#f0f0f0';
      r.fillRect(0, 0, size, size);
    }, { normal: 4 }),
  wood: (s, tone = [74, 50, 34]) =>
    build(s, (a, h, size, rng, r) => {
      a.fillStyle = `rgb(${tone[0]},${tone[1]},${tone[2]})`;
      a.fillRect(0, 0, size, size);
      for (let k = 0; k < 120; k++) {
        a.strokeStyle = `rgba(20,10,5,${0.05 + rng.next() * 0.15})`;
        a.lineWidth = 1 + rng.next() * 2;
        const y = rng.next() * size;
        a.beginPath();
        a.moveTo(0, y);
        a.bezierCurveTo(size * 0.3, y + (rng.next() - 0.5) * 10, size * 0.6, y + (rng.next() - 0.5) * 10, size, y);
        a.stroke();
      }
      h.drawImage(fbmCanvas(size, rng, [16, 64, 256]), 0, 0);
      grime(a, size, rng, 'rgba(15,8,4,A)', 10, size * 0.2, 0.35);
      r.fillStyle = '#b0b0b0';
      r.fillRect(0, 0, size, size);
    }, { normal: 1.2 }),
  fabric: (s, base = [60, 64, 72]) =>
    build(s, (a, h, size, rng, r) => {
      a.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
      a.fillRect(0, 0, size, size);
      for (let k = 0; k < size; k += 3) {
        a.fillStyle = 'rgba(0,0,0,0.12)';
        a.fillRect(k, 0, 1, size);
        a.fillRect(0, k, size, 1);
        h.fillStyle = 'rgba(30,30,30,0.5)';
        h.fillRect(k, 0, 1, size);
        h.fillRect(0, k, size, 1);
      }
      const n = fbmCanvas(size, rng, [8, 32]);
      a.globalCompositeOperation = 'multiply';
      a.drawImage(n, 0, 0);
      a.globalCompositeOperation = 'source-over';
      grime(a, size, rng, 'rgba(20,15,10,A)', 10, size * 0.2, 0.4);
      r.fillStyle = '#f4f4f4';
      r.fillRect(0, 0, size, size);
    }, { normal: 1 }),
  roofTiles: (s) =>
    build(s, (a, h, size, rng, r) => {
      a.fillStyle = '#1e1c1e';
      a.fillRect(0, 0, size, size);
      const rows = 10;
      const th = size / rows;
      for (let y = 0; y < rows; y++) {
        const off = (y % 2) * size / 16;
        for (let x = -1; x < 9; x++) {
          const v = rng.int(-8, 8);
          a.fillStyle = `rgb(${42 + v},${40 + v},${46 + v})`;
          a.beginPath();
          a.roundRect(x * size / 8 + off + 1, y * th, size / 8 - 2, th * 1.1, [0, 0, 6, 6]);
          a.fill();
          const g = h.createLinearGradient(0, y * th, 0, (y + 1) * th);
          g.addColorStop(0, '#404040');
          g.addColorStop(1, '#c0c0c0');
          h.fillStyle = g;
          h.fillRect(x * size / 8 + off + 1, y * th, size / 8 - 2, th);
        }
      }
      grime(a, size, rng, 'rgba(40,50,30,A)', 14, size * 0.2, 0.5);
      r.fillStyle = '#d0d0d0';
      r.fillRect(0, 0, size, size);
    }, { normal: 3 }),
};

const cache = new Map();
export function getTex(name, seed = 1, ...args) {
  const key = name + ':' + seed + ':' + args.join(',');
  if (!cache.has(key)) cache.set(key, LIB[name](seed * 7919 + 13, ...args));
  return cache.get(key);
}

export function makeMat(name, seed = 1, opts = {}, ...args) {
  const t = getTex(name, seed, ...args);
  return new THREE.MeshStandardMaterial({
    map: t.map,
    normalMap: t.normalMap,
    roughnessMap: t.roughnessMap,
    roughness: opts.roughness ?? 1,
    metalness: opts.metalness ?? 0,
    color: opts.color ?? 0xffffff,
    side: opts.side ?? THREE.FrontSide,
    normalScale: new THREE.Vector2(opts.normalScale ?? 1, opts.normalScale ?? 1),
  });
}

export function disposeTextures() {
  for (const t of cache.values()) {
    t.map.dispose();
    t.normalMap.dispose();
    t.roughnessMap.dispose();
  }
  cache.clear();
}
