// Prosedürel ses sentezi: kısa DSP araçları ile bütün oyun sesleri ses dosyası kullanmadan üretilir.
const SR = 44100;

function rnd(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
}

// Biquad filtre (RBJ) – dizi üzerinde yerinde
function biquad(buf, type, freq, q = 0.7, gainDb = 0) {
  const w = (2 * Math.PI * Math.min(freq, SR * 0.45)) / SR;
  const cs = Math.cos(w);
  const sn = Math.sin(w);
  const alpha = sn / (2 * q);
  const A = Math.pow(10, gainDb / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') {
    b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = (1 - cs) / 2; a0 = 1 + alpha; a1 = -2 * cs; a2 = 1 - alpha;
  } else if (type === 'hp') {
    b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = (1 + cs) / 2; a0 = 1 + alpha; a1 = -2 * cs; a2 = 1 - alpha;
  } else if (type === 'bp') {
    b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cs; a2 = 1 - alpha;
  } else {
    // peak
    b0 = 1 + alpha * A; b1 = -2 * cs; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cs; a2 = 1 - alpha / A;
  }
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i];
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    buf[i] = y;
  }
  return buf;
}

function make(dur) {
  return new Float32Array(Math.max(1, Math.floor(dur * SR)));
}
function noise(buf, seed, amp = 1) {
  const r = rnd(seed);
  for (let i = 0; i < buf.length; i++) buf[i] += r() * amp;
  return buf;
}
function env(buf, a, d, curve = 3) {
  const n = buf.length;
  const an = Math.max(1, Math.floor(a * SR));
  for (let i = 0; i < n; i++) {
    let g;
    if (i < an) g = i / an;
    else g = Math.pow(Math.max(0, 1 - (i - an) / Math.max(1, Math.floor(d * SR))), curve);
    buf[i] *= g;
  }
  return buf;
}
function osc(buf, type, f0, f1 = f0, amp = 1, phase0 = 0) {
  let ph = phase0;
  const n = buf.length;
  for (let i = 0; i < n; i++) {
    const f = f0 + (f1 - f0) * (i / n);
    ph += f / SR;
    const p = ph % 1;
    let v;
    if (type === 'sin') v = Math.sin(p * Math.PI * 2);
    else if (type === 'saw') v = p * 2 - 1;
    else if (type === 'sq') v = p < 0.5 ? 1 : -1;
    else v = 1 - 4 * Math.abs(p - 0.5);
    buf[i] += v * amp;
  }
  return buf;
}
function mixInto(dst, src, offset = 0, gain = 1) {
  const o = Math.floor(offset * SR);
  for (let i = 0; i < src.length && i + o < dst.length; i++) dst[i + o] += src[i] * gain;
  return dst;
}
function norm(buf, peak = 0.9) {
  let m = 0;
  for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]));
  if (m > 0) for (let i = 0; i < buf.length; i++) buf[i] *= peak / m;
  return buf;
}
function fadeEdges(buf, t = 0.01) {
  const n = Math.floor(t * SR);
  for (let i = 0; i < n && i < buf.length; i++) {
    buf[i] *= i / n;
    buf[buf.length - 1 - i] *= i / n;
  }
  return buf;
}
function tremolo(buf, rate, depth) {
  for (let i = 0; i < buf.length; i++) buf[i] *= 1 - depth * (0.5 + 0.5 * Math.sin((i / SR) * rate * Math.PI * 2));
  return buf;
}

