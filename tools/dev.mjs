// Geliştirme başlatıcısı: oyun sunucusunu (node --watch) ve Vite istemcisini birlikte başlatır.
//
// Windows, Linux ve macOS'ta aynı şekilde çalışır:
// - Kabuk (shell) kullanılmaz. Komutlar doğrudan Node ile başlatılır; bu yüzden "C:\Program Files\..." gibi
//   boşluk içeren yollar sorun çıkarmaz. Vite, npx/npx.cmd yerine kendi bin/vite.js dosyasıyla çalıştırılır.
// - Başlamadan önce Node sürümü, bağımlılıklar ve portlar kontrol edilir; sorun varsa ne yapılacağı yazılır.
// - Süreçlerden biri hata verip kapanırsa diğeri de düzgünce kapatılır.
// - CTRL+C iki süreci de kapatır (Windows'ta süreç ağacı taskkill /T ile kapatılır, yetim süreç kalmaz).
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const TAG = { dev: paint('33', '[grim-dev]'), sunucu: paint('35', '[sunucu]'), istemci: paint('36', '[istemci]') };

const say = (msg) => console.log(`${TAG.dev} ${msg}`);
function fail(title, lines = []) {
  console.error(`\n${TAG.dev} ${paint('31', 'BAŞLATILAMADI:')} ${title}`);
  for (const l of lines) console.error(`${TAG.dev}   ${l}`);
  console.error('');
  process.exit(1);
}

// ---------------------------------------------------------------- 1) Node sürümü
// Vite 8 ve @supabase/supabase-js 2.120, Node.js 22.12 veya üstünü gerektirir.
const MIN = [22, 12];
const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < MIN[0] || (maj === MIN[0] && min < MIN[1])) {
  fail(`Node.js ${MIN.join('.')} veya üstü gerekli. Şu an kurulu sürüm: ${process.versions.node}.`, [
    'https://nodejs.org adresinden güncel LTS sürümünü kur, terminali kapatıp yeniden aç ve tekrar dene.',
  ]);
}

// ---------------------------------------------------------------- 2) Bağımlılıklar
function resolveFrom(dir, request) {
  try {
    return createRequire(path.join(dir, 'package.json')).resolve(request);
  } catch {
    return null;
  }
}
const clientDir = path.join(root, 'client');
const serverDir = path.join(root, 'server');
const vitePkg = resolveFrom(clientDir, 'vite/package.json');
const missing = [];
if (!vitePkg) missing.push('vite (istemci)');
for (const dep of ['socket.io', 'express', 'dotenv']) if (!resolveFrom(serverDir, dep)) missing.push(`${dep} (sunucu)`);
if (missing.length) {
  fail('Bağımlılıklar kurulu değil: ' + missing.join(', '), ['Proje klasöründe şunu çalıştır:  npm install', 'Sonra tekrar:  npm run dev']);
}
const viteBin = (() => {
  const pkg = JSON.parse(fs.readFileSync(vitePkg, 'utf8'));
  const rel = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.vite;
  return path.resolve(path.dirname(vitePkg), rel || 'bin/vite.js');
})();

// ---------------------------------------------------------------- 3) .env (yalnızca port bilgisi için okunur)
// Sunucu .env dosyasını kendisi yükler; burada yalnızca PORT okunur. Ortamda tanımlı değer önceliklidir.
function readEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = raw.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, '');
    out[m[1]] = v.trim();
  }
  return out;
}
const envFile = path.join(root, '.env');
const fileEnv = readEnvFile(envFile);
if (!fs.existsSync(envFile)) say('.env dosyası yok; varsayılan ayarlar kullanılıyor (misafir modu). Supabase için: .env.example dosyasını .env olarak kopyala.');
const portValue = process.env.PORT || fileEnv.PORT || '3000';
const serverPort = Number(portValue);
if (!Number.isInteger(serverPort) || serverPort < 1 || serverPort > 65535) fail(`.env içindeki PORT geçersiz: "${portValue}"`, ['1 ile 65535 arasında bir sayı olmalı, örneğin PORT=3000']);

