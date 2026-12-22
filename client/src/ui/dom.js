// Küçük DOM yardımcıları (metinler her zaman textContent ile eklenir – XSS güvenli)
import { audio } from '../audio/AudioEngine.js';

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v; // yalnızca sabit SVG ikonları için kullanılır
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function btn(label, onClick, cls = '') {
  return h('button', {
    class: 'btn ' + cls,
    onclick: (e) => {
      audio.uiSound('ui_click');
      onClick(e);
    },
    onmouseenter: () => audio.uiSound('ui_hover'),
  }, label);
}

const toastRoot = () => {
  let r = document.querySelector('.toasts');
  if (!r) {
    r = h('div', { class: 'toasts' });
    document.getElementById('ui').append(r);
  }
  return r;
};

export function toast(text, tone = 'info', life = 4) {
  const t = h('div', { class: 'toast ' + tone, text });
  t.style.setProperty('--life', life + 's');
  toastRoot().append(t);
  setTimeout(() => t.remove(), (life + 0.6) * 1000);
  while (toastRoot().children.length > 4) toastRoot().firstChild.remove();
  audio.uiSound?.('ui_toast');
}

export const ICONS = {
  heart: '<svg viewBox="0 0 24 24" fill="#e0303c"><path d="M12 21s-7.5-4.6-9.6-9.1C.9 8.3 3.1 4.5 6.8 4.5c2 0 3.6 1.1 5.2 3 1.6-1.9 3.2-3 5.2-3 3.7 0 5.9 3.8 4.4 7.4C19.5 16.4 12 21 12 21z"/></svg>',
  lung: '<svg viewBox="0 0 24 24" fill="none" stroke="#6fc3c9" stroke-width="2" stroke-linecap="round"><path d="M12 3v8M12 11c-2 0-3-2-5-2S3 12 3 16s2 5 4 5 4-2 4-6M12 11c2 0 3-2 5-2s4 3 4 7-2 5-4 5-4-2-4-6"/></svg>',
  people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M16 14.5c2.8.2 4.7 2 5.4 5"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
};
