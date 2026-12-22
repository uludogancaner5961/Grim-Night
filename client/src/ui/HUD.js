// Oyun içi HUD: sol alt sağlık/dayanıklılık/durum, alt orta etkileşim + hızlı yuvalar, sağ alt pil,
// sağ üst ipucu butonu + oyuncu sayısı + görevler. Bildirimler, ipucu paneli, kanal çubuğu, ölüm ekranı.
import { ITEMS, CREATURE_INFO, EV } from '@grim/shared';
import { h, toast, ICONS } from './dom.js';
import { icon } from '../items/icons.js';
import { settings } from '../core/Settings.js';

export class HUD {
  constructor(game) {
    this.g = game;
    this.root = h('div', { class: 'hud' });
    this.cross = h('div', { class: 'crosshair' });
    this.zone = h('div', { class: 'zone' });
    this.fps = h('div', { class: 'fps' });
    // sol alt
    this.hpBar = this.meter('hp');
    this.stBar = this.meter('st');
    this.hpVal = h('span', { text: '100' });
    this.stVal = h('span', { text: '100' });
    this.status = h('div', { class: 'status calm' }, h('i'), h('span', { text: 'Sakin' }));
    this.vitals = h(
      'div',
      { class: 'vitals' },
      this.status,
      h('div', { class: 'mrow' }, h('span', { html: ICONS.heart }), this.hpBar.el, this.hpVal),
      h('div', { class: 'mrow' }, h('span', { html: ICONS.lung }), this.stBar.el, this.stVal),
    );
    // sağ alt pil
    this.cells = [0, 1, 2, 3, 4].map(() => h('b'));
    this.cell = h('div', { class: 'cell' }, ...this.cells);
    this.batPct = h('div', { class: 'pct', text: '100%' });
    this.batLbl = h('div', { class: 'lbl', text: 'El feneri kapalı · F' });
    this.battery = h('div', { class: 'battery' }, h('div', {}, this.batPct, this.batLbl), this.cell);
    // alt orta
    this.prompt = h('div', { class: 'prompt' });
    this.channelEl = h('div', { class: 'channel', style: { display: 'none' } });
    this.chLabel = h('div', { class: 'l' });
    this.chBar = this.meter('ch');
    this.channelEl.append(this.chLabel, this.chBar.el);
    this.slots = [];
    this.hotbar = h('div', { class: 'hotbar' });
    for (let i = 0; i < 5; i++) {
      const s = h('div', { class: 'slot' }, h('span', { class: 'k', text: String(i + 1) }));
      this.slots.push(s);
      this.hotbar.append(s);
    }
    this.selName = h('div', { class: 'selname' });
    this.bottom = h('div', { class: 'bottom' }, this.channelEl, this.prompt, this.selName, this.hotbar);
    // sağ üst
    this.hintBtn = h('button', { class: 'hintbtn', title: 'İpucu al (H)', onclick: () => this.g.net.emit(EV.GAME_HINT, {}) }, h('span', { class: 'kbd', text: 'H' }), 'İpucu');
    this.players = h('div', { class: 'chip' }, h('span', { html: ICONS.people }), h('span', { text: '1' }));
    this.voiceChip = h('div', { class: 'chip voice' }, h('span', { html: ICONS.mic }), h('span', { text: 'Mikrofon kapalı' }));
    this.objEl = h('div', { class: 'objectives' });
    this.topright = h('div', { class: 'topright' }, h('div', { class: 'tr-row' }, this.voiceChip, this.players, this.hintBtn), this.objEl);
    this.hintPanel = h('div', { class: 'hintpanel' }, h('div', { class: 't' }), h('div', { class: 'r' }));
    // sol üst: takım hakkı + tehdit aşaması + beni izleyenler (küçük ve sakin)
    this.teamPips = h('span', { class: 'pips' });
    this.teamText = h('span', { class: 'tt', text: 'TAKIM HAKKI: 5/5' });
    this.teamEl = h('div', { class: 'teamlives', role: 'status' }, this.teamText, this.teamPips);
    this.threatName = h('span', { class: 'tn', text: 'Keşif' });
    this.threatBar = h('i');
    this.threatEl = h('div', { class: 'threat p0', title: 'Tehdit aşaması' }, h('span', { class: 'dot' }), this.threatName, h('span', { class: 'tb' }, this.threatBar));
    this.watchEl = h('div', { class: 'watchers' });
    this.teamBox = h('div', { class: 'teamhud' }, this.teamEl, this.threatEl, this.watchEl);
    this.root.append(this.teamBox);
    this.root.append(this.zone, this.fps, this.cross, this.vitals, this.battery, this.bottom, this.topright, this.hintPanel);
    document.getElementById('ui').append(this.root);
    this.hpShown = 100;
  }

