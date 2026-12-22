// SDF heykel sistemi: ilkel şekiller yumuşak birleştirme/çıkarma ile tek parça organik bir gövdeye kaynaştırılır,
// Surface Nets ile mesh'e dönüştürülür; kemik ağırlıkları ve malzeme bölgeleri alan etkisinden hesaplanır.

// ---------------- ilkel mesafe fonksiyonları ----------------
function sdRoundCone(px, py, pz, a, b, r1, r2) {
  // iq: round cone between a and b
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
  const y = pax * bax + pay * bay + paz * baz;
  const z = y - l2;
  const xx = pax * l2 - bax * y, xy = pay * l2 - bay * y, xz = paz * l2 - baz * y;
  const x2 = xx * xx + xy * xy + xz * xz;
  const y2 = y * y * l2;
  const z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

function sdEllipsoid(px, py, pz, c, r) {
  const x = (px - c[0]) / r[0], y = (py - c[1]) / r[1], z = (pz - c[2]) / r[2];
  const k0 = Math.sqrt(x * x + y * y + z * z);
  const x2 = x / r[0], y2 = y / r[1], z2 = z / r[2];
  const k1 = Math.sqrt(x2 * x2 + y2 * y2 + z2 * z2);
  if (k1 < 1e-9) return -Math.min(r[0], r[1], r[2]);
  return (k0 * (k0 - 1)) / k1;
}

function sdTorus(px, py, pz, c, R, r) {
  const x = px - c[0], y = py - c[1], z = pz - c[2];
  const q = Math.sqrt(x * x + z * z) - R;
  return Math.sqrt(q * q + y * y) - r;
}

function sdBox(px, py, pz, c, h, round) {
  const qx = Math.abs(px - c[0]) - h[0] + round;
  const qy = Math.abs(py - c[1]) - h[1] + round;
  const qz = Math.abs(pz - c[2]) - h[2] + round;
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, Math.max(qy, qz)), 0) - round;
}

export function evalPrim(p, x, y, z) {
  switch (p.t) {
    case 'cone':
      return sdRoundCone(x, y, z, p.a, p.b, p.r1, p.r2);
    case 'ell':
      return sdEllipsoid(x, y, z, p.c, p.r);
    case 'torus':
      return sdTorus(x, y, z, p.c, p.R, p.r);
    case 'box':
      return sdBox(x, y, z, p.c, p.h, p.round || 0);
    default:
      return 1e9;
  }
}

function primBounds(p) {
  let mn, mx;
  if (p.t === 'cone') {
    const r = Math.max(p.r1, p.r2);
    mn = [Math.min(p.a[0], p.b[0]) - r, Math.min(p.a[1], p.b[1]) - r, Math.min(p.a[2], p.b[2]) - r];
    mx = [Math.max(p.a[0], p.b[0]) + r, Math.max(p.a[1], p.b[1]) + r, Math.max(p.a[2], p.b[2]) + r];
  } else if (p.t === 'ell') {
    mn = [p.c[0] - p.r[0], p.c[1] - p.r[1], p.c[2] - p.r[2]];
    mx = [p.c[0] + p.r[0], p.c[1] + p.r[1], p.c[2] + p.r[2]];
  } else if (p.t === 'torus') {
    const e = p.R + p.r;
    mn = [p.c[0] - e, p.c[1] - p.r, p.c[2] - e];
    mx = [p.c[0] + e, p.c[1] + p.r, p.c[2] + e];
  } else {
    mn = [p.c[0] - p.h[0], p.c[1] - p.h[1], p.c[2] - p.h[2]];
    mx = [p.c[0] + p.h[0], p.c[1] + p.h[1], p.c[2] + p.h[2]];
  }
  return { mn, mx };
}

// Yardımcı: yansıt (sol/sağ simetri)
export function mirrorPrims(list) {
  const out = [];
  const flip = (v) => (v ? [-v[0], v[1], v[2]] : v);
  for (const p of list) {
    out.push(p);
    const q = { ...p, a: flip(p.a), b: flip(p.b), c: flip(p.c) };
    if (p.bone && p.bone.endsWith('.L')) q.bone = p.bone.slice(0, -2) + '.R';
    out.push(q);
  }
  return out;
}

