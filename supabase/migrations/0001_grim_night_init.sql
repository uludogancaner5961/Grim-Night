-- GRIM NIGHT – Supabase şeması
-- Profiller, oyuncu istatistikleri, maçlar, maç oyuncuları, arkadaşlıklar.
-- Maç sonuçlarını yalnızca oyun sunucusu (service role) yazar; istemciler kendi istatistiklerini değiştiremez.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- PROFİLLER
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (char_length(username) between 3 and 18),
  skin smallint not null default 0 check (skin between 0 and 7),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- İSTATİSTİKLER
-- ---------------------------------------------------------------------------
create table if not exists public.player_stats (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  games_played integer not null default 0,
  games_won integer not null default 0,
  games_lost integer not null default 0,
  escapes integer not null default 0,
  deaths integer not null default 0,
  items_collected integer not null default 0,
  total_seconds integer not null default 0,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- MAÇLAR / OYUN GEÇMİŞİ
-- ---------------------------------------------------------------------------
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  room_code text not null,
  seed bigint not null,
  difficulty text not null check (difficulty in ('normal', 'hard')),
  result text not null check (result in ('win', 'lose')),
  duration_seconds integer not null default 0,
  player_count integer not null default 1,
  objectives_completed integer not null default 0,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);

create table if not exists public.match_players (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  result text not null check (result in ('win', 'lose')),
  escaped boolean not null default false,
  died boolean not null default false,
  items_collected integer not null default 0,
  damage_taken integer not null default 0,
  hints_used integer not null default 0,
  survived_seconds integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists match_players_user_idx on public.match_players (user_id, created_at desc);
create index if not exists match_players_match_idx on public.match_players (match_id);

-- ---------------------------------------------------------------------------
-- ARKADAŞLIKLAR
-- ---------------------------------------------------------------------------
create table if not exists public.friendships (
  id bigint generated always as identity primary key,
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  constraint friendships_not_self check (requester <> addressee),
  constraint friendships_unique unique (requester, addressee)
);
create index if not exists friendships_addressee_idx on public.friendships (addressee);

-- Ters yönde de aynı çift olmasın
create unique index if not exists friendships_pair_idx on public.friendships (least(requester, addressee), greatest(requester, addressee));

-- ---------------------------------------------------------------------------
-- YENİ KULLANICI: profil + istatistik satırı
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base text;
  candidate text;
  n integer := 0;
begin
  base := coalesce(nullif(trim(new.raw_user_meta_data ->> 'username'), ''), 'oyuncu');
  base := left(regexp_replace(base, '[^[:alnum:]_ğüşıöçĞÜŞİÖÇ\.-]', '', 'g'), 14);
  if char_length(base) < 3 then
    base := 'oyuncu';
  end if;
  candidate := base;
  while exists (select 1 from public.profiles where username = candidate) loop
    n := n + 1;
    candidate := left(base, 14) || n::text;
  end loop;
  insert into public.profiles (id, username) values (new.id, candidate);
  insert into public.player_stats (user_id) values (new.id);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- MAÇ SONUCU (yalnızca sunucu çağırır)
-- ---------------------------------------------------------------------------
create or replace function public.apply_match_result(
  p_user uuid,
  p_won boolean,
  p_escaped boolean,
  p_died boolean,
  p_items integer,
  p_seconds integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.player_stats (user_id) values (p_user) on conflict (user_id) do nothing;
  update public.player_stats
     set games_played = games_played + 1,
         games_won = games_won + case when p_won then 1 else 0 end,
         games_lost = games_lost + case when p_won then 0 else 1 end,
         escapes = escapes + case when p_escaped then 1 else 0 end,
         deaths = deaths + case when p_died then 1 else 0 end,
         items_collected = items_collected + greatest(p_items, 0),
         total_seconds = total_seconds + greatest(p_seconds, 0),
         updated_at = now()
   where user_id = p_user;
end;
$$;

revoke all on function public.apply_match_result(uuid, boolean, boolean, boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.apply_match_result(uuid, boolean, boolean, boolean, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- SATIR DÜZEYİ GÜVENLİK (RLS)
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.player_stats enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;
alter table public.friendships enable row level security;

-- profiller: giriş yapmış herkes kullanıcı adlarını görebilir (arkadaş arama), herkes yalnızca kendini günceller
drop policy if exists "profiles_read" on public.profiles;
create policy "profiles_read" on public.profiles for select to authenticated using (true);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- istatistikler: yalnızca kendi istatistiğini okur; yazma yok (sunucu yazar)
drop policy if exists "stats_read_own" on public.player_stats;
create policy "stats_read_own" on public.player_stats for select to authenticated using (user_id = auth.uid());

-- maç oyuncuları: yalnızca kendi satırları
drop policy if exists "mp_read_own" on public.match_players;
create policy "mp_read_own" on public.match_players for select to authenticated using (user_id = auth.uid());

-- maçlar: yalnızca katıldığı maçlar
drop policy if exists "matches_read_participant" on public.matches;
create policy "matches_read_participant" on public.matches for select to authenticated
  using (exists (select 1 from public.match_players mp where mp.match_id = matches.id and mp.user_id = auth.uid()));

-- arkadaşlıklar
drop policy if exists "friends_read" on public.friendships;
create policy "friends_read" on public.friendships for select to authenticated
  using (auth.uid() in (requester, addressee));
drop policy if exists "friends_request" on public.friendships;
create policy "friends_request" on public.friendships for insert to authenticated
  with check (requester = auth.uid() and status = 'pending');
drop policy if exists "friends_accept" on public.friendships;
create policy "friends_accept" on public.friendships for update to authenticated
  using (addressee = auth.uid()) with check (addressee = auth.uid() and status = 'accepted');
drop policy if exists "friends_delete" on public.friendships;
create policy "friends_delete" on public.friendships for delete to authenticated
  using (auth.uid() in (requester, addressee));

-- Kolon düzeyinde güvenlik: kullanıcı profilinde yalnızca username ve skin güncellenebilir
revoke update on public.profiles from authenticated;
grant update (username, skin) on public.profiles to authenticated;