// ---------------- ses tarifleri ----------------
function footstep(surface, v) {
  const s = v * 97 + surface.length * 13;
  const b = make(0.22);
  switch (surface) {
    case 'wood': {
      const thud = osc(make(0.12), 'sin', 110 + v * 7, 60, 1);
      env(thud, 0.002, 0.1, 4);
      mixInto(b, thud);
      const n = env(biquad(noise(make(0.08), s), 'bp', 900 + v * 60, 1.2), 0.001, 0.07);
      mixInto(b, n, 0, 0.6);
      if (v % 3 === 0) mixInto(b, env(osc(make(0.15), 'saw', 340 + v * 9, 260, 0.08), 0.03, 0.12, 2), 0.04);
      break;
    }
    case 'concrete':
    case 'tile': {
      const n = env(biquad(noise(make(0.1), s), surface === 'tile' ? 'hp' : 'bp', surface === 'tile' ? 2500 : 1600, 1), 0.001, 0.06, 5);
      mixInto(b, n);
      mixInto(b, env(osc(make(0.06), 'sin', 180, 120), 0.001, 0.05, 4), 0, 0.5);
      break;
    }
    case 'metal': {
      const n = env(biquad(noise(make(0.2), s), 'bp', 2200 + v * 100, 6), 0.001, 0.18, 3);
      mixInto(b, n);
      mixInto(b, env(osc(make(0.2), 'sin', 620 + v * 30, 600), 0.001, 0.18, 3), 0, 0.15);
      break;
    }
    case 'carpet': {
      mixInto(b, env(biquad(noise(make(0.12), s), 'lp', 500), 0.005, 0.1, 3));
      break;
    }
    case 'grass': {
      const n = biquad(noise(make(0.2), s), 'hp', 1500);
      env(n, 0.02, 0.17, 2);
      mixInto(b, n, 0, 0.8);
      mixInto(b, env(biquad(noise(make(0.1), s + 1), 'lp', 300), 0.005, 0.08), 0, 0.6);
      break;
    }
    default: {
      // toprak / çakıl
      const n = biquad(noise(make(0.18), s), 'bp', 1100, 0.7);
      for (let k = 0; k < 6; k++) mixInto(n, env(biquad(noise(make(0.01), s + k), 'hp', 3000), 0.0005, 0.008), 0.01 + k * 0.015, 0.5);
      env(n, 0.003, 0.15, 3);
      mixInto(b, n);
    }
  }
  return norm(b, 0.8);
}

