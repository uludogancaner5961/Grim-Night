// Ayarlar paneli: grafik ön ayarları (Düşük/Orta/Yüksek/Ultra), çözünürlük, FPS sınırı, gölge/ışık/efekt kalitesi,
// hareket bulanıklığı, kamera hassasiyeti, ses seviyeleri ve mikrofon.
import { h } from './dom.js';
import { settings, PRESETS } from '../core/Settings.js';

function seg(options, get, set) {
  const el = h('div', { class: 'seg' });
  const render = () => {
    el.replaceChildren(
      ...options.map(([val, label]) =>
        h('button', { class: get() === val ? 'on' : '', onclick: () => {
          set(val);
          render();
        } }, label),
      ),
    );
  };
  render();
  el.refresh = render;
  return el;
}

function slider(label, key, min, max, step, fmt = (v) => v) {
  const val = h('span', { class: 'v', text: fmt(settings.get(key)) });
  const input = h('input', { type: 'range', min, max, step, value: settings.get(key), 'aria-label': label });
  input.addEventListener('input', () => {
    settings.set(key, Number(input.value));
    val.textContent = fmt(Number(input.value));
  });
  return h('div', { class: 'srow' }, h('span', { text: label }), input, val);
}

function toggle(label, key, onChange) {
  const t = h('button', { class: 'toggle' + (settings.get(key) ? ' on' : ''), role: 'switch', 'aria-label': label });
  t.addEventListener('click', () => {
    settings.set(key, !settings.get(key));
    t.classList.toggle('on', settings.get(key));
    onChange?.(settings.get(key));
  });
  return h('div', { class: 'srow' }, h('span', { text: label }), h('span'), t);
}

export function settingsPanel({ voice } = {}) {
  const segs = [];
  const preset = seg([['low', 'Düşük'], ['medium', 'Orta'], ['high', 'Yüksek'], ['ultra', 'Ultra']], () => settings.get('preset'), (v) => {
    settings.applyPreset(v);
    segs.forEach((s) => s.refresh());
  });
  const scale = seg([[0.5, '%50'], [0.6, '%60'], [0.8, '%80'], [1, '%100']], () => settings.get('renderScale'), (v) => settings.set('renderScale', v));
  const fps = seg([[30, '30'], [60, '60'], [120, '120'], [0, 'Sınırsız']], () => settings.get('fpsCap'), (v) => settings.set('fpsCap', v));
  const shadows = seg([['off', 'Kapalı'], ['low', 'Düşük'], ['medium', 'Orta'], ['high', 'Yüksek'], ['ultra', 'Ultra']], () => settings.get('shadows'), (v) => settings.set('shadows', v));
  const lights = seg([[3, 'Düşük'], [5, 'Orta'], [8, 'Yüksek'], [12, 'Ultra']], () => settings.get('lights'), (v) => settings.set('lights', v));
  const effects = seg([['low', 'Düşük'], ['medium', 'Orta'], ['high', 'Yüksek'], ['ultra', 'Ultra']], () => settings.get('effects'), (v) => settings.set('effects', v));
  segs.push(preset, scale, shadows, lights, effects);
  const micState = h('span', { class: 'muted', text: '' });
  const micBtn = h('button', { class: 'btn small teal' }, 'Mikrofonu etkinleştir');
  micBtn.addEventListener('click', async () => {
    if (!voice) return;
    if (voice.state === 'live') voice.disableMic();
    else await voice.enableMic();
  });
  voice?.onState((s) => {
    micState.textContent = { off: 'Kapalı', requesting: 'İzin isteniyor…', live: 'Bağlı', denied: 'Tarayıcı izin vermedi', unsupported: 'Bu tarayıcı desteklemiyor', error: 'Mikrofon bulunamadı' }[s] || s;
    micBtn.textContent = s === 'live' ? 'Mikrofonu kapat' : 'Mikrofonu etkinleştir';
    micBtn.disabled = s === 'unsupported';
  });
  return h(
    'div',
    { class: 'settings' },
    h('div', { class: 'group' }, h('h4', { text: 'Grafik kalitesi' }), preset),
    h('div', { class: 'group' },
      h('h4', { text: 'Görüntü' }),
      h('div', { class: 'srow' }, h('span', { text: 'Çözünürlük' }), scale, h('span')),
      h('div', { class: 'srow' }, h('span', { text: 'FPS sınırı' }), fps, h('span')),
      h('div', { class: 'srow' }, h('span', { text: 'Gölge kalitesi' }), shadows, h('span')),
      h('div', { class: 'srow' }, h('span', { text: 'Işık kalitesi' }), lights, h('span')),
      h('div', { class: 'srow' }, h('span', { text: 'Efekt kalitesi' }), effects, h('span')),
      slider('Parlaklık', 'brightness', 0.6, 1.6, 0.05, (v) => Math.round(v * 100) + '%'),
      slider('Görüş mesafesi', 'drawDistance', 35, 110, 5, (v) => v + ' m'),
      slider('Görüş açısı', 'fov', 60, 95, 1, (v) => v + '°'),
      toggle('Hareket bulanıklığı', 'motionBlur'),
      toggle('FPS göster', 'showFps'),
    ),
    h('div', { class: 'group' },
      h('h4', { text: 'Korku efektleri' }),
      slider('Korku efekti yoğunluğu', 'scareIntensity', 0, 1, 0.05, (v) => Math.round(v * 100) + '%'),
      toggle('Ani parlamaları azalt', 'reduceFlashes'),
    ),
    h('div', { class: 'group' },
      h('h4', { text: 'Kontroller' }),
      slider('Kamera hassasiyeti', 'sensitivity', 0.2, 3, 0.05, (v) => Number(v).toFixed(2)),
      toggle('Y eksenini ters çevir', 'invertY'),
    ),
    h('div', { class: 'group' },
      h('h4', { text: 'Ses' }),
      slider('Ana ses', 'master', 0, 1, 0.01, (v) => Math.round(v * 100) + '%'),
      slider('Efektler', 'sfx', 0, 1, 0.01, (v) => Math.round(v * 100) + '%'),
      slider('Ortam', 'ambience', 0, 1, 0.01, (v) => Math.round(v * 100) + '%'),
      slider('Sesli sohbet', 'voice', 0, 1.5, 0.01, (v) => Math.round(v * 100) + '%'),
    ),
    h('div', { class: 'group' },
      h('h4', { text: 'Sesli sohbet' }),
      h('div', { class: 'srow' }, h('span', { text: 'Mikrofon' }), micState, h('span')),
      h('div', { class: 'row', style: { display: 'flex', gap: '10px', margin: '4px 0 8px' } }, micBtn),
      toggle('Bas-konuş (V)', 'pushToTalk', () => voice?.updateTrack()),
    ),
  );
}

export { PRESETS };