// ---------------- alan + Surface Nets ----------------
export function sculpt(prims, opts = {}) {
  const cell = opts.cell || 0.02;
  const pad = 0.06;
  // sınırlar
  let mn = [Infinity, Infinity, Infinity];
  let mx = [-Infinity, -Infinity, -Infinity];
  for (const p of prims) {
    const k = p.k || 0.02;
    p._b = primBounds(p);
    p._b.mn = p._b.mn.map((v) => v - k - cell * 2);
    p._b.mx = p._b.mx.map((v) => v + k + cell * 2);
    if (p.sub) continue;
    for (let i = 0; i < 3; i++) {
      mn[i] = Math.min(mn[i], p._b.mn[i]);
      mx[i] = Math.max(mx[i], p._b.mx[i]);
    }
  }
  mn = mn.map((v) => v - pad);
  mx = mx.map((v) => v + pad);
  const nx = Math.ceil((mx[0] - mn[0]) / cell) + 1;
  const ny = Math.ceil((mx[1] - mn[1]) / cell) + 1;
  const nz = Math.ceil((mx[2] - mn[2]) / cell) + 1;
  const N = nx * ny * nz;
  const F = new Float32Array(N).fill(1);
  const idx = (i, j, k) => (k * ny + j) * nx + i;
  const fill = (p, fn) => {
    const i0 = Math.max(0, Math.floor((p._b.mn[0] - mn[0]) / cell));
    const i1 = Math.min(nx - 1, Math.ceil((p._b.mx[0] - mn[0]) / cell));
    const j0 = Math.max(0, Math.floor((p._b.mn[1] - mn[1]) / cell));
    const j1 = Math.min(ny - 1, Math.ceil((p._b.mx[1] - mn[1]) / cell));
    const k0 = Math.max(0, Math.floor((p._b.mn[2] - mn[2]) / cell));
    const k1 = Math.min(nz - 1, Math.ceil((p._b.mx[2] - mn[2]) / cell));
    for (let k = k0; k <= k1; k++) {
      const z = mn[2] + k * cell;
      for (let j = j0; j <= j1; j++) {
        const y = mn[1] + j * cell;
        let base = idx(i0, j, k);
        for (let i = i0; i <= i1; i++, base++) {
          const x = mn[0] + i * cell;
          F[base] = fn(F[base], evalPrim(p, x, y, z));
        }
      }
    }
  };
  for (const p of prims) {
    if (p.sub) continue;
    const kk = p.k || 0.02;
    fill(p, (a, b) => {
      const h = Math.max(kk - Math.abs(a - b), 0) / kk;
      return Math.min(a, b) - h * h * kk * 0.25;
    });
  }
  for (const p of prims) {
    if (!p.sub) continue;
    const kk = p.k || 0.01;
    fill(p, (a, b) => {
      const nb = -b;
      const h = Math.max(kk - Math.abs(a - nb), 0) / kk;
      return Math.max(a, nb) + h * h * kk * 0.25;
    });
  }
  // Surface Nets
  const vmap = new Int32Array(N).fill(-1);
  const pos = [];
  const corner = new Float32Array(8);
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cOff = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const v = F[idx(i + cOff[c][0], j + cOff[c][1], k + cOff[c][2])];
          corner[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, n = 0;
        for (const [a, b] of edges) {
          const va = corner[a];
          const vb = corner[b];
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          sx += cOff[a][0] + (cOff[b][0] - cOff[a][0]) * t;
          sy += cOff[a][1] + (cOff[b][1] - cOff[a][1]) * t;
          sz += cOff[a][2] + (cOff[b][2] - cOff[a][2]) * t;
          n++;
        }
        vmap[idx(i, j, k)] = pos.length / 3;
        pos.push(mn[0] + (i + sx / n) * cell, mn[1] + (j + sy / n) * cell, mn[2] + (k + sz / n) * cell);
      }
  const tri = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) tri.push(a, c, b, a, d, c);
    else tri.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const v0 = F[idx(i, j, k)] < 0;
        // +x kenarı
        if (i < nx - 1 && v0 !== F[idx(i + 1, j, k)] < 0) quad(vmap[idx(i, j - 1, k - 1)], vmap[idx(i, j, k - 1)], vmap[idx(i, j, k)], vmap[idx(i, j - 1, k)], !v0);
        if (j < ny - 1 && v0 !== F[idx(i, j + 1, k)] < 0) quad(vmap[idx(i - 1, j, k - 1)], vmap[idx(i - 1, j, k)], vmap[idx(i, j, k)], vmap[idx(i, j, k - 1)], !v0);
        if (k < nz - 1 && v0 !== F[idx(i, j, k + 1)] < 0) quad(vmap[idx(i - 1, j - 1, k)], vmap[idx(i, j - 1, k)], vmap[idx(i, j, k)], vmap[idx(i - 1, j, k)], !v0);
      }
  // gradyan normalleri (trilinear olmayan, en yakın voksel merkezi farkı)
  const nrm = new Float32Array(pos.length);
  const sample = (x, y, z) => {
    const fi = (x - mn[0]) / cell;
    const fj = (y - mn[1]) / cell;
    const fk = (z - mn[2]) / cell;
    const i = Math.max(0, Math.min(nx - 2, Math.floor(fi)));
    const j = Math.max(0, Math.min(ny - 2, Math.floor(fj)));
    const k = Math.max(0, Math.min(nz - 2, Math.floor(fk)));
    const tx = fi - i, ty = fj - j, tz = fk - k;
    const c000 = F[idx(i, j, k)], c100 = F[idx(i + 1, j, k)], c010 = F[idx(i, j + 1, k)], c110 = F[idx(i + 1, j + 1, k)];
    const c001 = F[idx(i, j, k + 1)], c101 = F[idx(i + 1, j, k + 1)], c011 = F[idx(i, j + 1, k + 1)], c111 = F[idx(i + 1, j + 1, k + 1)];
    const c00 = c000 + (c100 - c000) * tx, c10 = c010 + (c110 - c010) * tx, c01 = c001 + (c101 - c001) * tx, c11 = c011 + (c111 - c011) * tx;
    const c0 = c00 + (c10 - c00) * ty, c1 = c01 + (c11 - c01) * ty;
    return c0 + (c1 - c0) * tz;
  };
  const e = cell * 0.75;
  for (let v = 0; v < pos.length; v += 3) {
    const x = pos[v], y = pos[v + 1], z = pos[v + 2];
    let gx = sample(x + e, y, z) - sample(x - e, y, z);
    let gy = sample(x, y + e, z) - sample(x, y - e, z);
    let gz = sample(x, y, z + e) - sample(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    nrm[v] = gx / l;
    nrm[v + 1] = gy / l;
    nrm[v + 2] = gz / l;
  }
  return { positions: new Float32Array(pos), normals: nrm, indices: tri.length > 65535 ? new Uint32Array(tri) : new Uint32Array(tri) };
}