  meter(kind) {
    const lag = h('i', { class: 'lag', style: { width: '100%' } });
    const v = h('i', { class: 'v', style: { width: '100%' } });
    const el = h('div', { class: 'meter ' + kind }, lag, v);
    return { el, set: (p) => {
      v.style.width = Math.max(0, Math.min(100, p)) + '%';
      lag.style.width = Math.max(0, Math.min(100, p)) + '%';
    } };
  }

  setVitals(st, status) {
    const hp = (st.hp / (st.maxHp || 100)) * 100;
    this.hpBar.set(hp);
    this.hpVal.textContent = String(Math.max(0, Math.round(st.hp)));
    this.hpBar.el.classList.toggle('low', hp < 30);
    this.setStatus(status);
    // pil
    const bat = Math.max(0, st.bat);
    this.batPct.textContent = Math.round(bat) + '%';
    const lit = Math.ceil(bat / 20);
    this.cells.forEach((c, i) => c.classList.toggle('off', i >= lit));
    this.cell.classList.toggle('low', bat < 20);
    const p = this.g.player;
    this.cell.classList.toggle('dark', !p.flashOn);
    const hasFl = this.g.hasItem('flashlight');
    this.batLbl.textContent = !hasFl ? 'El feneri yok' : bat <= 0 ? 'Pil bitti' : p.flashOn ? 'El feneri açık' : 'El feneri kapalı · F';
  }

  setStatus(s) {
    if (!s) return;
    this.status.className = 'status ' + s.tone;
    this.status.lastChild.textContent = s.text[0] + s.text.slice(1).toLocaleLowerCase('tr');
  }

  setChannel(ch) {
    if (!ch) {
      this.channelEl.style.display = 'none';
      return;
    }
    this.channelEl.style.display = '';
    this.chLabel.textContent = ch.label + '  (X: iptal)';
    this.chStart = performance.now() / 1000 - ch.t;
    this.chTotal = ch.total;
  }

  setHotbar(inv, sel) {
    for (let i = 0; i < 5; i++) {
      const s = this.slots[i];
      const it = inv[i];
      s.classList.toggle('sel', i === sel);
      s.querySelector('img')?.remove();
      s.querySelector('.n')?.remove();
      if (it) {
        s.append(h('img', { src: icon(it.type), alt: ITEMS[it.type].name }));
        if (it.count > 1) s.append(h('span', { class: 'n', text: '×' + it.count }));
        else if (it.charges != null) s.append(h('span', { class: 'n', text: String(it.charges) }));
      }
    }
    const it = inv[sel];
    this.selName.textContent = it ? ITEMS[it.type].name + (it.type === 'flashlight' ? '' : '  ·  Sol tık: kullan') : '';
  }

  setObjectives(list, doneId) {
    this.objEl.replaceChildren();
    const req = list.filter((o) => o.required);
    const opt = list.filter((o) => !o.required && !o.done);
    const doneCount = req.filter((o) => o.done).length;
    this.objEl.append(h('h5', {}, 'Görevler', h('small', { text: `${doneCount}/${req.length}` })));
    // tamamlanmamış ilk 4 zorunlu + tamamlanmış son 1
    const pending = req.filter((o) => !o.done);
    const shown = [...req.filter((o) => o.done).slice(-1), ...pending.slice(0, 4), ...opt.slice(0, 1)];
    for (const o of shown) {
      const prog = o.count ? ` (${o.progress || 0}/${o.count})` : '';
      this.objEl.append(h('div', { class: 'obj' + (o.done ? ' done' : '') + (!o.required ? ' opt' : '') }, h('span', { class: 'b' }), h('span', {}, o.text, o.count && !o.done ? h('span', { class: 'prog', text: prog }) : null, !o.required ? ' (isteğe bağlı)' : null)));
    }
    void doneId;
  }

