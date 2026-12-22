// Başlatma ve yapılandırma testleri:
// - Supabase anahtar denetimi (yanlış alana yazılmış gizli anahtar istemciye gitmez)
// - Sunucu "node src/index.js" ile doğrudan başlar (Windows'ta da çalışan giriş noktası tespiti)
// - /api/config yanıtında gizli anahtar bulunmaz
// - Dolu portta anlaşılır hata ve sıfırdan farklı çıkış kodu
// Testlerdeki anahtarlar sahte imzalı örneklerdir; gerçek bir Supabase anahtarı değildir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeSupabaseEnv, keyKind } from '../src/database/supabaseConfig.js';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fakeJwt = (payload) => ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'sahte-imza'].join('.');
const ANON = fakeJwt({ role: 'anon', ref: 'testref' });
const SERVICE = fakeJwt({ role: 'service_role', ref: 'testref' });

test('supabase: anahtar türleri tanınır', () => {
  assert.equal(keyKind('').kind, 'missing');
  assert.equal(keyKind(ANON).kind, 'anon');
  assert.equal(keyKind(SERVICE).kind, 'service_role');
  assert.equal(keyKind('sb_publishable_abc').kind, 'publishable');
  assert.equal(keyKind('sb_secret_abc').kind, 'secret');
  assert.equal(keyKind('your-anon-key').kind, 'placeholder');
  assert.equal(keyKind('rastgele').kind, 'unknown');
});

test('supabase: yapılandırma denetimi', () => {
  const none = analyzeSupabaseEnv({});
  assert.equal(none.configured, false);
  assert.equal(none.clientEnabled, false);
  assert.equal(none.serverEnabled, false);

  const ok = analyzeSupabaseEnv({ url: 'https://testref.supabase.co', anonKey: ANON, serviceKey: SERVICE });
  assert.ok(ok.clientEnabled && ok.serverEnabled);
  assert.equal(ok.clientKey, ANON);
  assert.ok(!ok.lines.some((l) => l.level === 'error'));

  // gizli anahtar yanlışlıkla herkese açık alana yazılmış: istemciye ASLA gitmemeli
  const leak = analyzeSupabaseEnv({ url: 'https://testref.supabase.co', anonKey: SERVICE, serviceKey: SERVICE });
  assert.equal(leak.clientEnabled, false);
  assert.equal(leak.clientKey, null);
  assert.ok(leak.lines.some((l) => l.level === 'error' && l.text.includes('GİZLİ')));
  const leak2 = analyzeSupabaseEnv({ url: 'https://testref.supabase.co', anonKey: 'sb_secret_abc' });
  assert.equal(leak2.clientKey, null);

  // ters yazılmış anahtarlar
  const swapped = analyzeSupabaseEnv({ url: 'https://testref.supabase.co', anonKey: ANON, serviceKey: ANON });
  assert.equal(swapped.serverEnabled, false);
  assert.ok(swapped.lines.some((l) => l.level === 'error'));

  // eksik ve örnek değerler anlaşılır uyarı verir
  const partial = analyzeSupabaseEnv({ url: 'https://testref.supabase.co', anonKey: ANON });
  assert.ok(partial.clientEnabled && !partial.serverEnabled);
  assert.ok(partial.lines.some((l) => l.text.includes('SUPABASE_SERVICE_ROLE_KEY boş')));
  const ph = analyzeSupabaseEnv({ url: 'https://your-project.supabase.co', anonKey: ANON, serviceKey: SERVICE });
  assert.equal(ph.clientEnabled, false);
  assert.ok(ph.lines.some((l) => l.text.includes('örnek değer')));
  const other = analyzeSupabaseEnv({ url: 'https://baskaproje.supabase.co', anonKey: ANON, serviceKey: SERVICE });
  assert.ok(other.lines.some((l) => l.text.includes('başka bir Supabase projesine')));
});

function runServer(env) {
  const child = spawn(process.execPath, ['src/index.js'], { cwd: serverDir, env: { ...process.env, LOG_LEVEL: 'info', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.out = '';
  child.stdout.on('data', (d) => (child.out += d));
  child.stderr.on('data', (d) => (child.out += d));
  child.ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('sunucu başlamadı:\n' + child.out)), 15000);
    child.stdout.on('data', () => {
      const m = child.out.match(/sunucu hazır: http:\/\/localhost:(\d+)/);
      if (m) {
        clearTimeout(t);
        resolve(Number(m[1]));
      }
    });
    child.on('exit', (code) => {
      clearTimeout(t);
      reject(Object.assign(new Error('sunucu kapandı: ' + code), { code, out: child.out }));
    });
  });
  child.ready.catch(() => {}); // beklenen kapanışlar (dolu port testi) yakalanmamış hata sayılmasın
  child.done = new Promise((r) => child.on('exit', (code) => r(code)));
  return child;
}

test('sunucu: doğrudan başlar, /api/config gizli anahtarı içermez, dolu portta anlaşılır hata verir', async () => {
  const env = { PORT: '0', SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE };
  const a = runServer(env);
  const port = await a.ready;
  try {
    const health = await (await fetch(`http://127.0.0.1:${port}/api/health`)).json();
    assert.equal(health.ok, true);
    const raw = await (await fetch(`http://127.0.0.1:${port}/api/config`)).text();
    assert.ok(!raw.includes(SERVICE), '/api/config gizli anahtarı içermemeli');
    const cfg = JSON.parse(raw);
    assert.equal(cfg.supabaseAnonKey, ANON);
    assert.equal(cfg.serverSupabase, true);

    // aynı portta ikinci sunucu: anlaşılır hata + çıkış kodu 1
    const b = runServer({ ...env, PORT: String(port) });
    const code = await b.done;
    assert.equal(code, 1);
    assert.match(b.out, /Port \d+ kullanımda/);
  } finally {
    a.kill();
    await a.done;
  }

  // gizli anahtar yanlış alanda: istemciye hiçbir anahtar gitmez
  const c = runServer({ PORT: '0', SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_ANON_KEY: SERVICE, SUPABASE_SERVICE_ROLE_KEY: SERVICE });
  const port2 = await c.ready;
  try {
    const raw = await (await fetch(`http://127.0.0.1:${port2}/api/config`)).text();
    assert.ok(!raw.includes(SERVICE));
    assert.equal(JSON.parse(raw).supabaseAnonKey, null);
    assert.match(c.out, /GİZLİ bir anahtar/);
  } finally {
    c.kill();
    await c.done;
  }
});
