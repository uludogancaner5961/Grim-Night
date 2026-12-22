// Uygulama durum makinesi: yükleme -> ana menü -> lobi -> oyun -> sonuç -> lobi.
import * as THREE from 'three';
import { EV, generateWorld } from '@grim/shared';
import { Input } from './Input.js';
import { settings } from './Settings.js';
import { net } from '../multiplayer/Net.js';
import { VoiceChat } from '../multiplayer/VoiceChat.js';
import { audio } from '../audio/AudioEngine.js';
import { supa } from '../services/supabase.js';
import { prebuildAll, loadOverrides } from '../characters/CharacterFactory.js';
import { buildIcons } from '../items/icons.js';
import { setTextureSize } from '../world/textures.js';
import { MenuScene } from '../scenes/MenuScene.js';
import { LobbyScene } from '../scenes/LobbyScene.js';
import { MainMenu } from '../ui/Menu.js';
import { LobbyUI } from '../ui/Lobby.js';
import { GameClient } from '../systems/GameClient.js';
import { h, btn, toast } from '../ui/dom.js';
import { SOUND_NAMES } from '../audio/synth.js';

const TIPS = [
  'Koşmak gürültü yapar. Bekçi ayak seslerini uzaktan duyar.',
  'Tünellerdeki şey görmez; ama en küçük sesi duyar. Eğil ve bekle.',
  'Hemşireye bakarken hareket edemez. Işığını üzerinde tut.',
  'Ormandaki gölge ışığa çekilir. Feneri kapatmak bazen en iyi savunmadır.',
  'Açık bıraktığın kapılar bir şeylerin dikkatini çekebilir.',
  'Dolaplar güvenli görünür; ama seni saklanırken gördüyse oraya bakar.',
  'Pil değiştirirken savunmasızsın. Önce güvenli bir yer bul.',
  'H tuşu ipucu verir; zor modda ipucu hakkın sınırlıdır.',
];

class Loading {
  constructor() {
    this.el = h('div', { class: 'loading' });
    this.bar = h('i');
    this.stage = h('div', { class: 'stage' });
    this.tip = h('div', { class: 'tip', text: TIPS[Math.floor(Math.random() * TIPS.length)] });
    this.el.append(h('div', { class: 'inner' }, h('div', { class: 'logo' }, h('span', { class: 'w', style: { fontSize: '64px' }, text: 'GRIM' }), h('span', { class: 'w night', style: { fontSize: '64px' }, text: 'NIGHT' })), h('div', { class: 'bar' }, this.bar), this.tip, this.stage));
    document.getElementById('ui').append(this.el);
  }
  progress(p, text) {
    this.bar.style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%';
    if (text) this.stage.textContent = text;
  }
  done() {
    this.el.classList.add('fade');
    setTimeout(() => this.el.remove(), 900);
  }
}

export class App {
  constructor(renderer, params) {
    this.renderer = renderer;
    this.canvas = renderer.canvas;
    this.params = params;
    this.input = new Input(this.canvas);
    this.net = net;
    this.state = 'boot';
    this.room = null;
    this.game = null;
  }

  async boot() {
    this.loading = new Loading();
    const unlock = () => {
      audio.init();
      audio.warm(SOUND_NAMES.slice(0, 40));
    };
    window.addEventListener('pointerdown', unlock, { once: false });
    window.addEventListener('keydown', unlock, { once: true });
    this.loading.progress(0.05, 'Sunucu yapılandırması alınıyor');
    let cfg = {};
    try {
      cfg = await (await fetch('/api/config')).json();
    } catch {
      cfg = {};
    }
    this.cfg = cfg;
    try {
      await supa.init(cfg);
    } catch (e) {
      console.warn('Supabase başlatılamadı', e);
    }
    net.getAuthToken = () => supa.accessToken();
    setTextureSize(settings.get('effects') === 'low' ? 256 : 512);
    try {
      const manifest = await (await fetch('/models/manifest.json')).json();
      await loadOverrides(manifest.models || []);
    } catch {
      /* GLB değiştirme yok */
    }
    this.loading.progress(0.12, 'Karakterler heykelleştiriliyor');
    await prebuildAll((p, name) => this.loading.progress(0.12 + p * 0.5, 'Model: ' + name));
    this.loading.progress(0.65, 'Eşya ikonları');
    await buildIcons((p) => this.loading.progress(0.65 + p * 0.15));
    this.loading.progress(0.82, 'Sunucuya bağlanılıyor');
    const connect = net.connect();
    const timeout = new Promise((r) => setTimeout(() => r(null), 6000));
    await Promise.race([connect, timeout]);
    this.voice = new VoiceChat(net, cfg.iceServers);
    this.bindNet();
    this.loading.progress(0.95, 'Gece çöküyor');
    this.menuScene = new MenuScene();
    this.renderer.setView(this.menuScene.scene, this.menuScene.camera);
    this.renderer.onFrame = (dt) => this.frame(dt);
    window.addEventListener('resize', () => {
      this.menuScene?.resize();
      this.lobbyScene?.resize();
    });
    this.renderer.start();
    this.showMenu();
    this.loading.progress(1);
    this.loading.done();
    this.loading = null;
    document.title = 'GRIM NIGHT';
    if (!net.connected) toast('Sunucuya bağlanılamadı. Sunucunun çalıştığından emin ol (npm run dev).', 'danger', 8);
    const code = this.params.get('room');
    if (code) {
      await this.ensureHello();
      const r = await net.call(EV.ROOM_JOIN, { code });
      if (r.ok) this.enterLobby(r.room);
      else toast(r.error, 'warn');
    }
    if (this.params.get('autoplay') === '1') this.autoplay();
    window.__ready = true;
  }

