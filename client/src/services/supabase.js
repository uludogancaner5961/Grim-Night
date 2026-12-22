// Supabase istemcisi: kayıt, giriş/çıkış, profil, istatistikler, maç geçmişi ve arkadaşlık.
// Anahtarlar kaynak koda yazılmaz; sunucunun /api/config uç noktasından (.env) gelir.
import { createClient } from '@supabase/supabase-js';

class SupabaseService {
  constructor() {
    this.client = null;
    this.session = null;
    this.profile = null;
    this.listeners = new Set();
  }

  get enabled() {
    return !!this.client;
  }
  get user() {
    return this.session?.user || null;
  }

  async init(cfg) {
    if (!cfg || !cfg.supabaseUrl || !cfg.supabaseAnonKey) return false;
    this.client = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    const { data } = await this.client.auth.getSession();
    this.session = data.session;
    if (this.session) await this.loadProfile();
    this.client.auth.onAuthStateChange(async (_ev, session) => {
      this.session = session;
      this.profile = session ? await this.loadProfile() : null;
      this.emit();
    });
    return true;
  }

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit() {
    for (const fn of this.listeners) fn(this);
  }

  async accessToken() {
    if (!this.client) return null;
    const { data } = await this.client.auth.getSession();
    return data.session?.access_token || null;
  }

  async signUp(email, password, username) {
    const { data, error } = await this.client.auth.signUp({ email, password, options: { data: { username } } });
    if (error) throw new Error(trError(error.message));
    return data;
  }

  async signIn(email, password) {
    const { error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(trError(error.message));
  }

  async signOut() {
    await this.client.auth.signOut();
    this.profile = null;
  }

  async loadProfile() {
    if (!this.user) return null;
    const { data } = await this.client.from('profiles').select('id, username, skin, created_at').eq('id', this.user.id).maybeSingle();
    this.profile = data;
    return data;
  }

  async updateProfile(patch) {
    const { error } = await this.client.from('profiles').update(patch).eq('id', this.user.id);
    if (error) throw new Error(trError(error.message));
    await this.loadProfile();
    this.emit();
  }

  async stats() {
    const { data } = await this.client.from('player_stats').select('*').eq('user_id', this.user.id).maybeSingle();
    return data || { games_played: 0, games_won: 0, games_lost: 0, escapes: 0, deaths: 0, items_collected: 0, total_seconds: 0 };
  }

  async history(limit = 15) {
    const { data } = await this.client
      .from('match_players')
      .select('result, escaped, died, items_collected, survived_seconds, created_at, matches(difficulty, duration_seconds, player_count)')
      .eq('user_id', this.user.id)
      .order('created_at', { ascending: false })
      .limit(limit);
    return data || [];
  }

  // ---------------- arkadaşlar ----------------
  async friends() {
    const me = this.user.id;
    const { data } = await this.client
      .from('friendships')
      .select('id, status, requester, addressee, req:profiles!friendships_requester_fkey(id, username), add:profiles!friendships_addressee_fkey(id, username)')
      .or(`requester.eq.${me},addressee.eq.${me}`);
    return (data || []).map((f) => {
      const other = f.requester === me ? f.add : f.req;
      return { id: f.id, status: f.status, incoming: f.addressee === me && f.status === 'pending', user: other };
    });
  }

  async searchUsers(q) {
    const { data } = await this.client.from('profiles').select('id, username').ilike('username', `%${q.replace(/[%_]/g, '')}%`).neq('id', this.user.id).limit(10);
    return data || [];
  }

  async addFriend(userId) {
    const { error } = await this.client.from('friendships').insert({ requester: this.user.id, addressee: userId });
    if (error) throw new Error(error.code === '23505' ? 'Bu kişiye zaten istek gönderdin.' : trError(error.message));
  }

  async acceptFriend(id) {
    const { error } = await this.client.from('friendships').update({ status: 'accepted' }).eq('id', id);
    if (error) throw new Error(trError(error.message));
  }

  async removeFriend(id) {
    const { error } = await this.client.from('friendships').delete().eq('id', id);
    if (error) throw new Error(trError(error.message));
  }
}

function trError(msg) {
  const m = String(msg || '');
  if (/Invalid login/i.test(m)) return 'E-posta ya da şifre hatalı.';
  if (/already registered/i.test(m)) return 'Bu e-posta ile zaten bir hesap var.';
  if (/Password should be/i.test(m)) return 'Şifre en az 6 karakter olmalı.';
  if (/Email not confirmed/i.test(m)) return 'E-posta adresini doğrulaman gerekiyor. Gelen kutunu kontrol et.';
  if (/duplicate key.*username/i.test(m)) return 'Bu kullanıcı adı alınmış.';
  return m;
}

export const supa = new SupabaseService();
