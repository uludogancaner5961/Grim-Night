// Ana menü: yeni oyun (zorluk kartları), odaya katıl, arkadaşlar, profil, istatistikler, ayarlar, hesap.
import { EV } from '@grim/shared';
import { h, btn, toast } from './dom.js';
import { settingsPanel } from './SettingsPanel.js';
import { controls } from './Overlays.js';
import { supa } from '../services/supabase.js';
import { settings } from '../core/Settings.js';
import { HUMAN_SKINS } from '../characters/designs.js';
import { audio } from '../audio/AudioEngine.js';

export const DIFF_TEXT = {
  normal: ['Yaratık daha az agresif, takibi kısa sürer', 'Daha fazla pil ve tıbbi malzeme', 'Tek notluk 4 haneli şifre', 'İpuçları sınırsız'],
  hard: ['Yaratık daha dikkatli, seslere çok daha duyarlı', 'Piller ve önemli eşyalar nadir', 'Sembollü, iki parçalı 5 haneli şifre', 'Korku olayları sık, hata payı az, 6 ipucu'],
};

export function diffCards(get, set, enabled = true) {
  const wrap = h('div', { class: 'diff' });
  const render = () => {
    wrap.replaceChildren(
      ...['normal', 'hard'].map((d) =>
        h('button', { class: `dcard ${d} ${get() === d ? 'sel' : ''}`, disabled: !enabled, 'aria-pressed': get() === d ? 'true' : 'false', onclick: () => {
          if (!enabled) return;
          audio.uiSound('ui_click');
          set(d);
          render();
        } }, h('i', { class: 'sigil' }), h('h3', { text: d === 'normal' ? 'NORMAL' : 'ZOR' }), h('ul', {}, ...DIFF_TEXT[d].map((t) => h('li', { text: t })))),
      ),
    );
  };
  render();
  wrap.refresh = render;
  return wrap;
}

export function skinPicker(get, set, taken = new Set()) {
  const wrap = h('div', { class: 'skins' });
  const render = () => {
    wrap.replaceChildren(
      ...HUMAN_SKINS.map((s, i) =>
        h('button', {
          class: get() === i ? 'on' : '',
          title: s.name,
          'aria-label': 'Görünüm: ' + s.name,
          disabled: taken.has(i) && get() !== i,
          style: { background: `linear-gradient(135deg, #${s.colors[1].toString(16).padStart(6, '0')} 55%, #${s.colors[0].toString(16).padStart(6, '0')} 55%)` },
          onclick: () => {
            set(i);
            render();
          },
        }),
      ),
    );
  };
  render();
  wrap.refresh = render;
  return wrap;
}

export class MainMenu {
  constructor(app) {
    this.app = app;
    this.diff = 'normal';
    this.root = h('div', { class: 'menu' });
    this.right = h('div', { class: 'right' });
    this.accountEl = h('div', { class: 'account' });
    const nav = h('nav', { 'aria-label': 'Ana menü' },
      this.item('Yeni oyun', () => this.panel('new'), 'main'),
      this.item('Odaya katıl', () => this.panel('join')),
      this.item('Arkadaşlar', () => this.panel('friends')),
      this.item('Profil', () => this.panel('profile')),
      this.item('İstatistikler', () => this.panel('stats')),
      this.item('Ayarlar', () => this.panel('settings')),
    );
    const left = h('div', { class: 'left' },
      h('div', {},
        h('div', { class: 'logo', 'aria-label': 'GRIM NIGHT' }, h('span', { class: 'w', text: 'GRIM' }), h('span', { class: 'w night', text: 'NIGHT' })),
        h('p', { class: 'tagline', text: 'Sekiz kişiye kadar. Tek bir gece. Orman, malikâne ve altındaki tüneller her seferinde yeniden kurulur.' }),
        nav,
      ),
      this.accountEl,
    );
    this.root.append(left, this.right);
    document.getElementById('ui').append(this.root);
    this.offSupa = supa.on(() => this.renderAccount());
    this.renderAccount();
  }

  item(label, fn, cls = '') {
    return h('button', { class: cls, onclick: () => {
      audio.init();
      audio.uiSound('ui_click');
      fn();
    }, onmouseenter: () => audio.uiSound('ui_hover') }, label);
  }

