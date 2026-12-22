// Sunucu tarafı Supabase erişimi (service role). Maç sonuçları yalnızca sunucu tarafından yazılır,
// böylece istemciler istatistiklerini sahte şekilde değiştiremez.
import { createClient } from '@supabase/supabase-js';
import { CONFIG, log } from '../config.js';
import { analyzeSupabaseEnv } from './supabaseConfig.js';

// Ortam değişkenleri bir kez denetlenir (anahtar değerleri loglanmaz)
const STATUS = analyzeSupabaseEnv({ url: CONFIG.supabaseUrl, anonKey: CONFIG.supabaseAnonKey, serviceKey: CONFIG.supabaseServiceKey });

let admin = null;
if (STATUS.serverEnabled) {
  admin = createClient(STATUS.url, STATUS.serverKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function supabaseEnabled() {
  return !!admin;
}

// Denetim sonucu: { clientEnabled, serverEnabled, url, clientKey (yalnızca herkese açık anahtar), lines }
export function supabaseStatus() {
  return STATUS;
}

// İstemciye gönderilebilecek yapılandırma. Gizli anahtar burada asla yer almaz.
export function publicSupabaseConfig() {
  return STATUS.clientEnabled ? { supabaseUrl: STATUS.url, supabaseAnonKey: STATUS.clientKey } : { supabaseUrl: null, supabaseAnonKey: null };
}

// Erişim jetonunu doğrula -> { userId, username } | null
export async function verifyAccessToken(token) {
  if (!admin || !token) return null;
  try {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user) return null;
    const userId = data.user.id;
    const { data: prof } = await admin.from('profiles').select('username').eq('id', userId).maybeSingle();
    return { userId, username: prof?.username || data.user.email?.split('@')[0] || 'Oyuncu' };
  } catch (e) {
    log.warn('token doğrulama hatası', e.message);
    return null;
  }
}

// Maç sonucunu kaydet. players: [{userId, result, escaped, died, itemsCollected, damageTaken, hintsUsed, survivedSeconds}]
export async function recordMatch(match) {
  if (!admin) return { skipped: true };
  try {
    const { data: m, error } = await admin
      .from('matches')
      .insert({
        room_code: match.roomCode,
        seed: match.seed,
        difficulty: match.difficulty,
        result: match.result,
        duration_seconds: Math.round(match.duration),
        player_count: match.playerCount,
        objectives_completed: match.objectivesCompleted,
        ended_at: new Date().toISOString(),
      })
      .select('id')
      .single();
    if (error) throw error;
    const rows = match.players
      .filter((p) => p.userId)
      .map((p) => ({
        match_id: m.id,
        user_id: p.userId,
        result: p.result,
        escaped: p.escaped,
        died: p.died,
        items_collected: p.itemsCollected,
        damage_taken: Math.round(p.damageTaken),
        hints_used: p.hintsUsed,
        survived_seconds: Math.round(p.survivedSeconds),
      }));
    if (rows.length) {
      const { error: e2 } = await admin.from('match_players').insert(rows);
      if (e2) throw e2;
      for (const r of rows) {
        const { error: e3 } = await admin.rpc('apply_match_result', {
          p_user: r.user_id,
          p_won: r.result === 'win',
          p_escaped: r.escaped,
          p_died: r.died,
          p_items: r.items_collected,
          p_seconds: r.survived_seconds,
        });
        if (e3) log.warn('istatistik güncellenemedi', e3.message);
      }
    }
    return { ok: true, id: m.id };
  } catch (e) {
    log.error('maç kaydedilemedi', e.message);
    return { ok: false, error: e.message };
  }
}

export async function areFriends(a, b) {
  if (!admin || !a || !b) return false;
  const { data } = await admin
    .from('friendships')
    .select('id')
    .eq('status', 'accepted')
    .or(`and(requester.eq.${a},addressee.eq.${b}),and(requester.eq.${b},addressee.eq.${a})`)
    .limit(1);
  return !!(data && data.length);
}
