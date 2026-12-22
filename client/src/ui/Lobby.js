// Lobi arayüzü: oda kodu (kopyala), davet bağlantısı, arkadaş daveti, oyuncu listesi (hazır durumu), zorluk kartları
// (yalnızca oda sahibi değiştirir), görünüm seçimi, mikrofon, hazır ol / başlat / ayrıl.
import { EV, GAME } from '@grim/shared';
import { h, btn, toast } from './dom.js';
import { diffCards, skinPicker } from './Menu.js';
import { HUMAN_SKINS } from '../characters/designs.js';
import { supa } from '../services/supabase.js';
import { audio } from '../audio/AudioEngine.js';
import { settings } from '../core/Settings.js';

export class LobbyUI {
  constructor(app, room) {
    this.app = app;
    this.room = room;
    this.root = h('div', { class: 'lobby' });
    this.info = h('div', { class: 'panel info' });
    this.players = h('div', { class: 'panel players' });
    this.diffBox = h('div', { class: 'panel diffbox' });
    this.actions = h('div', { class: 'actions' });
    this.root.append(this.info, h('div'), this.players, h('div', { class: 'bottom' }, this.diffBox, this.actions));
    document.getElementById('ui').append(this.root);
    this.renderInfo();
    this.update(room);
  }

  get me() {
    return this.room.players.find((p) => p.id === this.app.net.id);
  }
  get isHost() {
    return this.room.hostId === this.app.net.id;
  }

  inviteLink() {
    return `${location.origin}${location.pathname}?room=${this.room.code}`;
  }

