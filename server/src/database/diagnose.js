// Supabase canlı bağlantı tanılaması (yalnızca okuma yapar, veritabanına hiçbir şey yazmaz).
//
// Kontroller:
// 1. Proje adresine ulaşılıyor mu, herkese açık anahtar geçerli mi (Auth ayarları uç noktası).
// 2. Gizli anahtar geçerli mi ve migration ile oluşan tablolar + apply_match_result fonksiyonu var mı
//    (PostgREST şema belgesi; yalnızca gizli anahtarla okunur).
// 3. RLS: herkese açık anahtarla (giriş yapmamış biri gibi) maç tablosundan satır okunamamalı.
import { supabaseStatus } from './supabase.js';

const TABLES = ['profiles', 'player_stats', 'matches', 'match_players', 'friendships'];
const RPC = 'apply_match_result';

async function get(url, key, timeoutMs, extraHeaders = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { apikey: key, Authorization: `Bearer ${key}`, ...extraHeaders }, signal: ctrl.signal });
    let body = null;
    const text = await res.text();
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
    return { status: res.status, body, headers: res.headers };
  } catch (e) {
    const code = e.name === 'AbortError' ? 'TIMEOUT' : e.cause?.code || e.cause?.errors?.[0]?.code || e.code || e.name;
    const text = {
      TIMEOUT: 'zaman aşımı',
      ENOTFOUND: 'adres bulunamadı (DNS)',
      EAI_AGAIN: 'adres çözülemedi (DNS / internet)',
      ECONNREFUSED: 'bağlantı reddedildi',
      ECONNRESET: 'bağlantı kesildi',
      ETIMEDOUT: 'bağlantı zaman aşımı',
      CERT_HAS_EXPIRED: 'sertifika hatası',
      UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'sertifika doğrulanamadı (kurumsal ağ / proxy)',
    }[code];
    return { status: 0, error: text || `${code}` };
  } finally {
    clearTimeout(t);
  }
}

export async function checkSupabase({ timeoutMs = 8000, status = supabaseStatus() } = {}) {
  const lines = [];
  const add = (level, text) => lines.push({ level, text });
  let ok = true;
  const bad = (text) => {
    ok = false;
    add('error', text);
  };
  if (!status.url || (!status.clientKey && !status.serverKey)) {
    add('info', 'Canlı test atlandı: geçerli bir Supabase yapılandırması yok.');
    return { ok: false, skipped: true, lines };
  }
  const base = status.url;

  // 1) herkese açık anahtar
  if (status.clientKey) {
    const r = await get(`${base}/auth/v1/settings`, status.clientKey, timeoutMs);
    if (r.status === 200) add('info', 'Proje adresine ulaşıldı, herkese açık anahtar geçerli (kayıt/giriş kullanılabilir).');
    else if (r.status === 0) bad(`Supabase'e ulaşılamadı (${r.error}). İnternet bağlantısını ve SUPABASE_URL değerini kontrol et.`);
    else if (r.status === 401 || r.status === 403) bad('Herkese açık anahtar (SUPABASE_ANON_KEY) reddedildi. Anahtarı Project Settings > API sayfasından yeniden kopyala.');
    else bad(`Auth uç noktası beklenmeyen yanıt verdi (HTTP ${r.status}).`);
    if (r.status === 200 && r.body && typeof r.body === 'object') {
      if (r.body.disable_signup) add('warn', 'Supabase projesinde yeni kayıtlar kapalı (Authentication > Providers).');
      if (r.body.mailer_autoconfirm === false) add('info', 'E-posta doğrulaması açık: yeni oyuncular giriş yapmadan önce e-postalarını onaylamalı.');
    }
  }

  // 2) gizli anahtar + şema
  let matchRows = null;
  if (status.serverKey) {
    const r = await get(`${base}/rest/v1/`, status.serverKey, timeoutMs, { Accept: 'application/openapi+json' });
    if (r.status === 0) bad(`Supabase REST uç noktasına ulaşılamadı (${r.error}).`);
    else if (r.status === 401 || r.status === 403) bad('Gizli anahtar (SUPABASE_SERVICE_ROLE_KEY) reddedildi. Anahtarı yeniden kopyala.');
    else if (r.status === 200 && r.body && typeof r.body === 'object' && r.body.paths) {
      const paths = Object.keys(r.body.paths);
      const missingTables = TABLES.filter((t) => !paths.includes('/' + t));
      const hasRpc = paths.includes('/rpc/' + RPC);
      if (missingTables.length) bad(`Eksik tablolar: ${missingTables.join(', ')}. supabase/migrations/0001_grim_night_init.sql dosyasını Supabase SQL Editor'da çalıştır.`);
      else add('info', `Tablolar hazır: ${TABLES.join(', ')}.`);
      if (!hasRpc) bad(`${RPC} fonksiyonu yok. Migration dosyasını çalıştır (istatistikler bu fonksiyonla güncellenir).`);
      else add('info', `${RPC} fonksiyonu hazır.`);
    } else {
      // şema belgesi kapalıysa tabloları tek tek dene
      const missingTables = [];
      for (const t of TABLES) {
        const q = await get(`${base}/rest/v1/${t}?select=*&limit=1`, status.serverKey, timeoutMs);
        if (q.status !== 200) missingTables.push(t);
      }
      if (missingTables.length) bad(`Okunamayan tablolar: ${missingTables.join(', ')}. Migration dosyasını çalıştır.`);
      else add('info', 'Tablolar okunabiliyor (fonksiyon kontrolü için şema belgesi kapalı).');
    }
    const c = await get(`${base}/rest/v1/matches?select=id&limit=1`, status.serverKey, timeoutMs);
    if (c.status === 200 && Array.isArray(c.body)) matchRows = c.body.length;
  }

  // 3) RLS: giriş yapmamış istemci maçları okuyamamalı
  if (status.clientKey && matchRows !== null) {
    const r = await get(`${base}/rest/v1/matches?select=id&limit=1`, status.clientKey, timeoutMs);
    if (r.status === 200 && Array.isArray(r.body) && r.body.length > 0) bad('RLS sorunu: giriş yapmamış istemci maç kayıtlarını okuyabiliyor. Migration dosyasındaki RLS bölümünü çalıştır.');
    else if (matchRows > 0) add('info', 'RLS çalışıyor: giriş yapmamış istemci maç kayıtlarını göremiyor.');
    else add('info', 'RLS okuma testi sonuçsuz: henüz kayıtlı maç yok (ilk maçtan sonra tekrar çalıştır).');
  }
  return { ok, skipped: false, lines };
}