  renderAccount() {
    const online = this.app.net.connected;
    const name = supa.profile?.username || settings.get('name') || 'Misafir';
    this.accountEl.replaceChildren(
      ...[h('span', { class: 'dot' + (online ? ' on' : '') }),
      h('span', { text: online ? 'Sunucuya bağlı' : 'Bağlanıyor…' }),
      h('span', { text: supa.user ? `Hesap: ${name}` : `Misafir: ${name}` }),
      supa.enabled && !supa.user ? btn('Giriş yap', () => this.panel('profile'), 'small ghost') : null].filter(Boolean),
    );
  }

  sheet(title, ...content) {
    const s = h('div', { class: 'panel sheet' }, h('div', { class: 'head' }, h('h2', { class: 'screen-title', text: title }), btn('Kapat', () => this.right.replaceChildren(), 'small ghost')), ...content);
    this.right.replaceChildren(s);
    return s;
  }

  needSupabase(title) {
    if (!supa.enabled) {
      this.sheet(title, h('div', { class: 'notice warn', text: 'Supabase yapılandırılmadığı için hesap, profil, istatistik ve arkadaş özellikleri kapalı. Kurulum için README.md dosyasındaki "Supabase" adımlarını izle. Misafir olarak oynamaya devam edebilirsin.' }));
      return false;
    }
    if (!supa.user) {
      this.authForm(title);
      return false;
    }
    return true;
  }

  nameField() {
    const input = h('input', { class: 'input', maxlength: 18, value: supa.profile?.username || settings.get('name') || '', placeholder: 'Takma adın', 'aria-label': 'Takma ad' });
    input.addEventListener('change', () => settings.set('name', input.value.trim()));
    return h('div', { class: 'field' }, h('label', { text: 'Takma ad' }), input);
  }