  setPlayers(n) {
    this.players.lastChild.textContent = String(n);
  }

  setSpeaking(speaking, state) {
    const label = state === 'live' ? (speaking ? 'Konuşuyorsun' : settings.get('pushToTalk') ? 'Bas-konuş: V' : 'Mikrofon açık') : state === 'denied' ? 'Mikrofon izni yok' : state === 'unsupported' ? 'Sesli sohbet desteklenmiyor' : 'Mikrofon kapalı';
    this.voiceChip.classList.toggle('on', state === 'live' && speaking);
    if (this.voiceChip.lastChild.textContent !== label) this.voiceChip.lastChild.textContent = label;
  }

  setPrompt(d) {
    const p = this.prompt;
    this.cross.classList.toggle('on', !!d);
    if (!d) {
      p.classList.remove('on');
      return;
    }
    const key = JSON.stringify(d);
    if (this.lastPrompt !== key) {
      this.lastPrompt = key;
      p.replaceChildren(h('span', { class: 'kbd', text: d.key }), h('span', { text: d.text, style: d.accent ? { color: '#f3e6c4' } : {} }));
      if (d.locked && d.have) p.append(h('span', { class: 'have', text: 'gereken sende' }));
      if (d.alt) p.append(h('span', { class: 'alt', text: d.alt }));
      p.classList.toggle('locked', !!d.locked);
    }
    p.classList.add('on');
  }

  setZone(name) {
    if (this.zone.textContent !== name) this.zone.textContent = name || '';
  }

  toast(text, tone) {
    toast(text, tone);
  }

  hint(text, remaining) {
    this.hintPanel.firstChild.textContent = text;
    this.hintPanel.lastChild.textContent = remaining === null || remaining === undefined ? '' : `Kalan ipucu: ${remaining}`;
    this.hintPanel.classList.add('on');
    clearTimeout(this.hintT);
    this.hintT = setTimeout(() => this.hintPanel.classList.remove('on'), 7000);
  }

  banner(title, text) {
    const b = h('div', { class: 'banner' }, h('h2', { text: title }), h('p', { text }));
    this.root.append(b);
    setTimeout(() => b.remove(), 4200);
  }

  pickupFlash(type) {
    const el = h('div', { class: 'pickup' }, h('img', { src: icon(type), alt: '' }), h('span', { text: ITEMS[type].name }));
    this.root.querySelector('.pickup')?.remove();
    this.root.append(el);
    setTimeout(() => el.remove(), 2300);
  }

  // ---------------- takım hakkı ----------------
  setTeam(lives, max, pulse) {
    this.teamText.textContent = `TAKIM HAKKI: ${lives}/${max}`;
    this.teamPips.replaceChildren(...Array.from({ length: max }, (_, i) => h('b', { class: i < lives ? 'on' : '' })));
    this.teamEl.classList.toggle('low', lives <= 1);
    if (pulse) {
      this.teamEl.classList.remove('hit');
      void this.teamEl.offsetWidth;
      this.teamEl.classList.add('hit');
    }
  }

  // ---------------- tehdit aşaması ----------------
  setThreat(t, changed) {
    this.threat = t;
    this.threatName.textContent = t.name;
    this.threatEl.className = 'threat p' + t.phase + (changed ? ' shift' : '');
  }

  setWatchers(names) {
    const key = names.join('|');
    if (key === this.watchKey) return;
    this.watchKey = key;
    this.watchEl.textContent = names.length ? `${names.join(', ')} seni izliyor` : '';
  }

