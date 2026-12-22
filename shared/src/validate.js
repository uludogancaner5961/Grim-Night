// Çözülebilirlik doğrulayıcısı: boş envanterle başlayıp tile düzeyinde erişilebilen her şeyi
// toplayarak oyunun sonuna (kaçış) kadar ulaşılabildiğini kanıtlar.
import { T, SOLID_TILES } from '../constants/tiles.js';
import { GAME } from '../config/game.js';

// opts.pruneLoot: ulaşılamayan isteğe bağlı ganimet (mobilyayla kapanmış köşe vb.) dünyayı geçersiz kılmaz,
// dünyadan çıkarılır. Görev eşyaları için bu geçerli değildir; onlar her zaman ulaşılabilir olmalıdır.
export function validateWorld(W, D, opts = {}) {
  const inv = new Map();
  let power = false;
  let code = false;
  const got = new Set();
  const add = (t, n = 1) => inv.set(t, (inv.get(t) || 0) + n);
  const has = (t, n = 1) => (inv.get(t) || 0) >= n;
  const doorPass = (d) => {
    if (d.hidden && !d.lock) return false;
    if (!d.lock) return true;
    switch (d.lock.type) {
      case 'key':
      case 'tool':
        return has(d.lock.item);
      case 'power':
        return power;
      case 'card':
        return (has('lab_card') && power) || has('special_card');
      case 'code':
        return code;
      default:
        return false;
    }
  };
  const portalPass = (p) => !p.lock || has(p.lock.item);

  let reach = null;
  for (let iter = 0; iter < 60; iter++) {
    reach = flood(W, doorPass, portalPass, false);
    let progress = false;
    for (const it of W.items) {
      if (got.has(it.id)) continue;
      if (itemReachable(W, reach, it)) {
        got.add(it.id);
        add(it.type);
        progress = true;
      }
    }
    if (!power) {
      const fb = W.machines.find((m) => m.type === 'fusebox');
      if (fb && has('fuse', fb.count) && wallReachable(W, reach, fb)) {
        power = true;
        progress = true;
      }
    }
    if (!code) {
      const notes = W.items.filter((i) => i.type === 'code_note').length;
      if (has('code_note', notes) && (!D.needsSymbol || has('mystic_symbol'))) {
        code = true;
        progress = true;
      }
    }
    if (!progress) break;
  }
  const fail = (reason) => ({ ok: false, reason, inv: Object.fromEntries(inv), power, code });
  if (!power) return fail('power never restored');
  if (!code) return fail('code never found');
  if (!has('gate_part', 2)) return fail('gate parts missing: ' + (inv.get('gate_part') || 0));
  const mech = W.machines.find((m) => m.type === 'gate_mech');
  if (!mech || !wallReachable(W, reach, mech)) return fail('gate mechanism unreachable');
  const levers = W.machines.filter((m) => m.type === 'lever');
  if (levers.length !== 2 || !levers.every((l) => wallReachable(W, reach, l))) return fail('levers unreachable');
  // kaçış kapısı açıkken kaçış bölgesine ulaşılabiliyor mu
  const finalReach = flood(W, doorPass, portalPass, true);
  const L = W.levels[W.escape.lvl];
  const escOk = W.escape.tiles.some(([x, z]) => finalReach[W.escape.lvl][L.i(x, z)]);
  if (!escOk) return fail('escape zone unreachable');
  // her kilit açılabilir olmalı
  for (const d of W.doors) {
    if (!d.lock || d.lock.type === 'escape') continue;
    if (!doorPass(d)) return fail('door never openable: ' + JSON.stringify(d.lock));
  }
  for (const p of W.portals) if (!portalPass(p)) return fail('portal never openable: ' + p.kind);
  // bütün eşyalar toplanabilir mi (opsiyonel ganimet dahil)
  const missing = W.items.filter((i) => !got.has(i.id));
  let unreachableLoot = missing.filter((i) => !itemReachable(W, finalReach, i));
  if (unreachableLoot.length && opts.pruneLoot && unreachableLoot.every((i) => i.loot)) {
    const drop = new Set(unreachableLoot.map((i) => i.id));
    if (!W.items.some((i) => i.data && drop.has(i.data.target))) {
      W.items = W.items.filter((i) => !drop.has(i.id));
      W.prunedLoot = drop.size;
      unreachableLoot = [];
    }
  }
  if (unreachableLoot.length) return fail('unreachable items: ' + unreachableLoot.map((i) => i.type).join(','));
  return { ok: true, inv: Object.fromEntries(inv) };
}

function flood(W, doorPass, portalPass, escapeOpen) {
  const out = W.levels.map((L) => new Uint8Array(L.w * L.h));
  const q = [];
  const push = (lvl, x, z) => {
    const L = W.levels[lvl];
    if (!L.inb(x, z)) return;
    const i = L.i(x, z);
    if (out[lvl][i]) return;
    if (SOLID_TILES[L.tiles[i]] || L.block[i]) return;
    const d = L.door[i];
    if (d >= 0) {
      const door = W.doors[d];
      if (door.lock && door.lock.type === 'escape') {
        if (!escapeOpen) return;
      } else if (!doorPass(door)) return;
    }
    out[lvl][i] = 1;
    q.push(lvl, x, z);
  };
  push(W.spawn.lvl, Math.floor(W.spawn.x), Math.floor(W.spawn.z));
  // portal uçlarının çevresindeki tile'lar -> hedef
  const near = new Map();
  for (const p of W.portals) {
    if (!portalPass(p)) continue;
    for (const [from, to] of [[p.a, p.b], [p.b, p.a]]) {
      const L = W.levels[from.lvl];
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!L.inb(from.x + dx, from.z + dz)) continue;
        const k = from.lvl * 1e6 + L.i(from.x + dx, from.z + dz);
        if (!near.has(k)) near.set(k, []);
        near.get(k).push(to);
      }
    }
  }
  for (let qi = 0; qi < q.length; qi += 3) {
    const lvl = q[qi];
    const x = q[qi + 1];
    const z = q[qi + 2];
    push(lvl, x + 1, z);
    push(lvl, x - 1, z);
    push(lvl, x, z + 1);
    push(lvl, x, z - 1);
    const targets = near.get(lvl * 1e6 + W.levels[lvl].i(x, z));
    if (targets) for (const to of targets) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) push(to.lvl, to.x + dx, to.z + dz);
  }
  return out;
}

function itemReachable(W, reach, it) {
  const L = W.levels[it.lvl];
  const R = reach[it.lvl];
  const tx = Math.floor(it.x);
  const tz = Math.floor(it.z);
  const range = GAME.PICKUP_RANGE - 0.35;
  for (let dz = -2; dz <= 2; dz++)
    for (let dx = -2; dx <= 2; dx++) {
      const x = tx + dx;
      const z = tz + dz;
      if (!L.inb(x, z) || !R[L.i(x, z)]) continue;
      if (Math.hypot(x + 0.5 - it.x, z + 0.5 - it.z) <= range) return true;
    }
  return false;
}

export function wallReachable(W, reach, m) {
  const L = W.levels[m.lvl];
  const R = reach[m.lvl];
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = m.x + dx;
    const z = m.z + dz;
    if (L.inb(x, z) && R[L.i(x, z)]) return true;
  }
  return false;
}

export { T };