  panel(kind) {
    const app = this.app;
    if (kind === 'new') {
      const err = h('div', { class: 'err' });
      const cards = diffCards(() => this.diff, (d) => (this.diff = d));
      const go = btn('Oda oluştur', async () => {
        await app.ensureHello();
        // geliştirme/test: ?debug=1 (yalnızca sunucu GRIM_DEBUG=1 ile çalışıyorsa geçerli)
        const dbg = app.params.get('debug') === '1' ? { noAI: app.params.get('noai') === '1', startTime: Number(app.params.get('t')) || undefined, respawnDelay: Number(app.params.get('respawn')) || undefined } : undefined;
        const res = await app.net.call(EV.ROOM_CREATE, { difficulty: this.diff, debug: dbg });
        if (!res.ok) err.textContent = res.error;
        else app.enterLobby(res.room);
      }, 'primary');
      this.sheet('Yeni oyun', h('div', { class: 'stack' }, supa.user ? null : this.nameField(), h('div', { class: 'field' }, h('label', { text: 'Zorluk (oyun başladıktan sonra değiştirilemez)' }), cards), go, err));
    } else if (kind === 'join') {
      const err = h('div', { class: 'err' });
      const code = h('input', { class: 'input', maxlength: 6, placeholder: 'ABC123', style: { fontFamily: 'var(--mono)', fontSize: '22px', letterSpacing: '0.3em', textTransform: 'uppercase' }, 'aria-label': 'Oda kodu' });
      const join = async () => {
        await app.ensureHello();
        const res = await app.net.call(EV.ROOM_JOIN, { code: code.value });
        if (!res.ok) err.textContent = res.error;
        else app.enterLobby(res.room);
      };
      code.addEventListener('keydown', (e) => e.key === 'Enter' && join());
      this.sheet('Odaya katıl', h('div', { class: 'stack' }, supa.user ? null : this.nameField(), h('div', { class: 'field' }, h('label', { text: 'Oda kodu' }), code), btn('Katıl', join, 'primary'), err, h('p', { class: 'muted', style: { fontSize: '13px' }, text: 'Davet bağlantısıyla geldiysen oda kodu otomatik doldurulur.' })));
      setTimeout(() => code.focus(), 50);
    } else if (kind === 'settings') {
      this.sheet('Ayarlar', settingsPanel({ voice: app.voice }), h('div', { class: 'group', style: { marginTop: '22px' } }, h('h4', { style: { color: 'var(--amber-hi)', margin: '0 0 12px' }, text: 'Kontroller' }), controls()));
    } else if (kind === 'profile') {
      if (!this.needSupabase('Profil')) return;
      const uname = h('input', { class: 'input', maxlength: 18, value: supa.profile?.username || '', 'aria-label': 'Kullanıcı adı' });
      const err = h('div', { class: 'err' });
      let skin = supa.profile?.skin ?? settings.get('skin');
      const picker = skinPicker(() => skin, (i) => (skin = i));
      this.sheet('Profil',
        h('div', { class: 'stack' },
          h('div', { class: 'field' }, h('label', { text: 'Kullanıcı adı' }), uname),
          h('div', { class: 'field' }, h('label', { text: 'Varsayılan görünüm' }), picker),
          h('div', { class: 'row' }, btn('Kaydet', async () => {
            try {
              await supa.updateProfile({ username: uname.value.trim(), skin });
              settings.set('skin', skin);
              toast('Profil kaydedildi.', 'success');
            } catch (e) {
              err.textContent = e.message;
            }
          }, 'primary'), btn('Çıkış yap', async () => {
            await supa.signOut();
            await app.rehello();
            this.panel('profile');
          }, 'ghost')),
          err,
          h('p', { class: 'muted', style: { fontSize: '13px' }, text: `Hesap: ${supa.user.email}` }),
        ),
      );
    } else if (kind === 'stats') {
      if (!this.needSupabase('İstatistikler')) return;
      const box = this.sheet('İstatistikler', h('p', { class: 'muted', text: 'Yükleniyor…' }));
      Promise.all([supa.stats(), supa.history()]).then(([s, hist]) => {
        const winRate = s.games_played ? Math.round((s.games_won / s.games_played) * 100) : 0;
        const grid = h('div', { class: 'stats' },
          ...[[s.games_played, 'Oynanan oyun'], [s.games_won, 'Kazanılan'], [s.games_lost, 'Kaybedilen'], [winRate + '%', 'Kazanma oranı'], [s.escapes, 'Kaçış'], [s.deaths, 'Ölüm'], [s.items_collected, 'Toplanan eşya'], [Math.round((s.total_seconds || 0) / 60) + ' dk', 'Hayatta kalma süresi']].map(([v, l]) => h('div', { class: 'stat' }, h('b', { text: String(v) }), h('span', { text: l }))),
        );
        const list = h('div', { class: 'history' }, h('h4', { style: { margin: '6px 0', color: 'var(--amber-hi)' }, text: 'Oyun geçmişi' }));
        if (!hist.length) list.append(h('p', { class: 'muted', text: 'Henüz oyun yok. İlk geceni geçir.' }));
        for (const m of hist) {
          const d = new Date(m.created_at);
          list.append(h('div', { class: 'h' }, h('span', { class: 'res ' + m.result, text: m.result === 'win' ? 'Kazandı' : 'Kaybetti' }), h('span', { class: 'muted', text: `${m.matches?.difficulty === 'hard' ? 'Zor' : 'Normal'}, ${m.matches?.player_count || 1} oyuncu, ${Math.round((m.survived_seconds || 0) / 60)} dk` }), h('span', { class: 'muted', text: d.toLocaleDateString('tr-TR') })));
        }
        box.replaceChildren(box.firstChild, grid, list);
      });
    } else if (kind === 'friends') {
      if (!this.needSupabase('Arkadaşlar')) return;
      this.friendsPanel();
    }
  }