const R = {
  door_open: () => {
    const b = make(1.1);
    const c = osc(make(0.9), 'saw', 220, 150, 0.4);
    biquad(c, 'bp', 700, 4);
    tremolo(c, 23, 0.7);
    env(c, 0.08, 0.8, 1.5);
    mixInto(b, c, 0.05);
    mixInto(b, env(biquad(noise(make(0.1), 5), 'lp', 900), 0.002, 0.09), 0, 0.5);
    return norm(b);
  },
  door_close: () => {
    const b = make(0.5);
    mixInto(b, env(osc(make(0.35), 'sin', 80, 45), 0.002, 0.3, 3));
    mixInto(b, env(biquad(noise(make(0.2), 6), 'lp', 1200), 0.001, 0.15), 0, 0.7);
    mixInto(b, env(biquad(noise(make(0.05), 7), 'hp', 3000), 0.001, 0.04), 0.03, 0.4);
    return norm(b);
  },
  door_slam: () => {
    const b = make(1.0);
    mixInto(b, env(osc(make(0.6), 'sin', 70, 35), 0.001, 0.5, 2));
    mixInto(b, env(biquad(noise(make(0.4), 8), 'lp', 2000), 0.001, 0.3), 0, 1);
    for (let k = 0; k < 5; k++) mixInto(b, env(biquad(noise(make(0.03), 9 + k), 'bp', 2500, 3), 0.001, 0.02), 0.08 + k * 0.05, 0.3);
    return norm(b, 1);
  },
  unlock: () => {
    const b = make(0.35);
    for (const t of [0, 0.12, 0.2]) mixInto(b, env(biquad(noise(make(0.03), t * 100), 'bp', 3200, 4), 0.0005, 0.025), t);
    mixInto(b, env(osc(make(0.06), 'sin', 1600, 1400), 0.001, 0.05), 0.2, 0.2);
    return norm(b, 0.7);
  },
  boards_break: () => {
    const b = make(1.0);
    for (let k = 0; k < 8; k++) mixInto(b, env(biquad(noise(make(0.12), 20 + k), 'bp', 800 + k * 300, 1.5), 0.001, 0.1, 2), k * 0.06, 1 - k * 0.08);
    mixInto(b, env(osc(make(0.3), 'sin', 90, 50), 0.001, 0.25), 0, 0.6);
    return norm(b);
  },
  hammer_hit: () => {
    const b = make(0.4);
    mixInto(b, env(osc(make(0.25), 'sin', 140, 90), 0.001, 0.2, 4));
    mixInto(b, env(biquad(noise(make(0.06), 30), 'bp', 2000, 2), 0.0005, 0.05), 0, 0.8);
    return norm(b);
  },
  chain_cut: () => {
    const b = make(0.8);
    mixInto(b, env(biquad(noise(make(0.05), 31), 'hp', 4000), 0.001, 0.04), 0);
    for (let k = 0; k < 7; k++) mixInto(b, env(biquad(noise(make(0.08), 32 + k), 'bp', 3000 + k * 400, 8), 0.001, 0.07), 0.05 + k * 0.08, 0.7 - k * 0.07);
    return norm(b);
  },
  pliers_cut: () => norm(env(biquad(noise(make(0.12), 33), 'bp', 2600, 3), 0.002, 0.1), 0.7),
  beep_ok: () => {
    const b = make(0.35);
    mixInto(b, env(osc(make(0.12), 'sq', 880, 880, 0.3), 0.005, 0.1, 1));
    mixInto(b, env(osc(make(0.15), 'sq', 1320, 1320, 0.3), 0.005, 0.12, 1), 0.13);
    return norm(biquad(b, 'lp', 4000), 0.5);
  },
  beep_no: () => {
    const b = make(0.5);
    mixInto(b, env(osc(make(0.4), 'sq', 220, 200, 0.3), 0.005, 0.38, 1));
    return norm(biquad(b, 'lp', 2500), 0.5);
  },
  alarm: () => {
    const b = make(3);
    for (let k = 0; k < 6; k++) mixInto(b, env(osc(make(0.45), 'saw', 600, 900, 0.3), 0.02, 0.4, 0.5), k * 0.5);
    return norm(biquad(b, 'lp', 3000), 0.7);
  },
  fuse_in: () => {
    const b = make(0.6);
    mixInto(b, env(biquad(noise(make(0.05), 40), 'bp', 1500, 2), 0.001, 0.04));
    mixInto(b, env(biquad(noise(make(0.3), 41), 'hp', 3000), 0.001, 0.2, 2), 0.08, 0.4);
    mixInto(b, env(osc(make(0.3), 'saw', 60, 60, 0.2), 0.05, 0.25), 0.1);
    return norm(b, 0.8);
  },
  gear_in: () => {
    const b = make(0.7);
    for (let k = 0; k < 6; k++) mixInto(b, env(biquad(noise(make(0.03), 50 + k), 'bp', 1800, 5), 0.001, 0.025), k * 0.07, 0.6);
    mixInto(b, env(osc(make(0.3), 'sin', 120, 80), 0.002, 0.25), 0.4, 0.7);
    return norm(b);
  },
  power_on: () => {
    const b = make(3.0);
    mixInto(b, env(osc(make(0.4), 'sin', 60, 40), 0.001, 0.35), 0, 1);
    const hum = osc(make(2.6), 'saw', 50, 60, 0.3);
    osc(hum, 'saw', 100, 120, 0.15);
    biquad(hum, 'lp', 400);
    env(hum, 1.0, 1.6, 1);
    mixInto(b, hum, 0.3, 0.8);
    for (let k = 0; k < 8; k++) mixInto(b, env(biquad(noise(make(0.03), 60 + k), 'hp', 3000), 0.001, 0.02), 0.4 + k * 0.17, 0.3);
    return norm(b);
  },
  lever_crank: () => {
    const b = make(0.5);
    for (let k = 0; k < 4; k++) mixInto(b, env(biquad(noise(make(0.04), 70 + k), 'bp', 1400, 6), 0.001, 0.03), k * 0.1, 0.7);
    mixInto(b, env(osc(make(0.4), 'saw', 90, 70, 0.3), 0.05, 0.3), 0, 0.5);
    return norm(biquad(b, 'lp', 3500));
  },
  gate_open: () => {
    const b = make(3.5);
    const g = osc(make(3.2), 'saw', 70, 50, 0.6);
    tremolo(g, 11, 0.5);
    biquad(g, 'bp', 400, 2);
    env(g, 0.3, 2.8, 1);
    mixInto(b, g, 0.1);
    mixInto(b, env(biquad(noise(make(3.2), 71), 'bp', 900, 3), 0.3, 2.8, 1), 0.1, 0.4);
    mixInto(b, env(osc(make(0.6), 'sin', 60, 30), 0.001, 0.5), 3.0, 1);
    return norm(b);
  },
  vent_off: () => {
    const b = make(0.9);
    for (let k = 0; k < 5; k++) mixInto(b, env(biquad(noise(make(0.12), 80 + k), 'bp', 2400 - k * 200, 5), 0.001, 0.1), k * 0.11, 0.8 - k * 0.1);
    return norm(b);
  },
  rope_tie: () => norm(env(biquad(noise(make(0.8), 81), 'bp', 600, 0.8), 0.1, 0.6, 1), 0.5),
  rope_climb: () => {
    const b = make(1.5);
    for (let k = 0; k < 5; k++) mixInto(b, env(biquad(noise(make(0.15), 82 + k), 'bp', 500, 1), 0.02, 0.12), k * 0.28, 0.7);
    return norm(b, 0.6);
  },
  stairs: () => {
    const b = make(1.6);
    for (let k = 0; k < 6; k++) mixInto(b, footstep('wood', k), k * 0.22, 0.7);
    return norm(b, 0.7);
  },
  stairs_heavy: () => {
    const b = make(1.8);
    for (let k = 0; k < 5; k++) mixInto(b, env(osc(make(0.25), 'sin', 70, 40), 0.002, 0.22), k * 0.32, 1);
    return norm(b);
  },
  hatch: () => {
    const b = R.door_close();
    return b;
  },
  // toplama sesleri
  pickup_metal: () => norm(env(biquad(noise(make(0.15), 90), 'bp', 3500, 6), 0.001, 0.12), 0.5),
  pickup_small: () => norm(env(biquad(noise(make(0.06), 91), 'bp', 2500, 3), 0.001, 0.05), 0.45),
  pickup_bag: () => norm(env(biquad(noise(make(0.3), 92), 'lp', 1500), 0.02, 0.25, 2), 0.5),
  pickup_cloth: () => norm(env(biquad(noise(make(0.25), 93), 'bp', 1200, 0.6), 0.03, 0.2, 2), 0.4),
  pickup_key: () => {
    const b = make(0.35);
    for (let k = 0; k < 4; k++) mixInto(b, env(osc(make(0.12), 'sin', 3200 + k * 470, 3100 + k * 470, 0.3), 0.001, 0.1, 3), k * 0.04);
    return norm(b, 0.45);
  },
  pickup_card: () => norm(env(biquad(noise(make(0.05), 94), 'hp', 5000), 0.001, 0.04), 0.4),
  pickup_paper: () => norm(env(biquad(noise(make(0.3), 95), 'hp', 2500), 0.02, 0.25, 2), 0.4),
  pickup_heavy: () => {
    const b = make(0.4);
    mixInto(b, env(osc(make(0.3), 'sin', 90, 60), 0.002, 0.25));
    mixInto(b, env(biquad(noise(make(0.1), 96), 'bp', 1500, 3), 0.001, 0.08), 0, 0.5);
    return norm(b, 0.6);
  },
  pickup_toy: () => {
    const b = make(0.4);
    for (const [t, f] of [[0, 1568], [0.08, 2093], [0.16, 1760]]) mixInto(b, env(osc(make(0.2), 'tri', f, f, 0.3), 0.002, 0.18, 3), t);
    return norm(b, 0.4);
  },
  drop: () => {
    const b = make(0.4);
    mixInto(b, env(osc(make(0.15), 'sin', 160, 100), 0.001, 0.12));
    mixInto(b, env(biquad(noise(make(0.1), 97), 'bp', 1800, 2), 0.001, 0.08), 0, 0.8);
    mixInto(b, env(biquad(noise(make(0.05), 98), 'bp', 2200, 2), 0.001, 0.04), 0.12, 0.4);
    return norm(b, 0.8);
  },
  flashlight_click: () => norm(env(biquad(noise(make(0.03), 99), 'bp', 4000, 5), 0.0005, 0.02), 0.4),
  flashlight_die: () => {
    const b = make(0.8);
    for (let k = 0; k < 5; k++) mixInto(b, env(biquad(noise(make(0.02), 100 + k), 'bp', 5000, 5), 0.0005, 0.015), k * 0.12 + Math.random() * 0.05, 0.4);
    return norm(b, 0.4);
  },
  battery_in: () => {
    const b = make(0.5);
    mixInto(b, env(biquad(noise(make(0.04), 101), 'bp', 2000, 3), 0.001, 0.03));
    mixInto(b, env(biquad(noise(make(0.04), 102), 'bp', 3000, 4), 0.001, 0.03), 0.25);
    return norm(b, 0.5);
  },
  bandage: () => norm(env(biquad(noise(make(0.6), 103), 'bp', 1800, 0.8), 0.05, 0.5, 1), 0.4),
  radio_static: () => {
    const b = biquad(noise(make(1.2), 104), 'bp', 2200, 0.6);
    tremolo(b, 7, 0.6);
    return norm(env(b, 0.02, 1.1, 1), 0.5);
  },
  dynamo: () => {
    const b = osc(make(1.0), 'saw', 180, 260, 0.4);
    biquad(b, 'bp', 900, 2);
    mixInto(b, biquad(noise(make(1), 105), 'bp', 2000, 3), 0, 0.2);
    return norm(env(b, 0.05, 0.9, 1), 0.5);
  },
  camera_flash: () => {
    const b = make(1.0);
    mixInto(b, env(biquad(noise(make(0.04), 106), 'bp', 3000, 4), 0.0005, 0.03));
    mixInto(b, env(osc(make(0.9), 'sin', 2000, 6000, 0.15), 0.1, 0.8, 1), 0.05);
    return norm(b, 0.5);
  },
  glow_crack: () => norm(env(biquad(noise(make(0.1), 107), 'bp', 2800, 3), 0.001, 0.08), 0.5),
  lighter_flick: () => {
    const b = make(0.5);
    mixInto(b, env(biquad(noise(make(0.03), 108), 'bp', 4000, 3), 0.0005, 0.02));
    mixInto(b, env(biquad(noise(make(0.4), 109), 'lp', 600), 0.05, 0.35, 1), 0.04, 0.5);
    return norm(b, 0.5);
  },
  music_box: () => {
    const notes = [76, 79, 83, 81, 79, 76, 74, 76, 79, 76, 72, 74, 76, 74, 71, 72];
    const b = make(8.2);
    notes.forEach((n, i) => {
      const f = 440 * Math.pow(2, (n - 69) / 12);
      const t = make(0.9);
      osc(t, 'sin', f * 1.002, f * 0.998, 0.5);
      osc(t, 'sin', f * 2.01, f * 2.0, 0.15);
      env(t, 0.002, 0.85, 4);
      mixInto(b, t, i * 0.5);
    });
    tremolo(b, 0.3, 0.2);
    return norm(b, 0.6);
  },
  recorder_steps: () => {
    const b = make(6.2);
    for (let k = 0; k < 14; k++) mixInto(b, footstep('wood', k), k * 0.42, 0.8);
    biquad(b, 'bp', 1200, 0.6);
    mixInto(b, biquad(noise(make(6.2), 110), 'hp', 3000), 0, 0.03);
    return norm(b, 0.7);
  },
  // yaratıklar
  warden_breath: () => {
    const b = make(3.2);
    for (const [t, d, f] of [[0, 1.2, 500], [1.5, 1.4, 380]]) {
      const n = biquad(noise(make(d), Math.floor(t * 10) + 120), 'bp', f, 1.2);
      biquad(n, 'peak', f * 2.2, 3, 8);
      env(n, 0.3, d - 0.3, 1.5);
      mixInto(b, n, t, t ? 0.9 : 0.7);
      const rasp = osc(make(d), 'saw', 55, 48, 0.08);
      biquad(rasp, 'lp', 300);
      env(rasp, 0.3, d - 0.3, 1.5);
      mixInto(b, rasp, t);
    }
    return norm(b, 0.8);
  },
  warden_attack: () => {
    const b = make(1.6);
    const sc = osc(make(1.4), 'saw', 420, 180, 0.6);
    osc(sc, 'saw', 431, 186, 0.5);
    osc(sc, 'saw', 210, 90, 0.4);
    biquad(sc, 'peak', 900, 3, 10);
    biquad(sc, 'peak', 2400, 4, 8);
    tremolo(sc, 34, 0.5);
    env(sc, 0.02, 1.3, 1.2);
    mixInto(b, sc);
    mixInto(b, env(biquad(noise(make(1.2), 121), 'bp', 1500, 0.8), 0.02, 1.1, 1.5), 0, 0.6);
    return norm(b, 1);
  },
  warden_step: () => {
    const b = make(0.5);
    mixInto(b, env(osc(make(0.35), 'sin', 55, 35), 0.002, 0.3, 3));
    mixInto(b, env(biquad(noise(make(0.12), 122), 'lp', 700), 0.002, 0.1), 0, 0.6);
    return norm(b, 0.9);
  },
  crawler_skitter: () => {
    const b = make(2.0);
    for (let k = 0; k < 40; k++) mixInto(b, env(biquad(noise(make(0.015), 130 + k), 'bp', 2500 + (k % 7) * 400, 5), 0.0005, 0.012), k * 0.048 + (k % 3) * 0.008, 0.3 + (k % 4) * 0.15);
    return norm(b, 0.6);
  },
  crawler_attack: () => {
    const b = make(1.2);
    const s = osc(make(1.0), 'saw', 1200, 2600, 0.5);
    osc(s, 'sq', 1250, 2700, 0.3);
    biquad(s, 'bp', 2200, 2);
    tremolo(s, 45, 0.7);
    env(s, 0.01, 0.95, 1);
    mixInto(b, s);
    return norm(b, 0.9);
  },
  mannequin_attack: () => {
    const b = make(1.0);
    for (let k = 0; k < 10; k++) mixInto(b, env(biquad(noise(make(0.05), 140 + k), 'bp', 3000 + k * 200, 6), 0.0005, 0.04), k * 0.05, 0.8);
    mixInto(b, env(osc(make(0.8), 'tri', 300, 900, 0.3), 0.01, 0.7), 0.1);
    return norm(b, 0.8);
  },
  mannequin_creak: () => {
    const b = make(0.8);
    for (let k = 0; k < 6; k++) mixInto(b, env(biquad(noise(make(0.04), 150 + k), 'bp', 3500 + k * 150, 8), 0.0005, 0.03), k * 0.09 + (k % 2) * 0.02, 0.5);
    return norm(b, 0.5);
  },
  hollow_drone: () => {
    const b = make(4);
    osc(b, 'sin', 55, 55, 0.4);
    osc(b, 'sin', 82.6, 82.4, 0.25);
    osc(b, 'saw', 110.3, 109.7, 0.08);
    mixInto(b, biquad(noise(make(4), 160), 'bp', 700, 4), 0, 0.15);
    tremolo(b, 0.4, 0.4);
    return norm(fadeEdges(b, 0.3), 0.6);
  },
  hollow_attack: () => {
    const b = make(2);
    const w = biquad(noise(make(2), 161), 'bp', 900, 6);
    biquad(w, 'peak', 2000, 5, 10);
    env(w, 0.3, 1.6, 1);
    mixInto(b, w);
    osc(b, 'sin', 40, 30, 0.4);
    return norm(b, 0.8);
  },
  // korku efektleri
  whisper: () => {
    const b = make(2.2);
    for (let k = 0; k < 7; k++) {
      const n = biquad(noise(make(0.25), 170 + k), 'bp', 1800 + (k % 3) * 900, 3);
      biquad(n, 'peak', 3200, 4, 8);
      env(n, 0.05, 0.18, 2);
      mixInto(b, n, k * 0.27 + (k % 2) * 0.05, 0.6);
    }
    return norm(b, 0.5);
  },
  knock: () => {
    const b = make(1.4);
    for (const t of [0, 0.32, 0.6]) {
      mixInto(b, env(osc(make(0.2), 'sin', 130, 90), 0.001, 0.15, 4), t);
      mixInto(b, env(biquad(noise(make(0.05), Math.floor(t * 50) + 180), 'bp', 900, 2), 0.001, 0.04), t, 0.6);
    }
    return norm(b, 0.8);
  },
  radio_garble: () => {
    const b = biquad(noise(make(2.5), 190), 'bp', 1500, 1);
    const v = osc(make(2.5), 'saw', 140, 120, 0.4);
    biquad(v, 'peak', 700, 6, 12);
    biquad(v, 'peak', 1200, 6, 10);
    tremolo(v, 6.5, 0.9);
    mixInto(b, v, 0, 0.9);
    tremolo(b, 13, 0.5);
    return norm(env(b, 0.1, 2.3, 1), 0.6);
  },
  stinger: () => {
    const b = make(2.5);
    for (const f of [146.8, 155.6, 220, 233.1, 311]) {
      const s = osc(make(2.3), 'saw', f, f * 0.985, 0.2);
      mixInto(b, s);
    }
    biquad(b, 'lp', 3500);
    env(b, 0.005, 2.2, 1.6);
    mixInto(b, env(osc(make(0.6), 'sin', 60, 30), 0.001, 0.55), 0, 1.2);
    return norm(b, 1);
  },
  heartbeat: () => {
    const b = make(1.0);
    for (const t of [0, 0.22]) mixInto(b, env(osc(make(0.18), 'sin', 55, 40), 0.005, 0.15, 3), t, t ? 0.7 : 1);
    return norm(b, 0.9);
  },
  distant_scream: () => {
    const b = make(2.5);
    const s = osc(make(2.2), 'saw', 700, 420, 0.4);
    osc(s, 'saw', 712, 428, 0.3);
    biquad(s, 'peak', 1100, 4, 10);
    tremolo(s, 6, 0.4);
    env(s, 0.1, 2.0, 1.3);
    biquad(s, 'lp', 1400);
    mixInto(b, s, 0.1);
    return norm(b, 0.5);
  },
  metal_groan: () => {
    const b = osc(make(3), 'saw', 48, 38, 0.4);
    biquad(b, 'bp', 300, 8);
    tremolo(b, 1.3, 0.6);
    return norm(env(b, 0.6, 2.2, 1), 0.5);
  },
  wood_creak: () => {
    const b = osc(make(1.2), 'saw', 180, 140, 0.4);
    biquad(b, 'bp', 600, 6);
    tremolo(b, 17, 0.8);
    return norm(env(b, 0.15, 0.9, 1.5), 0.4);
  },
  drip: () => {
    const b = make(0.4);
    mixInto(b, env(osc(make(0.08), 'sin', 1400, 2400), 0.001, 0.06, 3));
    return norm(biquad(b, 'lp', 5000), 0.3);
  },
  electric_buzz: () => {
    const b = osc(make(1.5), 'saw', 100, 100, 0.3);
    osc(b, 'sq', 50, 50, 0.1);
    biquad(b, 'bp', 1200, 2);
    for (let i = 0; i < b.length; i++) if (Math.sin(i / 900) > 0.6) b[i] *= 0.1;
    return norm(env(b, 0.02, 1.4, 1), 0.4);
  },
  // arayüz
  ui_hover: () => norm(env(osc(make(0.05), 'sin', 1800, 2200, 0.3), 0.001, 0.04, 3), 0.15),
  ui_click: () => norm(env(biquad(noise(make(0.04), 200), 'bp', 2500, 3), 0.001, 0.03), 0.3),
  ui_toast: () => norm(env(osc(make(0.3), 'sin', 660, 660, 0.4), 0.005, 0.25, 3), 0.2),
  objective: () => {
    const b = make(1.6);
    for (const [t, f] of [[0, 392], [0.18, 523.3], [0.36, 659.3]]) {
      const n = osc(make(1.2), 'sin', f, f, 0.4);
      osc(n, 'sin', f * 2.76, f * 2.76, 0.1);
      env(n, 0.005, 1.1, 3);
      mixInto(b, n, t);
    }
    return norm(b, 0.35);
  },
  hint: () => {
    const b = make(1.0);
    const n = osc(make(1.0), 'sin', 880, 880, 0.3);
    osc(n, 'sin', 1320, 1320, 0.1);
    env(n, 0.01, 0.9, 3);
    mixInto(b, n);
    return norm(b, 0.25);
  },
  join: () => {
    const b = make(0.8);
    for (const [t, f] of [[0, 330], [0.12, 494]]) mixInto(b, env(osc(make(0.5), 'tri', f, f, 0.4), 0.005, 0.45, 3), t);
    return norm(b, 0.3);
  },
};

