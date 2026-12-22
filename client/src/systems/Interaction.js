// Nişangâh hedefleme: bakılan yöndeki en uygun etkileşim nesnesini bulur (eşya, kapı, geçit, makine, saklanma yeri).
import * as THREE from 'three';
import { GAME, ITEMS, lineOfSight } from '@grim/shared';
import { wallMount } from '../world/fixtures.js';

const HIDE_NAME = { wardrobe: 'Dolaba saklan', locker: 'Dolaba saklan', bed: 'Yatağın altına gir', table: 'Masanın altına gir', corner: 'Karanlık köşeye sinip saklan', bush: 'Çalıların arasına saklan' };

export class Interaction {
  constructor(game) {
    this.g = game;
    this.target = null;
    this.dir = new THREE.Vector3();
  }

  candidates(p) {
    const g = this.g;
    const W = g.W;
    const out = [];
    const lvl = p.lvl;
    const ly = GAME.LEVEL_Y[lvl];
    const near = (x, z, r) => Math.abs(x - p.x) < r && Math.abs(z - p.z) < r;
    for (const v of g.world.items.values()) {
      const it = v.userData.item;
      if (it.lvl !== lvl || !near(it.x, it.z, 3)) continue;
      out.push({ kind: 'item', id: it.id, x: it.x, y: ly + it.y + 0.05, z: it.z, range: GAME.PICKUP_RANGE, r: 0.28, it });
    }
    for (const d of W.doors) {
      if (d.lvl !== lvl || !near(d.x + 0.5, d.z + 0.5, 3)) continue;
      out.push({ kind: 'door', id: d.id, x: d.x + 0.5, y: ly + 1.1, z: d.z + 0.5, range: GAME.INTERACT_RANGE, r: 0.6, d });
    }
    for (const P of W.portals) {
      for (const e of [P.a, P.b]) {
        if (e.lvl !== lvl || !near(e.x + 0.5, e.z + 0.5, 3.2)) continue;
        out.push({ kind: 'portal', id: P.id, x: e.x + 0.5, y: ly + 0.6, z: e.z + 0.5, range: GAME.INTERACT_RANGE + 0.4, r: 0.75, P, end: e });
      }
    }
    for (const m of W.machines) {
      if (m.lvl !== lvl || !near(m.x + 0.5, m.z + 0.5, 3.5)) continue;
      const wm = m.type === 'shrine' ? { x: m.x + 1, z: m.z + 0.5 } : wallMount(m.x, m.z, m.face);
      out.push({ kind: 'machine', id: m.id, x: wm.x, y: ly + (m.type === 'shrine' ? 1.1 : 1.3), z: wm.z, range: GAME.INTERACT_RANGE + 0.5, r: 0.4, m });
    }
    for (const h of W.hides) {
      if (h.lvl !== lvl || !near(h.x, h.z, 3)) continue;
      out.push({ kind: 'hide', id: h.id, x: h.x, y: ly + (h.type === 'bed' || h.type === 'table' ? 0.5 : 1.0), z: h.z, range: 2.2, r: 0.6, h });
    }
    return out;
  }