// ---------------------------------------------------------------- 4) Port kontrolü
function probePort(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', (e) => resolve(e.code || 'ERROR'));
    s.once('listening', () => s.close(() => resolve('free')));
    s.listen(port);
  });
}
function portAdvice(port, code) {
  if (code === 'EACCES') {
    return [
      `Port ${port} için izin yok. Windows'ta bazı portlar sistem tarafından ayrılmış olabilir`,
      '(kontrol: netsh interface ipv4 show excludedportrange protocol=tcp).',
      `.env dosyasında başka bir port seç, örneğin PORT=${port === 3000 ? 3100 : port + 100}`,
    ];
  }
  return [
    `Port ${port} başka bir program tarafından kullanılıyor (büyük ihtimalle açık kalmış başka bir GRIM NIGHT sunucusu).`,
    isWin ? `Hangi programın kullandığını görmek için:  netstat -ano | findstr :${port}` : `Hangi programın kullandığını görmek için:  lsof -i :${port}`,
    `O programı kapat ya da .env dosyasında başka bir port seç, örneğin PORT=${port + 1}`,
  ];
}

const serverProbe = await probePort(serverPort);
if (serverProbe !== 'free') fail(`Sunucu portu ${serverPort} kullanılamıyor (${serverProbe}).`, portAdvice(serverPort, serverProbe));

// İstemci (Vite) portu: 5173 doluysa sıradaki boş port seçilir ve bildirilir.
const wantClient = Number(process.env.CLIENT_PORT || fileEnv.CLIENT_PORT || 5173);
let clientPort = null;
for (let p = wantClient; p < wantClient + 20; p++) {
  if (p === serverPort) continue;
  if ((await probePort(p)) === 'free') {
    clientPort = p;
    break;
  }
}
if (!clientPort) fail(`İstemci için ${wantClient}-${wantClient + 19} aralığında boş port bulunamadı.`, ['Açık kalmış Vite/Node pencerelerini kapatıp tekrar dene.']);
if (clientPort !== wantClient) say(`Port ${wantClient} dolu; istemci ${clientPort} portunda açılacak.`);

// ---------------------------------------------------------------- 5) Süreçler
const serverUrl = `http://127.0.0.1:${serverPort}`;
const clientUrl = `http://localhost:${clientPort}`;
const children = [];
let shuttingDown = false;
let exitCode = 0;

function pipeLines(stream, tag, onLine) {
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  rl.on('line', (line) => {
    onLine?.(line);
    process.stdout.write(`${tag} ${line}\n`);
  });
}

function start(name, args, cwd, env, onLine) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    shell: false,
  });
  child.label = name;
  child.on('error', (e) => {
    console.error(`${TAG[name]} başlatılamadı: ${e.message}`);
    shutdown(1);
  });
  pipeLines(child.stdout, TAG[name], onLine);
  pipeLines(child.stderr, TAG[name], onLine);
  child.on('exit', (code, signal) => {
    child.exited = true;
    // CTRL+C bütün konsol grubuna gider; alt süreç bazen ana süreçten önce kapanır. Kısa bir süre bekleyip
    // kullanıcının kapattığı durumu hata gibi göstermeyelim.
    setTimeout(() => {
      if (shuttingDown) return;
      const byCtrlC = signal === 'SIGINT' || code === 130 || code === 3221225786; // 0xC000013A: Windows CTRL+C
      if (byCtrlC) {
        say('Kapatılıyor (CTRL+C)…');
        return shutdown(0);
      }
      const why = signal ? `sinyal ${signal}` : `çıkış kodu ${code}`;
      console.error(`\n${TAG.dev} ${paint('31', `${name === 'sunucu' ? 'Sunucu' : 'İstemci (Vite)'} beklenmedik şekilde kapandı (${why}).`)} Diğer süreç de kapatılıyor.`);
      shutdown(code || 1);
    }, 200);
  });
  children.push(child);
  return child;
}

function killTree(child) {
  if (!child || child.exited || child.pid == null) return;
  if (isWin) {
    // Windows'ta kill() yalnızca ana süreci kapatır; node --watch'ın alt süreci de kapansın diye ağaç olarak kapat.
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } else {
    try {
      child.kill('SIGTERM');
    } catch {
      /* zaten kapanmış */
    }
  }
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  exitCode = code;
  for (const c of children) killTree(c);
  const deadline = Date.now() + 4000;
  const wait = setInterval(() => {
    const alive = children.filter((c) => !c.exited);
    if (!alive.length || Date.now() > deadline) {
      clearInterval(wait);
      if (!isWin) for (const c of alive) {
        try {
          c.kill('SIGKILL');
        } catch {
          /* yok */
        }
      }
      process.exit(exitCode);
    }
  }, 100);
}