// Her köşe için kemik ağırlıkları + malzeme bölgesi
export function bindVertices(prims, positions, boneIndex, opts = {}) {
  const n = positions.length / 3;
  const skinIndex = new Uint16Array(n * 4);
  const skinWeight = new Float32Array(n * 4);
  const region = new Float32Array(n);
  const falloff = opts.falloff || 0.03;
  const adds = prims.filter((p) => !p.sub);
  for (let v = 0; v < n; v++) {
    const x = positions[v * 3];
    const y = positions[v * 3 + 1];
    const z = positions[v * 3 + 2];
    const ds = [];
    let dmin = Infinity;
    let rmin = 0;
    for (const p of adds) {
      const b = p._b;
      if (x < b.mn[0] - 0.05 || x > b.mx[0] + 0.05 || y < b.mn[1] - 0.05 || y > b.mx[1] + 0.05 || z < b.mn[2] - 0.05 || z > b.mx[2] + 0.05) continue;
      const d = evalPrim(p, x, y, z);
      ds.push([d, p]);
      if (d < dmin) {
        dmin = d;
        rmin = p.mat || 0;
      }
    }
    region[v] = rmin;
    const byBone = new Map();
    for (const [d, p] of ds) {
      const w = Math.exp(-Math.max(0, d - dmin) / falloff) * (p.wt || 1);
      if (w < 0.02) continue;
      const bi = boneIndex[p.bone] ?? 0;
      byBone.set(bi, (byBone.get(bi) || 0) + w);
    }
    const arr = [...byBone].sort((a, b) => b[1] - a[1]).slice(0, 4);
    let sum = 0;
    for (const [, w] of arr) sum += w;
    if (!arr.length) {
      arr.push([0, 1]);
      sum = 1;
    }
    for (let k = 0; k < 4; k++) {
      skinIndex[v * 4 + k] = arr[k] ? arr[k][0] : 0;
      skinWeight[v * 4 + k] = arr[k] ? arr[k][1] / sum : 0;
    }
  }
  return { skinIndex, skinWeight, region };
}
