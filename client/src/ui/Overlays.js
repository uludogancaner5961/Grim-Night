// Oyun içi kaplamalar: envanter (sürükle-bırak, kullan, bırak, ver), not/günlük, harita, tuş takımı, duraklatma menüsü.
import { ITEMS, ITEM_CATEGORY, EV, GAME, SYMBOLS, T, ZONE_NAME } from '@grim/shared';
import { h, btn } from './dom.js';
import { icon } from '../items/icons.js';
import { settingsPanel } from './SettingsPanel.js';
import { audio } from '../audio/AudioEngine.js';
import { PFLAGS } from '../multiplayer/EntityViews.js';

class Overlay {
  constructor(g) {
    this.g = g;
    this.open = false;
    this.el = null;
  }
  mount(content) {
    this.el = h('div', { class: 'overlay', onmousedown: (e) => {
      if (e.target === this.el) this.g.closeOverlays();
    } }, content);
    document.getElementById('ui').append(this.el);
    this.open = true;
  }
  hide() {
    if (!this.open) return;
    this.el?.remove();
    this.el = null;
    this.open = false;
  }
  destroy() {
    this.hide();
  }
}

// ---------------- ENVANTER ----------------
export class InventoryUI extends Overlay {
  constructor(g) {
    super(g);
    this.focus = 0;
  }

  show() {
    this.focus = this.g.selected;
    this.panel = h('div', { class: 'panel inv' });
    this.mount(this.panel);
    this.render();
  }

  refresh() {
    if (this.open) this.render();
  }

  nearbyPlayers() {
    const p = this.g.player;
    const out = [];
    for (const r of this.g.remotes.map.values()) {
      if (!r.cur || r.cur.lvl !== p.lvl || r.flags & PFLAGS.dead) continue;
      if (Math.hypot(r.cur.x - p.x, r.cur.z - p.z) <= GAME.GIVE_RANGE) out.push(r);
    }
    return out;
  }

