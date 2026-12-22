import { config as loadEnv } from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '../..');
loadEnv({ path: path.join(ROOT, '.env') });

function list(v, def) {
  if (!v) return def;
  return v.split(',').map((s) => s.trim()).filter(Boolean);
}

export const CONFIG = {
  port: Number(process.env.PORT || 3000),
  corsOrigins: list(process.env.CORS_ORIGINS, ['http://localhost:5173', 'http://127.0.0.1:5173']),
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  stunUrls: list(process.env.STUN_URLS, ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302']),
  turnUrl: process.env.TURN_URL || '',
  turnUser: process.env.TURN_USERNAME || '',
  turnPass: process.env.TURN_CREDENTIAL || '',
  clientDist: path.join(ROOT, 'client', 'dist'),
  logLevel: process.env.LOG_LEVEL || 'info',
};

export function iceServers() {
  const servers = [{ urls: CONFIG.stunUrls }];
  if (CONFIG.turnUrl) servers.push({ urls: CONFIG.turnUrl, username: CONFIG.turnUser, credential: CONFIG.turnPass });
  return servers;
}

export const log = {
  info: (...a) => CONFIG.logLevel !== 'silent' && console.log('[grim]', ...a),
  warn: (...a) => CONFIG.logLevel !== 'silent' && console.warn('[grim]', ...a),
  error: (...a) => console.error('[grim]', ...a),
};