  renderInfo() {
    const app = this.app;
    const codeEl = h('span', { class: 'c', text: this.room.code });
    const mic = h('span', { class: 'mic' }, h('i'), h('span', { text: '' }));
    const micBtn = btn('Mikrofonu aç', async () => {
      if (app.voice.state === 'live') app.voice.disableMic();
      else if (await app.voice.enableMic()) app.voice.syncPeers(app.net.id, this.room.players.filter((p) => p.connected).map((p) => p.id));
    }, 'small teal');
    app.voice?.onState((s) => {
      mic.className = 'mic ' + s;
      mic.lastChild.textContent = { off: 'Mikrofon kapalı', requesting: 'İzin isteniyor…', live: 'Mikrofon açık, sesli sohbet hazır', denied: 'Mikrofon izni verilmedi', unsupported: 'Tarayıcı sesli sohbeti desteklemiyor', error: 'Mikrofon bulunamadı' }[s];
      micBtn.textContent = s === 'live' ? 'Mikrofonu kapat' : 'Mikrofonu aç';
    });
    this.skinWrap = h('div');
    this.friendBox = h('div', { class: 'stack', style: { display: 'flex', flexDirection: 'column', gap: '6px' } });
    this.info.replaceChildren(
      ...[h('h2', { class: 'screen-title', style: { fontSize: '24px' }, text: 'Oda' }),
      h('div', { class: 'field' }, h('label', { text: 'Oda kodu' }), h('div', { class: 'code' }, codeEl, btn('Kopyala', () => this.copy(this.room.code, 'Oda kodu kopyalandı.'), 'small'))),
      h('div', { class: 'row', style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
        btn('Davet bağlantısını kopyala', () => this.copy(this.inviteLink(), 'Davet bağlantısı kopyalandı. Arkadaşına gönder.'), 'small'),
        navigator.share ? btn('Paylaş', () => navigator.share({ title: 'GRIM NIGHT', text: `GRIM NIGHT odama katıl: ${this.room.code}`, url: this.inviteLink() }).catch(() => {}), 'small ghost') : null,
      ),
      h('div', { class: 'field' }, h('label', { text: 'Görünümün' }), this.skinWrap),
      h('div', { class: 'field' }, h('label', { text: 'Sesli sohbet' }), mic, h('div', {}, micBtn)),
      supa.user ? h('div', { class: 'field' }, h('label', { text: 'Arkadaşlarını davet et' }), this.friendBox) : null].filter(Boolean),
    );
    if (supa.user) this.loadFriends();
  }

  async loadFriends() {
    try {
      const fs = (await supa.friends()).filter((f) => f.status === 'accepted');
      const pres = fs.length ? await this.app.net.call(EV.PRESENCE, { ids: fs.map((f) => f.user.id) }) : { online: [] };
      const online = new Set(pres.online || []);
      this.friendBox.replaceChildren();
      const on = fs.filter((f) => online.has(f.user.id));
      if (!on.length) this.friendBox.append(h('span', { class: 'muted', style: { fontSize: '13px' }, text: 'Çevrimiçi arkadaşın yok.' }));
      for (const f of on) {
        this.friendBox.append(h('div', { class: 'friend' }, h('span', { class: 'name', text: f.user.username }), btn('Davet et', async () => {
          const r = await this.app.net.call(EV.ROOM_INVITE, { userId: f.user.id });
          toast(r.ok ? `${f.user.username} davet edildi.` : r.error, r.ok ? 'success' : 'warn');
        }, 'small teal')));
      }
    } catch {
      /* arkadaş listesi yüklenemedi */
    }
  }

  async copy(text, msg) {
    try {
      await navigator.clipboard.writeText(text);
      toast(msg, 'success');
    } catch {
      toast('Kopyalanamadı: ' + text, 'warn', 8);
    }
  }

  update(room) {
    const prevIds = new Set(this.room.players.map((p) => p.id));
    this.room = room;
    const app = this.app;
    // oyuncular
    this.players.replaceChildren(h('h3', { style: { fontFamily: 'var(--display)', letterSpacing: '0.06em', marginBottom: '6px' }, text: `Oyuncular ${room.players.length}/${room.max || GAME.MAX_PLAYERS}` }));
    for (let i = 0; i < (room.max || 8); i++) {
      const p = room.players[i];
      if (!p) {
        this.players.append(h('div', { class: 'pl empty' }, h('span', { class: 'n', text: 'Boş yer' })));
        continue;
      }
      const sk = HUMAN_SKINS[p.skin % HUMAN_SKINS.length];
      this.players.append(h('div', { class: 'pl' + (p.ready || p.host ? ' ready' : '') + (p.connected ? '' : ' dc'), style: prevIds.has(p.id) ? { animation: 'none' } : {} },
        h('span', { class: 'sw', style: { background: '#' + sk.colors[1].toString(16).padStart(6, '0') } }),
        h('span', { class: 'n', text: p.name + (p.id === app.net.id ? ' (sen)' : '') }),
        h('span', { class: 'tag' + (p.host ? ' host' : p.ready ? ' rd' : ''), text: !p.connected ? 'Bağlantı koptu' : p.host ? 'Oda sahibi' : p.ready ? 'Hazır' : 'Bekliyor' })));
    }
    // zorluk
    const cards = diffCards(() => room.difficulty, (d) => app.net.emit(EV.ROOM_DIFFICULTY, { difficulty: d }), this.isHost);
    this.diffBox.replaceChildren(h('div', { class: 'muted', style: { fontSize: '13px', marginBottom: '10px' }, text: this.isHost ? 'Zorluğu seç. Oyun başladıktan sonra değiştirilemez.' : 'Zorluğu oda sahibi seçer.' }), cards);
    // görünüm
    const taken = new Set(room.players.filter((p) => p.id !== app.net.id).map((p) => p.skin));
    this.skinWrap.replaceChildren(skinPicker(() => this.me?.skin ?? 0, (i) => {
      settings.set('skin', i);
      app.net.emit(EV.ROOM_APPEARANCE, { skin: i });
    }, taken));
    // eylemler
    const others = room.players.filter((p) => !p.host);
    const allReady = others.every((p) => p.ready && p.connected);
    const acts = [btn('Ayrıl', () => app.leaveRoom(), 'ghost')];
    if (this.isHost) {
      const start = btn(allReady ? 'Oyunu başlat' : `Hazır bekleniyor (${others.filter((p) => p.ready).length}/${others.length})`, async () => {
        const r = await app.net.call(EV.ROOM_START, {});
        if (!r.ok) toast(r.error, 'warn');
      }, 'primary');
      start.disabled = !allReady;
      acts.push(start);
    } else {
      const ready = !!this.me?.ready;
      acts.push(btn(ready ? 'Hazır değilim' : 'Hazırım', () => app.net.emit(EV.ROOM_READY, { ready: !ready }), ready ? 'teal' : 'primary'));
    }
    this.actions.replaceChildren(...acts);
    app.lobbyScene?.setPlayers(room.players);
    if (app.voice?.state === 'live') app.voice.syncPeers(app.net.id, room.players.filter((p) => p.connected).map((p) => p.id));
  }

  notify(n) {
    const t = { join: `${n.name} odaya katıldı.`, left: `${n.name} odadan ayrıldı.`, disconnect: `${n.name} bağlantısı koptu.`, reconnect: `${n.name} geri bağlandı.` }[n.kind];
    if (t) {
      toast(t, n.kind === 'join' || n.kind === 'reconnect' ? 'success' : 'warn');
      if (n.kind === 'join') audio.uiSound('join');
    }
  }

  destroy() {
    this.root.remove();
  }
}