  async autoplay() {
    // geliştirme/test: tek kişilik oda kur ve başlat
    await this.ensureHello();
    const r = await net.call(EV.ROOM_CREATE, { difficulty: this.params.get('diff') || 'normal', debug: { noAI: this.params.get('noai') === '1', god: this.params.get('god') === '1', seed: Number(this.params.get('seed')) || undefined } });
    if (!r.ok) return;
    this.enterLobby(r.room);
    await new Promise((res) => setTimeout(res, 400));
    await net.call(EV.ROOM_START, {});
  }

  async ensureHello() {
    if (!net.socket) await net.connect();
    if (!net.identity) await net.hello();
    // misafir adı değiştiyse güncelle
    if (net.identity && !supa.user && settings.get('name') && net.identity.name !== settings.get('name')) await net.hello();
  }

  async rehello() {
    await net.hello();
    this.menu?.renderAccount();
  }

  bindNet() {
    net.on(EV.ROOM_STATE, (room) => {
      if (!this.room || room.code !== this.room.code) return;
      this.room = room;
      if (this.state === 'lobby') this.lobbyUI?.update(room);
      if (this.state === 'results' && room.state === 'lobby') this.pendingRoom = room;
    });
    net.on(EV.ROOM_NOTIFY, (n) => {
      if (this.state === 'lobby') this.lobbyUI?.notify(n);
    });
    net.on(EV.GAME_START, (s) => {
      if (this.state !== 'game') this.startGame(s);
    });
    net.on(EV.GAME_OVER, (sum) => this.endGame(sum));
    // oyun istemcisi yüklenirken gelen durumları tamponla
    net.on(EV.INV_STATE, (s) => (this.lastInv = s));
    net.on(EV.GAME_SELF, (s) => (this.lastSelf = s));
    net.on(EV.INVITE_RECEIVED, (inv) => this.showInvite(inv));
    net.on('net:status', (st) => {
      this.menu?.renderAccount();
      if (!st.connected && this.state !== 'boot') toast('Sunucu bağlantısı koptu. Yeniden bağlanılıyor…', 'danger');
      else if (st.reconnected) toast('Yeniden bağlanıldı.', 'success');
    });
  }

  showInvite(inv) {
    const box = h('div', { class: 'panel invite' }, h('p', { style: { margin: '0 0 12px' }, text: `${inv.from} seni GRIM NIGHT odasına davet ediyor (${inv.code}).` }), h('div', { class: 'row', style: { display: 'flex', gap: '8px' } }, btn('Katıl', async () => {
      box.remove();
      if (this.state === 'game') return toast('Önce mevcut oyundan çık.', 'warn');
      const r = await net.call(EV.ROOM_JOIN, { code: inv.code });
      if (r.ok) this.enterLobby(r.room);
      else toast(r.error, 'warn');
    }, 'small primary'), btn('Yoksay', () => box.remove(), 'small ghost')));
    document.getElementById('ui').append(box);
    setTimeout(() => box.remove(), 20000);
  }

  frame(dt) {
    if (this.state === 'game' && this.game) this.game.update(dt);
    else if (this.state === 'lobby' || this.state === 'results') this.lobbyScene?.update(dt);
    else this.menuScene?.update(dt);
    this.input.endFrame();
  }

  clearUI() {
    this.menu?.destroy();
    this.menu = null;
    this.lobbyUI?.destroy();
    this.lobbyUI = null;
    this.resultsEl?.remove();
    this.resultsEl = null;
  }

  showMenu() {
    this.clearUI();
    this.state = 'menu';
    this.room = null;
    if (!this.menuScene) this.menuScene = new MenuScene();
    this.renderer.setView(this.menuScene.scene, this.menuScene.camera);
    this.menu = new MainMenu(this);
    audio.stopAll();
  }