// Ortam döngüleri
const LOOPS = {
  wind: () => {
    const b = biquad(noise(make(8), 300), 'lp', 600);
    const g = new Float32Array(b.length);
    for (let i = 0; i < b.length; i++) g[i] = 0.55 + 0.45 * Math.sin((i / SR) * 0.4 * Math.PI) * Math.sin((i / SR) * 0.17 * Math.PI * 2 + 1);
    for (let i = 0; i < b.length; i++) b[i] *= g[i];
    mixInto(b, biquad(noise(make(8), 301), 'bp', 1400, 4), 0, 0.12);
    return norm(fadeEdges(b, 0.4), 0.5);
  },
  forest: () => {
    const b = make(8);
    for (let k = 0; k < 14; k++) {
      const t = (k * 0.57) % 7.5;
      const c = osc(make(0.25), 'sin', 4200 + (k % 3) * 300, 4100, 0.3);
      tremolo(c, 60, 0.9);
      env(c, 0.02, 0.2, 2);
      mixInto(b, c, t, 0.2);
    }
    mixInto(b, biquad(noise(make(8), 302), 'lp', 300), 0, 0.15);
    return norm(fadeEdges(b, 0.3), 0.25);
  },
  room: () => {
    const b = osc(make(6), 'sin', 58, 58, 0.3);
    mixInto(b, biquad(noise(make(6), 303), 'lp', 200), 0, 0.5);
    return norm(fadeEdges(b, 0.3), 0.25);
  },
  underground: () => {
    const b = biquad(noise(make(8), 304), 'lp', 140);
    osc(b, 'sin', 41, 41, 0.15);
    return norm(fadeEdges(b, 0.3), 0.45);
  },
  hum: () => {
    const b = osc(make(4), 'saw', 60, 60, 0.2);
    osc(b, 'sin', 120, 120, 0.2);
    biquad(b, 'lp', 600);
    return norm(fadeEdges(b, 0.2), 0.2);
  },
  tension: () => {
    const b = make(8);
    for (const f of [73.4, 77.8, 110]) osc(b, 'saw', f, f * 1.003, 0.15);
    biquad(b, 'lp', 500);
    tremolo(b, 0.25, 0.4);
    return norm(fadeEdges(b, 0.5), 0.4);
  },
};

export function synthesize(name, variant = 0) {
  if (name.startsWith('step_')) return footstep(name.slice(5), variant);
  if (LOOPS[name]) return LOOPS[name]();
  if (R[name]) return R[name]();
  return null;
}

export const SOUND_NAMES = Object.keys(R);
export const LOOP_NAMES = Object.keys(LOOPS);
export const SAMPLE_RATE = SR;