process.on('SIGINT', () => {
  say('Kapatılıyor (CTRL+C)…');
  shutdown(0);
});
process.on('SIGTERM', () => shutdown(0));
process.on('SIGHUP', () => shutdown(0)); // Windows'ta terminal penceresi kapatıldığında
process.on('exit', () => {
  for (const c of children) killTree(c);
});

// Sunucu çıktısından durumları yakala
let serverReady = false;
let clientReady = false;
function onServerLine(line) {
  if (line.includes('sunucu hazır')) {
    serverReady = true;
    maybeReady();
  }
  if (/Failed running|Completed running/.test(line) && !serverReady) {
    console.error(`\n${TAG.dev} ${paint('31', 'Sunucu başlarken hata verdi.')} Yukarıdaki [sunucu] satırlarına bak. İstemci de kapatılıyor.`);
    shutdown(1);
  } else if (/Failed running/.test(line) && serverReady) {
    say(paint('33', 'Sunucu çöktü. Hatayı düzeltip dosyayı kaydettiğinde otomatik yeniden başlayacak.'));
  }
}
function onClientLine(line) {
  if (!clientReady && /Local:|ready in/i.test(line)) {
    clientReady = true;
    maybeReady();
  }
}

say(`Node ${process.versions.node}, ${process.platform}. Sunucu portu ${serverPort}, istemci portu ${clientPort}.`);
// Vite farklı bir porta geçtiyse o adres de CORS listesinde olsun (kullanıcının listesi korunur)
const corsList = new Set(String(process.env.CORS_ORIGINS || fileEnv.CORS_ORIGINS || '').split(',').map((x) => x.trim()).filter(Boolean));
corsList.add(`http://localhost:${clientPort}`);
corsList.add(`http://127.0.0.1:${clientPort}`);
start('sunucu', ['--watch', 'src/index.js'], serverDir, {
  PORT: String(serverPort),
  CORS_ORIGINS: [...corsList].join(','),
}, onServerLine);
start('istemci', [viteBin, '--port', String(clientPort), '--strictPort'], clientDir, {
  GRIM_SERVER: serverUrl,
  ...(useColor ? { FORCE_COLOR: '1' } : { NO_COLOR: '1' }),
}, onClientLine);

// İkisi de hazır olunca istemci -> sunucu yolunu (Vite proxy) gerçekten dene
let announced = false;
async function maybeReady() {
  if (!serverReady || !clientReady || announced) return;
  announced = true;
  let direct = null;
  let proxied = null;
  for (let i = 0; i < 20 && (!direct || !proxied); i++) {
    try {
      direct ||= await (await fetch(`${serverUrl}/api/health`)).json();
    } catch {
      /* henüz değil */
    }
    try {
      proxied ||= await (await fetch(`${clientUrl}/api/health`)).json();
    } catch {
      /* henüz değil */
    }
    if (!direct || !proxied) await new Promise((r) => setTimeout(r, 250));
  }
  if (!direct?.ok) {
    console.error(`${TAG.dev} ${paint('31', `Sunucuya ${serverUrl} adresinden ulaşılamadı.`)} Güvenlik duvarı ya da başka bir program engelliyor olabilir.`);
    return;
  }
  if (!proxied?.ok) {
    console.error(`${TAG.dev} ${paint('31', 'İstemci açıldı ama sunucuya bağlanamıyor (Vite proxy).')} GRIM_SERVER=${serverUrl}`);
    return;
  }
  const line = '─'.repeat(54);
  console.log(`\n${TAG.dev} ${line}`);
  console.log(`${TAG.dev} ${paint('32', 'GRIM NIGHT hazır.')} İstemci sunucuya bağlanabiliyor.`);
  console.log(`${TAG.dev} Oyunu aç:   ${paint('1', clientUrl)}`);
  console.log(`${TAG.dev} Sunucu:     ${serverUrl}  (oyun durumu ve Socket.io)`);
  console.log(`${TAG.dev} Kapatmak için CTRL+C`);
  console.log(`${TAG.dev} ${line}\n`);
}