  // ---------------- ölüm / seyirci / dirilme ----------------
  death(by, lives, max, respawnIn) {
    const name = CREATURE_INFO[by]?.name || (by === 'bleed' ? 'Kan kaybı' : 'Bilinmeyen');
    const sub = lives == null ? '' : lives > 0 ? `Takım hakkı: ${lives}/${max}. ${Math.round(respawnIn || 0)} saniye sonra yeniden doğacaksın.` : 'Takımın dirilme hakkı kalmadı.';
    this.deathEl?.remove();
    this.deathEl = h('div', { class: 'death' }, h('div', {}, h('h1', { text: 'ÖLDÜN' }), h('p', { text: `${name} seni buldu.` }), sub ? h('p', { class: 'sub', text: sub }) : null));
    this.root.append(this.deathEl);
    this.root.classList.add('is-dead');
    setTimeout(() => this.deathEl?.remove(), 4500);
  }

  setRespawn(rs, lives) {
    if (!this.respEl) {
      this.respEl = h('div', { class: 'respawn' });
      this.root.append(this.respEl);
    }
    if (rs == null) {
      this.respEl.textContent = '';
      this.respEl.style.display = 'none';
      return;
    }
    this.respEl.style.display = '';
    this.respEl.textContent = rs > 0 ? `Yeniden doğmana ${Math.ceil(rs)} sn` : lives > 0 ? 'Güvenli bir nokta aranıyor…' : 'Dirilme hakkı kalmadı';
  }

  respawned(lives, max) {
    this.deathEl?.remove();
    this.deathEl = null;
    this.root.classList.remove('is-dead');
    this.spectEl?.remove();
    this.spectEl = null;
    this.setRespawn(null);
    this.banner('YENİDEN DOĞDUN', `Takım hakkı: ${lives}/${max}`);
  }

  spectating(name, info, team = []) {
    if (!this.spectEl) {
      this.spectName = h('div', { class: 'who' });
      this.spectInfo = h('div', { class: 'info' });
      this.spectTeam = h('div', { class: 'team' });
      this.spectEl = h('div', { class: 'spect' }, h('div', { class: 'cap', text: 'SEYİRCİ' }), this.spectName, this.spectInfo, this.spectTeam, h('div', { class: 'keys', text: 'Sol tık / → / Boşluk: sonraki  ·  Sağ tık / ←: önceki' }));
      this.root.append(this.spectEl);
    }
    this.spectName.textContent = name ? `İzleniyor: ${name}` : 'İzlenecek kimse kalmadı';
    if (info) {
      const st = info.flags & 32 ? 'Saklanıyor' : info.flags & 2 ? 'Koşuyor' : info.flags & 4 ? 'Yürüyor' : 'Duruyor';
      this.spectInfo.textContent = `Sağlık ${info.hp}  ·  ${st}  ·  Fener ${info.flags & 8 ? 'açık' : 'kapalı'}`;
    } else this.spectInfo.textContent = '';
    const key = team.map((m) => [m.id, m.hp, m.dead, m.escaped, m.hidden, m.watched].join(':')).join('|');
    if (key !== this.spectKey) {
      this.spectKey = key;
      this.spectTeam.replaceChildren(
        ...team.map((m) =>
          h('span', { class: 'm' + (m.watched ? ' w' : '') + (m.dead ? ' dead' : '') }, m.name, h('em', { text: m.dead ? 'ölü' : m.escaped ? 'kaçtı' : m.hidden ? `saklı · ${m.hp}` : String(m.hp) })),
        ),
      );
    }
  }

  update() {
    const p = this.g.player;
    const st = (p.stamina || 0);
    this.stBar.set(st);
    this.stVal.textContent = String(Math.round(st));
    this.stBar.el.classList.toggle('low', p.exhausted);
    if (this.chTotal && this.channelEl.style.display !== 'none') {
      const t = performance.now() / 1000 - this.chStart;
      this.chBar.set((t / this.chTotal) * 100);
    }
    if (settings.get('showFps')) this.fps.textContent = this.g.app.renderer.fps + ' FPS';
    else if (this.fps.textContent) this.fps.textContent = '';
  }

  destroy() {
    this.root.remove();
    document.querySelector('.toasts')?.replaceChildren();
  }
}