  enterLobby(room) {
    this.clearUI();
    this.state = 'lobby';
    this.room = room;
    if (!this.lobbyScene) this.lobbyScene = new LobbyScene();
    this.renderer.setView(this.lobbyScene.scene, this.lobbyScene.camera);
    this.lobbyUI = new LobbyUI(this, room);
    history.replaceState(null, '', `?room=${room.code}`);
  }

  async leaveRoom() {
    await net.call(EV.ROOM_LEAVE, {});
    this.disposeGame();
    this.input.unlock();
    history.replaceState(null, '', location.pathname);
    this.showMenu();
  }

  disposeGame() {
    if (this.game) {
      this.game.dispose();
      this.game = null;
    }
  }

  async startGame(s) {
    this.clearUI();
    this.disposeGame();
    this.lastInv = null;
    this.lastSelf = null;
    this.state = 'loading';
    this.loading = new Loading();
    this.loading.progress(0.1, 'Dünya oluşturuluyor (seed ' + s.seed + ')');
    await new Promise((r) => setTimeout(r, 30));
    const W = generateWorld(s.seed, s.difficulty);
    this.loading.progress(0.5, 'Dünya inşa ediliyor');
    await new Promise((r) => setTimeout(r, 30));
    this.game = new GameClient(this, s, W);
    if (this.lastInv) this.game.onInventory(this.lastInv);
    if (this.lastSelf) this.game.onSelf(this.lastSelf);
    // ilk kareleri render ederek shader'ları ısıt
    this.renderer.renderOnce(0.016);
    this.loading.progress(1, 'Hazır');
    this.loading.done();
    this.loading = null;
    this.state = 'game';
    if (this.params.get('autoplay') === '1') {
      this.game.player.flashOn = this.params.get('fl') === '1';
      if (this.params.get('yaw')) this.game.player.yaw = Number(this.params.get('yaw'));
    } else this.showClickToStart();
    document.title = 'READY GRIM NIGHT';
  }

  showClickToStart() {
    const el = h('div', { class: 'overlay', style: { background: 'rgba(2,4,8,0.35)', cursor: 'pointer' } }, h('div', { class: 'panel', style: { padding: '26px 30px', textAlign: 'center', maxWidth: '460px' } }, h('h2', { class: 'screen-title', style: { fontSize: '26px', marginBottom: '10px' }, text: 'Gece başladı' }), h('p', { class: 'muted', style: { lineHeight: '1.6', margin: '0 0 16px' }, text: 'Başlamak için tıkla. F el feneri, E etkileşim, I envanter, H ipucu.' }), h('span', { class: 'kbd', text: 'Tıkla' })));
    el.addEventListener('click', () => {
      audio.init();
      el.remove();
      this.input.lock();
    });
    document.getElementById('ui').append(el);
  }

  endGame(sum) {
    if (!this.game) return;
    this.input.unlock();
    this.game.over = true;
    this.state = 'results';
    const me = sum.players.find((p) => p.id === net.id);
    const win = me ? me.escaped : sum.result === 'win';
    const rows = sum.players.map((p) => h('div', { class: 'r' }, h('span', { text: p.name }), h('span', { class: 'muted', text: p.escaped ? 'Kaçtı' : p.died ? 'Öldü' : 'Kayıp' }), h('span', { class: 'muted', text: `${p.itemsCollected} eşya` })));
    const mins = Math.floor(sum.duration / 60);
    const secs = Math.round(sum.duration % 60);
    const done = () => {
      this.disposeGame();
      this.resultsEl?.remove();
      this.resultsEl = null;
      if (this.room) this.enterLobby(this.pendingRoom || this.room);
      else this.showMenu();
    };
    this.resultsEl = h('div', { class: 'overlay' }, h('div', { class: 'panel results' },
      h('h1', { class: win ? 'win' : 'lose', text: win ? 'KAÇTINIZ' : 'GECE KAZANDI' }),
      h('p', { class: 'muted', text: `${sum.difficulty === 'hard' ? 'Zor' : 'Normal'} zorluk, ${mins} dk ${secs} sn, ${sum.objectivesCompleted}/${sum.objectivesTotal} görev.` }),
      h('div', { class: 'rows' }, ...rows),
      h('p', { class: 'muted', style: { fontSize: '13px' }, text: sum.players.some((p) => p.registered) ? 'Hesabı olan oyuncuların istatistikleri kaydedildi.' : 'Misafir oyunlarının istatistikleri kaydedilmez.' }),
      btn('Lobiye dön', done, 'primary'),
    ));
    document.getElementById('ui').append(this.resultsEl);
    audio.play(win ? 'objective' : 'stinger', { volume: 0.8 });
  }
}

export { THREE };
