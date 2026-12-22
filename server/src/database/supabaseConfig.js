// Supabase ortam değişkenlerini denetler. Anahtar değerleri asla loglanmaz; yalnızca türleri belirlenir.
//
// Amaç:
// - Eksik ya da yarım yapılandırmayı anlaşılır biçimde bildirmek.
// - Gizli anahtarın (service_role / sb_secret_) yanlışlıkla herkese açık alana yazılması durumunda onu istemciye
//   GÖNDERMEMEK.
// - Supabase sorunlarını oyun sunucusunun başlatılmasından ayırmak: Supabase yoksa ya da hatalıysa oyun misafir
//   modunda çalışmaya devam eder.

function decodeJwtPayload(key) {
  const parts = key.split('.');
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

const PLACEHOLDER = /^(your|xxx|example|changeme|ornek|örnek|<|\.\.\.)|your[-_]?project|xxxxx|proje[-_]?ref/i;

// Anahtar türü: missing | placeholder | anon | publishable | service_role | secret | unknown
export function keyKind(key) {
  const k = String(key || '').trim();
  if (!k) return { kind: 'missing' };
  if (PLACEHOLDER.test(k)) return { kind: 'placeholder' };
  if (k.startsWith('sb_publishable_')) return { kind: 'publishable' };
  if (k.startsWith('sb_secret_')) return { kind: 'secret' };
  const p = decodeJwtPayload(k);
  if (p && p.role === 'anon') return { kind: 'anon', ref: p.ref || null };
  if (p && p.role === 'service_role') return { kind: 'service_role', ref: p.ref || null };
  return { kind: 'unknown' };
}

export const isPublicKind = (k) => k === 'anon' || k === 'publishable';
export const isSecretKind = (k) => k === 'service_role' || k === 'secret';

// URL'den proje kimliği (https://<ref>.supabase.co)
function projectRef(url) {
  const m = /^https:\/\/([a-z0-9]+)\.supabase\.(co|in)\/?$/i.exec(url);
  return m ? m[1].toLowerCase() : null;
}

export function analyzeSupabaseEnv({ url = '', anonKey = '', serviceKey = '' } = {}) {
  const lines = [];
  const add = (level, text) => lines.push({ level, text });
  const u = String(url || '').trim().replace(/\/+$/, '');
  const anon = keyKind(anonKey);
  const svc = keyKind(serviceKey);

  if (!u && anon.kind === 'missing' && svc.kind === 'missing') {
    add('info', 'Supabase yapılandırılmadı: oyun misafir modunda çalışır; hesap, profil, istatistik ve arkadaş özellikleri kapalı. Bu durum oyunun başlamasını etkilemez.');
    return { url: '', clientEnabled: false, serverEnabled: false, clientKey: null, serverKey: null, lines, configured: false };
  }

  let urlOk = false;
  if (!u) add('warn', 'SUPABASE_URL boş. Anahtarlar girilmiş ama proje adresi yok; Supabase devre dışı.');
  else if (PLACEHOLDER.test(u)) add('warn', 'SUPABASE_URL hâlâ örnek değer gibi görünüyor. Project Settings > API sayfasındaki Project URL değerini yaz.');
  else if (!/^https?:\/\/[^\s/]+/i.test(u)) add('warn', `SUPABASE_URL geçerli bir adres değil. Örnek biçim: https://<proje-kimliği>.supabase.co`);
  else urlOk = true;
  const ref = urlOk ? projectRef(u) : null;

  // herkese açık anahtar (istemciye gider)
  let clientKey = null;
  if (isSecretKind(anon.kind)) {
    add('error', 'SUPABASE_ANON_KEY alanına GİZLİ bir anahtar (service_role / sb_secret_) yazılmış. Güvenlik için bu anahtar istemciye gönderilmiyor ve giriş kapatıldı. Bu alana anon / publishable anahtarı yaz ve gizli anahtarı yenilemeyi (rotate) düşün.');
  } else if (anon.kind === 'missing') {
    if (urlOk) add('warn', 'SUPABASE_ANON_KEY boş: oyuncular kayıt olamaz ve giriş yapamaz (misafir olarak oynanır).');
  } else if (anon.kind === 'placeholder') {
    add('warn', 'SUPABASE_ANON_KEY hâlâ örnek değer gibi görünüyor; giriş kapalı.');
  } else if (anon.kind === 'unknown') {
    add('warn', 'SUPABASE_ANON_KEY tanınan bir Supabase anahtarına benzemiyor (anon JWT ya da sb_publishable_ bekleniyor); giriş kapalı.');
  } else {
    clientKey = String(anonKey).trim();
    if (ref && anon.ref && anon.ref !== ref) add('warn', 'SUPABASE_ANON_KEY başka bir Supabase projesine ait görünüyor (URL ile eşleşmiyor).');
  }

  // gizli anahtar (yalnızca sunucuda)
  let serverKey = null;
  if (isPublicKind(svc.kind)) {
    add('error', 'SUPABASE_SERVICE_ROLE_KEY alanına herkese açık (anon / publishable) anahtar yazılmış. Sunucu maç sonuçlarını kaydedemez ve girişleri doğrulayamaz. Project Settings > API sayfasındaki service_role / secret anahtarı yaz.');
  } else if (svc.kind === 'missing') {
    if (urlOk) add('warn', 'SUPABASE_SERVICE_ROLE_KEY boş: sunucu oturumları doğrulayamaz, maç sonuçları ve istatistikler kaydedilmez, arkadaş daveti çalışmaz.');
  } else if (svc.kind === 'placeholder') {
    add('warn', 'SUPABASE_SERVICE_ROLE_KEY hâlâ örnek değer gibi görünüyor; sunucu tarafı Supabase kapalı.');
  } else if (svc.kind === 'unknown') {
    add('warn', 'SUPABASE_SERVICE_ROLE_KEY tanınan bir Supabase anahtarına benzemiyor (service_role JWT ya da sb_secret_ bekleniyor); sunucu tarafı Supabase kapalı.');
  } else {
    serverKey = String(serviceKey).trim();
    if (ref && svc.ref && svc.ref !== ref) add('warn', 'SUPABASE_SERVICE_ROLE_KEY başka bir Supabase projesine ait görünüyor (URL ile eşleşmiyor).');
  }
  if (clientKey && serverKey && clientKey === serverKey) {
    add('error', 'SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY aynı. İstemci anahtarı kapatıldı.');
    clientKey = null;
  }

  const clientEnabled = urlOk && !!clientKey;
  const serverEnabled = urlOk && !!serverKey;
  if (clientEnabled && serverEnabled) add('info', 'Supabase yapılandırması tamam (URL, herkese açık anahtar, gizli anahtar). Gizli anahtar yalnızca sunucuda kalır.');
  else if (clientEnabled && !serverEnabled) add('warn', 'Giriş açık ama sunucu tarafı kapalı: oyuncular giriş yapabilir, fakat sunucu onları misafir sayar ve istatistik kaydetmez.');
  return { url: urlOk ? u : '', clientEnabled, serverEnabled, clientKey: clientEnabled ? clientKey : null, serverKey: serverEnabled ? serverKey : null, lines, configured: true };
}