  async friendsPanel() {
    const app = this.app;
    const list = h('div', { class: 'stack' });
    const search = h('input', { class: 'input', placeholder: 'Kullanıcı adı ara', 'aria-label': 'Kullanıcı ara' });
    const results = h('div', { class: 'stack' });
    const err = h('div', { class: 'err' });
    this.sheet('Arkadaşlar', h('div', { class: 'stack' }, h('div', { class: 'row' }, search, btn('Ara', doSearch)), results, err, list));
    async function doSearch() {
      results.replaceChildren();
      const q = search.value.trim();
      if (q.length < 2) return;
      for (const u of await supa.searchUsers(q)) {
        results.append(h('div', { class: 'friend' }, h('span', { class: 'name', text: u.username }), btn('İstek gönder', async () => {
          try {
            await supa.addFriend(u.id);
            toast('Arkadaşlık isteği gönderildi.', 'success');
            render();
          } catch (e) {
            err.textContent = e.message;
          }
        }, 'small teal')));
      }
      if (!results.children.length) results.append(h('p', { class: 'muted', text: 'Bu isimde kimse bulunamadı.' }));
    }
    search.addEventListener('keydown', (e) => e.key === 'Enter' && doSearch());
    const render = async () => {
      const fs = await supa.friends();
      const ids = fs.filter((f) => f.status === 'accepted').map((f) => f.user?.id).filter(Boolean);
      const pres = ids.length ? await app.net.call(EV.PRESENCE, { ids }) : { online: [] };
      const online = new Set(pres.online || []);
      list.replaceChildren(h('h4', { style: { margin: '10px 0 0', color: 'var(--amber-hi)' }, text: fs.length ? 'Listen' : 'Henüz arkadaşın yok. Yukarıdan kullanıcı adıyla ara.' }));
      for (const f of fs) {
        const row = h('div', { class: 'friend' }, h('span', { class: 'name', text: f.user?.username || '?' }));
        if (f.status === 'pending') {
          if (f.incoming) row.append(btn('Kabul et', async () => {
            await supa.acceptFriend(f.id);
            render();
          }, 'small teal'));
          else row.append(h('span', { class: 'st', text: 'İstek bekliyor' }));
        } else row.append(h('span', { class: 'st' + (online.has(f.user.id) ? ' on' : ''), text: online.has(f.user.id) ? 'Çevrimiçi' : 'Çevrimdışı' }));
        row.append(btn('Kaldır', async () => {
          await supa.removeFriend(f.id);
          render();
        }, 'small ghost'));
        list.append(row);
      }
    };
    render();
  }

  authForm(title) {
    let mode = 'login';
    const email = h('input', { class: 'input', type: 'email', placeholder: 'ornek@eposta.com', autocomplete: 'email', 'aria-label': 'E-posta' });
    const pass = h('input', { class: 'input', type: 'password', placeholder: 'En az 6 karakter', autocomplete: 'current-password', 'aria-label': 'Şifre' });
    const uname = h('input', { class: 'input', maxlength: 18, placeholder: 'Oyunda görünecek ad', 'aria-label': 'Kullanıcı adı' });
    const err = h('div', { class: 'err' });
    const unameField = h('div', { class: 'field' }, h('label', { text: 'Kullanıcı adı' }), uname);
    const submit = btn('Giriş yap', async () => {
      err.textContent = '';
      try {
        if (mode === 'login') await supa.signIn(email.value.trim(), pass.value);
        else {
          if (uname.value.trim().length < 3) throw new Error('Kullanıcı adı en az 3 karakter olmalı.');
          const r = await supa.signUp(email.value.trim(), pass.value, uname.value.trim());
          if (!r.session) {
            toast('Hesap oluşturuldu. E-postana gelen doğrulama bağlantısına tıkla, sonra giriş yap.', 'success', 7);
            return;
          }
        }
        await this.app.rehello();
        toast('Hoş geldin.', 'success');
        this.panel(title === 'İstatistikler' ? 'stats' : title === 'Arkadaşlar' ? 'friends' : 'profile');
      } catch (e) {
        err.textContent = e.message;
      }
    }, 'primary');
    const tabs = h('div', { class: 'seg' });
    const renderTabs = () => {
      tabs.replaceChildren(
        h('button', { class: mode === 'login' ? 'on' : '', onclick: () => {
          mode = 'login';
          renderTabs();
        } }, 'Giriş yap'),
        h('button', { class: mode === 'signup' ? 'on' : '', onclick: () => {
          mode = 'signup';
          renderTabs();
        } }, 'Kayıt ol'),
      );
      unameField.style.display = mode === 'signup' ? '' : 'none';
      submit.textContent = mode === 'login' ? 'Giriş yap' : 'Hesap oluştur';
    };
    renderTabs();
    this.sheet(title, h('div', { class: 'stack' }, h('p', { class: 'muted', style: { margin: 0 }, text: 'Profil, istatistik ve arkadaş listesi için bir hesap gerekiyor.' }), tabs, unameField, h('div', { class: 'field' }, h('label', { text: 'E-posta' }), email), h('div', { class: 'field' }, h('label', { text: 'Şifre' }), pass), submit, err));
  }

  destroy() {
    this.offSupa?.();
    this.root.remove();
  }
}