  update(p, camera) {
    if (p.hidden >= 0) {
      this.target = { kind: 'unhide' };
      return this.target;
    }
    camera.getWorldDirection(this.dir);
    const cp = camera.position;
    const L = this.g.W.levels[p.lvl];
    let best = null;
    let bestScore = Infinity;
    for (const c of this.candidates(p)) {
      const dx = c.x - cp.x;
      const dy = c.y - cp.y;
      const dz = c.z - cp.z;
      const dist = Math.hypot(dx, dy, dz);
      const flat = Math.hypot(c.x - p.x, c.z - p.z);
      if (flat > c.range + 0.2) continue;
      const along = (dx * this.dir.x + dy * this.dir.y + dz * this.dir.z);
      if (along <= 0.05) continue;
      const perp = Math.sqrt(Math.max(0, dist * dist - along * along));
      const tol = c.r + along * 0.12;
      if (perp > tol) continue;
      if (c.kind !== 'door' && c.kind !== 'machine' && !lineOfSight(L, this.g.doorState, p.x, p.z, c.x, c.z)) continue;
      const score = perp / tol + along * 0.08 + (c.kind === 'item' ? -0.25 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    this.target = best;
    return best;
  }

  // HUD için açıklama
  describe(t) {
    const g = this.g;
    if (!t) return null;
    if (t.kind === 'unhide') return { key: 'E', text: 'Saklandığın yerden çık' };
    if (t.kind === 'item') return { key: 'E', text: 'Al: ' + ITEMS[t.it.type].name, accent: ITEMS[t.it.type].accent };
    if (t.kind === 'door') {
      const ds = g.doorDyn[t.id];
      const d = t.d;
      if (ds.hidden) return { key: 'E', text: 'Havalandırma ızgarasını incele' };
      if (ds.lock) {
        const l = d.lock;
        if (l.type === 'key') return { key: 'E', text: `Kilitli — ${ITEMS[l.item].name}`, locked: true, have: g.hasItem(l.item) };
        if (l.type === 'tool') return { key: 'E', text: l.look === 'boards' ? 'Tahtalarla kapatılmış' : l.look === 'chain' ? 'Zincirle kilitli' : 'Kilitli', locked: true, have: g.hasItem(l.item) };
        if (l.type === 'power') return { key: 'E', text: g.power ? 'Elektronik kilit (aç)' : 'Elektronik kilit — elektrik yok', locked: true };
        if (l.type === 'card') return { key: 'E', text: 'Kart okuyucu', locked: true, have: g.hasItem('lab_card') || g.hasItem('special_card') };
        if (l.type === 'code') return { key: 'E', text: 'Şifreli kapı — tuş takımı', locked: true };
        if (l.type === 'escape') return { key: 'E', text: 'Kaçış kapısı (mekanizma gerekli)', locked: true };
      }
      return { key: 'E', text: ds.open ? 'Kapıyı kapat' : 'Kapıyı aç' };
    }
    if (t.kind === 'portal') {
      const locked = g.portalDyn[t.id];
      const P = t.P;
      if (locked) {
        if (P.kind === 'well') return { key: 'E', text: t.end === P.a ? 'Kuyuya in (halat gerekli)' : 'Yukarı tırman — halat yok', locked: true, have: g.hasItem('rope') };
        return { key: 'E', text: 'Zincirli kapak', locked: true, have: g.hasItem('pliers') };
      }
      const down = t.end.lvl === 0;
      const name = P.kind === 'well' ? (down ? 'Halatla kuyuya in' : 'Halata tırman') : P.kind === 'hatch' ? (down ? 'Kapaktan aşağı in' : 'Merdivenden yukarı çık') : down ? 'Merdivenden aşağı in' : 'Merdivenden yukarı çık';
      return { key: 'E', text: name };
    }
    if (t.kind === 'machine') {
      const m = t.m;
      const mv = g.machineDyn[m.id] || {};
      if (m.type === 'generator') {
        const need = ['cable', 'fuel_can', 'valve_handle'];
        return { key: 'E', text: mv.done ? 'Jeneratör çalışıyor · fener şarj et' : `Jeneratör (${mv.progress || 0}/3: kablo, yakıt, vana kolu)`, have: !mv.done && need.some((t) => g.hasItem(t)) };
      }
      if (m.type === 'fusebox') return { key: 'E', text: mv.done ? 'Sigorta kutusu (çalışıyor)' : `Sigorta tak (${mv.progress || 0}/${m.count})`, have: g.hasItem('fuse') };
      if (m.type === 'gate_mech') return { key: 'E', text: mv.done ? 'Mekanizma hazır' : `Mekanizma parçası tak (${mv.progress || 0}/${m.count})`, have: g.hasItem('gate_part') };
      if (m.type === 'keypad') return { key: 'E', text: 'Tuş takımını kullan' };
      if (m.type === 'lever') {
        const alt = g.hasItem('hammer') || g.hasItem('rope');
        return { key: 'E', hold: true, text: 'Kolu çek (basılı tut)', alt: alt && !mv.jammed ? 'R: Kolu sabitle (gürültülü)' : null };
      }
      if (m.type === 'shrine') return { key: 'E', text: g.hasItem('medallion') ? 'Madalyonu sunağa yerleştir' : g.hasItem('ritual_doll') ? 'Bebeği sunakta yak' : 'Eski taş sunağı incele' };
    }
    if (t.kind === 'hide') return { key: 'E', text: HIDE_NAME[t.h.type] || 'Saklan' };
    return null;
  }
}
