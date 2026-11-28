-- 八重山トラベラー：欠航予測の保存先
-- Supabase の SQL Editor に貼り付けて実行してください

-- 会員プラン（無料 / プラス / 事業者）
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'plus', 'business')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

drop policy if exists "自分のプランだけ読める" on public.profiles;
create policy "自分のプランだけ読める" on public.profiles
  for select using (auth.uid() = id);

-- 新規登録したユーザーに無料プランの行を自動で作る
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 航路×日ごとの欠航予測（毎朝 GitHub Actions が上書き保存する）
create table if not exists public.route_forecasts (
  route_id text not null,
  date date not null,
  risk real not null check (risk between 0 and 1),   -- 全便欠航の確率
  risk_level text not null check (risk_level in ('low', 'mid', 'high')),
  wave_max real,          -- その航路の最大波高（m）
  north_wave_max real,    -- 北側の海（鳩間沖）の最大波高
  south_wave_max real,    -- 南側の海（波照間沖）の最大波高
  model_version text,
  updated_at timestamptz not null default now(),
  primary key (route_id, date)
);
alter table public.route_forecasts enable row level security;

-- 誰でも3日先まで読める。プラス・事業者は全期間読める
drop policy if exists "予測の閲覧" on public.route_forecasts;
create policy "予測の閲覧" on public.route_forecasts
  for select using (
    date <= (now() at time zone 'Asia/Tokyo')::date + 2
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.plan in ('plus', 'business')
    )
  );
-- 書き込み用のポリシーは作らない（service_role キーだけが書き込める）
