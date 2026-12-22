// GRIM NIGHT sunucusu: Express (API + derlenmiş istemci) + Socket.io (gerçek zamanlı multiplayer)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { CONFIG, iceServers, log } from './config.js';
import { RoomManager } from './rooms/RoomManager.js';
import { createNetworking } from './networking/socketHandlers.js';
import { supabaseEnabled, supabaseStatus, publicSupabaseConfig } from './database/supabase.js';
import { checkSupabase } from './database/diagnose.js';

export function startServer({ port = CONFIG.port, debug = process.env.GRIM_DEBUG === '1', quiet = false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true, rooms: rooms.rooms.size, uptime: process.uptime() }));
  app.get('/api/config', (_req, res) =>
    res.json({
      ...publicSupabaseConfig(),
      supabase: supabaseStatus().clientEnabled,
      serverSupabase: supabaseEnabled(),
      iceServers: iceServers(),
      version: '0.1.0',
    }),
  );

  if (fs.existsSync(CONFIG.clientDist)) {
    app.use(express.static(CONFIG.clientDist, { maxAge: '1h', index: false }));
    app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(path.join(CONFIG.clientDist, 'index.html')));
  }

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: CONFIG.corsOrigins, credentials: true },
    pingInterval: 10000,
    pingTimeout: 12000,
    maxHttpBufferSize: 64 * 1024,
  });
  const rooms = new RoomManager();
  createNetworking(io, rooms, { debug });

  return new Promise((resolve, reject) => {
    server.once('error', (e) => {
      if (e.code === 'EADDRINUSE') e.message = `Port ${port} kullanımda. Açık kalmış başka bir sunucuyu kapat ya da .env içinde PORT değerini değiştir.`;
      else if (e.code === 'EACCES') e.message = `Port ${port} için izin yok. .env içinde başka bir PORT seç (örneğin 3100).`;
      reject(e);
    });
    server.listen(port, () => {
      const addr = server.address();
      if (!quiet) log.info(`sunucu hazır: http://localhost:${addr.port} ${debug ? '(DEBUG)' : ''}`);
      resolve({ server, io, rooms, port: addr.port, close: () => new Promise((r) => { io.close(); server.close(() => r()); }) });
    });
  });
}

// Bu dosya doğrudan "node src/index.js" ile mi çalıştırıldı? (Windows yolları ve boşluklar için fileURLToPath)
function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    const a = fs.realpathSync(path.resolve(process.argv[1]));
    const b = fs.realpathSync(fileURLToPath(import.meta.url));
    return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  // Supabase durumu ayrı bildirilir: Supabase sorunu oyunun başlamasını engellemez.
  for (const line of supabaseStatus().lines) log[line.level](line.text);
  startServer()
    .then(() => {
      if (supabaseEnabled()) {
        checkSupabase({ timeoutMs: 6000 }).then((r) => {
          for (const line of r.lines) log[line.level](`Supabase: ${line.text}`);
        });
      }
    })
    .catch((e) => {
      log.error(`sunucu başlatılamadı: ${e.message}`);
      process.exitCode = 1;
    });
}