  render() {
    const g = this.g;
    const inv = g.inv;
    const slotEl = (i) => {
      const s = inv[i];
      const el = h('div', { class: 'islot' + (i < 5 ? ' quick' : '') + (i === this.focus ? ' sel' : ''), 'data-i': i, tabindex: 0 });
      if (i < 5) el.append(h('span', { class: 'k', text: String(i + 1) }));
      if (s) {
        el.append(h('img', { src: icon(s.type), alt: ITEMS[s.type].name, draggable: 'false' }));
        if (s.count > 1) el.append(h('span', { class: 'n', text: '×' + s.count }));
        else if (s.charges != null) el.append(h('span', { class: 'n', text: String(s.charges) }));
      }
      el.addEventListener('pointerdown', (e) => this.startDrag(e, i));
      el.addEventListener('dblclick', () => this.use(i));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.use(i);
      });
      return el;
    };
    const grid1 = h('div', { class: 'grid' }, ...[0, 1, 2, 3, 4].map(slotEl));
    const grid2 = h('div', { class: 'grid' }, ...Array.from({ length: GAME.INVENTORY_BAG }, (_, k) => slotEl(5 + k)));
    const used = inv.filter(Boolean).length;
    const left = h('div', {},
      h('h2', { text: 'Envanter' }),
      h('div', { class: 'cap', text: `${used}/${inv.length} yuva dolu. Eşyaları sürükleyip bırak; çift tık ile kullan. Hareket envanter açıkken durur.` }),
      h('div', { class: 'sec', text: 'Hızlı yuvalar (1-5)' }), grid1,
      h('div', { class: 'sec', text: 'Çanta' }), grid2,
    );
    this.panel.replaceChildren(left, this.detail());
  }

  detail() {
    const g = this.g;
    const s = g.inv[this.focus];
    const box = h('div', { class: 'detail' });
    if (!s) {
      box.append(h('div', { class: 'big' }), h('p', { text: 'Ayrıntıları görmek için bir eşya seç.' }));
      return box;
    }
    const def = ITEMS[s.type];
    box.append(
      h('div', { class: 'big' }, h('img', { src: icon(s.type), alt: '' })),
      h('div', { class: 'cat', text: ITEM_CATEGORY[def.category] }),
      h('h3', { text: def.name + (s.count > 1 ? ` ×${s.count}` : '') }),
      h('p', { text: def.desc }),
      h('p', { text: def.purpose, style: { color: '#e4e1d8' } }),
    );
    if (s.charges != null) box.append(h('p', { text: `Kalan kullanım: ${s.charges}` }));
    const acts = h('div', { class: 'acts' });
    acts.append(btn('Kullan', () => this.use(this.focus), 'small primary'));
    acts.append(btn('Yere bırak', () => {
      g.net.emit(EV.INV_DROP, { slot: this.focus });
    }, 'small'));
    if (s.count > 1) acts.append(btn('Hepsini bırak', () => g.net.emit(EV.INV_DROP, { slot: this.focus, all: true }), 'small ghost'));
    if (this.focus >= 5) {
      acts.append(btn('Hızlı yuvaya taşı', () => {
        const free = g.inv.slice(0, 5).findIndex((x) => !x);
        g.net.emit(EV.INV_MOVE, { from: this.focus, to: free >= 0 ? free : g.selected });
      }, 'small ghost'));
    }
    box.append(acts);
    const near = this.nearbyPlayers();
    box.append(h('div', { class: 'cap', text: near.length ? 'Yakındaki oyunculara ver:' : 'Eşya vermek için bir takım arkadaşına 3,5 m yaklaş.' }));
    if (near.length) {
      box.append(h('div', { class: 'givebox' }, ...near.map((r) => btn(r.info.name, () => g.net.emit(EV.INV_GIVE, { slot: this.focus, to: r.id }), 'small teal'))));
    }
    return box;
  }

  use(i) {
    const s = this.g.inv[i];
    if (!s) return;
    if (s.type === 'flashlight') {
      this.g.toggleFlashlight();
      return;
    }
    this.g.net.emit(EV.INV_USE, { slot: i });
    const def = ITEMS[s.type];
    if (['heal', 'battery', 'charge'].includes(def.use)) this.g.closeOverlays();
  }

  startDrag(e, i) {
    if (e.button !== 0) return;
    this.focus = i;
    const s = this.g.inv[i];
    const startX = e.clientX;
    const startY = e.clientY;
    let ghost = null;
    let over = null;
    const move = (ev) => {
      if (!s) return;
      if (!ghost && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 5) {
        ghost = h('img', { class: 'drag-ghost', src: icon(s.type), alt: '' });
        document.body.append(ghost);
      }
      if (ghost) {
        ghost.style.left = ev.clientX + 'px';
        ghost.style.top = ev.clientY + 'px';
        const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.islot');
        if (over && over !== t) over.classList.remove('over');
        over = t;
        if (over) over.classList.add('over');
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      ghost?.remove();
      if (ghost && over) {
        const to = Number(over.dataset.i);
        if (to !== i) {
          this.g.net.emit(EV.INV_MOVE, { from: i, to });
          audio.uiSound('ui_click');
          this.focus = to;
        }
      } else this.render();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }
}

// ---------------- NOT / GÜNLÜK ----------------
export class NoteOverlay extends Overlay {
  show(e) {
    this.hide();
    this.g.ignoreUnlock = true;
    this.g.input.unlock();
    const note = h('div', { class: 'note' });
    if (e.kind === 'code') {
      note.append(h('h3', { text: e.title }));
      note.append(h('p', { text: e.symbols ? 'Kâğıtta tuhaf semboller var. Belki bir yerde anlamları yazılıdır…' : 'Aceleyle yazılmış rakamlar:' }));
      const digits = h('div', { class: 'digits' });
      for (let i = 0; i < e.length; i++) {
        const d = e.digits.find((x) => x.pos === i);
        digits.append(h('span', { class: d ? '' : 'blank', text: d ? (e.symbols ? SYMBOLS[d.digit] : String(d.digit)) : '?' }));
      }
      note.append(digits);
      if (e.digits.length < e.length) note.append(h('p', { class: 'clue', text: 'Şifrenin geri kalanı başka bir notta olmalı.' }));
    } else {
      note.append(h('h3', { text: e.title }), h('p', { text: e.text }));
      if (e.clue) note.append(h('p', { class: 'clue', text: e.clue }));
    }
    note.append(h('div', { class: 'close', text: 'Kapatmak için ESC ya da boş alana tıkla' }));
    audio.play('pickup_paper', { volume: 0.6 });
    this.mount(note);
  }
}

// ---------------- HARİTA ----------------
export class MapOverlay extends Overlay {
  // Eski harita bütün haritayı, harita parçaları yalnızca kendi bölgelerini açar
  reveal(e) {
    this.full ||= !!e.full || !e.zones;
    this.zones ||= new Set();
    for (const z of e.zones || []) this.zones.add(z);
  }

  known() {
    return !!this.full || !!this.zones?.size;
  }

  show() {
    this.hide();
    this.g.ignoreUnlock = true;
    this.g.input.unlock();
    const g = this.g;
    const p = g.player;
    const L = g.W.levels[p.lvl];
    const c = h('canvas', { width: L.w * 4, height: L.h * 4 });
    const x = c.getContext('2d');
    x.fillStyle = '#c9b48a';
    x.fillRect(0, 0, c.width, c.height);
    const col = {
      [T.TREE]: '#5f6b48', [T.GRASS]: '#c4b084', [T.PATH]: '#a88a5c', [T.WALL]: '#3b2a1a', [T.ROCK]: '#8e7a58',
      [T.DIRT]: '#a38c64', [T.FENCE]: '#2a2018', [T.WOOD]: '#d8c49a', [T.TILE]: '#d8c8a2', [T.CONCRETE]: '#cdbb94', [T.CARPET]: '#d2b48a', [T.METAL]: '#c0ae88',
    };
    const seen = (i) => this.full || this.zones?.has(L.zone[i]);
    for (let z = 0; z < L.h; z++)
      for (let xx = 0; xx < L.w; xx++) {
        const i = L.i(xx, z);
        if (!seen(i)) {
          x.fillStyle = '#ad9a73';
          x.fillRect(xx * 4, z * 4, 4, 4);
          continue;
        }
        const t = L.tiles[i];
        if (t === T.GRASS) continue;
        x.fillStyle = col[t] || '#c4b084';
        x.fillRect(xx * 4, z * 4, 4, 4);
      }
    // eskitme
    for (let k = 0; k < 120; k++) {
      x.fillStyle = `rgba(90,60,20,${Math.random() * 0.08})`;
      x.beginPath();
      x.arc(Math.random() * c.width, Math.random() * c.height, 10 + Math.random() * 60, 0, Math.PI * 2);
      x.fill();
    }
    x.font = 'bold 22px Georgia';
    x.fillStyle = '#3a2410';
    x.textAlign = 'center';
    for (const b of g.W.buildings) {
      if (b.lvl !== p.lvl) continue;
      if (!seen(L.i(Math.floor(b.x + b.w / 2), Math.floor(b.z + b.h / 2)))) continue;
      const name = { mansion: 'Malikâne', hospital: 'Hastane', warehouse: 'Depo', lab: 'Laboratuvar', basement: 'Bodrum', cellar: 'Mahzen', house: '', secret: '?', family: 'Ev', apartment: 'Apartman', garage: 'Garaj', ruin: 'Yıkık ev', cabin: 'Kulübe', house_basement: 'Bodrum' }[b.kind];
      if (name) x.fillText(name, (b.x + b.w / 2) * 4, (b.z + b.h / 2) * 4);
    }
    // kendi konumun
    x.fillStyle = '#b3121e';
    x.beginPath();
    x.arc(p.x * 4, p.z * 4, 9, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = '#b3121e';
    x.lineWidth = 3;
    x.beginPath();
    x.moveTo(p.x * 4, p.z * 4);
    x.lineTo(p.x * 4 - Math.sin(p.yaw) * 26, p.z * 4 - Math.cos(p.yaw) * 26);
    x.stroke();
    const L0 = g.W.levels[p.lvl];
    const here = ZONE_NAME[L0.zone[L0.i(Math.floor(p.x), Math.floor(p.z))]];
    this.mount(h('div', { class: 'panel mapov' }, h('div', { class: 'head', style: { display: 'flex', justifyContent: 'space-between', marginBottom: '12px' } }, h('h3', { class: 'screen-title', style: { fontSize: '20px' }, text: (this.full ? 'Eski harita' : 'Harita parçaları') + (p.lvl === 0 ? '' : ' — yeraltı') }), h('span', { class: 'muted', text: 'Buradasın: ' + here })), c));
    audio.play('pickup_paper', { volume: 0.6 });
  }
}

// ---------------- TUŞ TAKIMI ----------------
export class KeypadOverlay extends Overlay {
  show(machine, length) {
    this.hide();
    this.g.ignoreUnlock = true;
    this.g.input.unlock();
    this.machine = machine;
    this.len = length;
    this.code = '';
    this.scr = h('div', { class: 'scr', text: '_'.repeat(length) });
    const keys = h('div', { class: 'keys' });
    const press = (k) => {
      audio.play('beep_ok', { volume: 0.15, rate: 2 });
      if (k === 'C') this.code = '';
      else if (k === 'OK') return this.submit();
      else if (this.code.length < this.len) this.code += k;
      this.scr.className = 'scr';
      this.scr.textContent = (this.code + '_'.repeat(this.len)).slice(0, this.len);
    };
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK']) keys.append(h('button', { onclick: () => press(k), text: k }));
    this.onKey = (e) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Enter') press('OK');
      else if (e.key === 'Backspace') {
        this.code = this.code.slice(0, -1);
        this.scr.textContent = (this.code + '_'.repeat(this.len)).slice(0, this.len);
      }
    };
    window.addEventListener('keydown', this.onKey);
    this.mount(h('div', { class: 'panel keypad' }, h('h3', { class: 'screen-title', style: { fontSize: '18px', marginBottom: '12px' }, text: 'Çekirdek erişimi' }), this.scr, keys));
  }
  submit() {
    if (this.code.length !== this.len) return;
    this.g.net.emit(EV.GAME_KEYPAD, { machine: this.machine, code: this.code });
  }
  result(ok) {
    if (!this.open) return;
    if (ok) {
      this.scr.className = 'scr ok';
      this.scr.textContent = 'AÇIK';
      setTimeout(() => this.g.closeOverlays(), 900);
    } else {
      this.scr.className = 'scr bad';
      this.scr.textContent = 'HATA';
      this.code = '';
    }
  }
  hide() {
    if (this.onKey) window.removeEventListener('keydown', this.onKey);
    this.onKey = null;
    super.hide();
  }
}

// ---------------- DURAKLATMA ----------------
export class PauseMenu extends Overlay {
  show() {
    if (this.open || this.g.over) return;
    const body = h('div', { class: 'panel pause' });
    const main = () => {
      body.replaceChildren(
        h('h2', { class: 'screen-title', style: { marginBottom: '14px' }, text: 'Duraklatıldı' }),
        h('p', { class: 'muted', style: { margin: '0 0 12px', fontSize: '13.5px' }, text: 'Oyun diğer oyuncular için devam ediyor. Dikkatli ol.' }),
        btn('Oyuna dön', () => this.g.closeOverlays(), 'primary'),
        btn('Ayarlar', () => sub('Ayarlar', settingsPanel({ voice: this.g.voice }))),
        btn('Ses ayarları', () => sub('Ses ayarları', settingsPanel({ voice: this.g.voice }), true)),
        btn('Kontroller', () => sub('Kontroller', controls())),
        btn('Oyundan ayrıl', () => this.g.app.leaveRoom(), 'danger'),
      );
    };
    const sub = (title, content, audioOnly) => {
      if (audioOnly) {
        for (const grp of content.querySelectorAll('.group')) {
          const t = grp.querySelector('h4')?.textContent;
          if (t !== 'Ses' && t !== 'Sesli sohbet') grp.remove();
        }
      }
      body.replaceChildren(h('div', { class: 'head', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' } }, h('h2', { class: 'screen-title', style: { fontSize: '22px' }, text: title }), btn('Geri', main, 'small ghost')), h('div', { style: { maxHeight: '64vh', overflow: 'auto', paddingRight: '6px' } }, content));
    };
    main();
    this.mount(body);
  }
}

export function controls() {
  const rows = [
    ['W A S D', 'Hareket'], ['Fare', 'Etrafa bak'], ['Shift', 'Koş (gürültülü)'], ['Ctrl / C', 'Eğil (sessiz)'],
    ['E', 'Topla / etkileşim / saklan'], ['R', 'Kolu sabitle'], ['F', 'El feneri'], ['I / Tab', 'Envanter'],
    ['H', 'İpucu'], ['M', 'Harita (bulduysan)'], ['G', 'Seçili eşyayı bırak'], ['1-5 / Tekerlek', 'Hızlı yuva'], ['Sol tık', 'Seçili eşyayı kullan'],
    ['X', 'Eylemi iptal et'], ['V', 'Bas-konuş'], ['T', 'Telsizle konuş'], ['ESC', 'Menü'],
  ];
  return h('div', { style: { display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '10px 18px', alignItems: 'center' } }, ...rows.flatMap(([k, d]) => [h('span', { class: 'kbd', style: { justifySelf: 'start' }, text: k }), h('span', { class: 'muted', text: d })]));
}
