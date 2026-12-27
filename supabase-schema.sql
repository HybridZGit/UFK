-- UCS Supabase schema v4 — fighter avatars, smart rankings, account wallets + betting
-- Run this entire file in Supabase SQL Editor. Safe to run over the previous UCS/UFK schema.
-- UCS Credits are virtual league currency only; this schema is not for real-money gambling.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  is_admin boolean not null default false,
  display_name text,
  region text,
  platform text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles add column if not exists display_name text;
alter table public.profiles add column if not exists region text;
alter table public.profiles add column if not exists platform text;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

create table if not exists public.wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance numeric(12,2) not null default 5000 check (balance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.fighters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  name text not null unique,
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  draws integer not null default 0 check (draws >= 0),
  region text,
  platform text,
  avatar_url text,
  resume numeric(3,1) not null default 0,
  momentum numeric(3,1) not null default 0,
  finishing numeric(3,1) not null default 0,
  activity numeric(3,1) not null default 0,
  big_fight numeric(3,1) not null default 0,
  score numeric(3,1) not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.fighters add column if not exists user_id uuid unique references auth.users(id) on delete set null;
alter table public.fighters add column if not exists platform text;
alter table public.fighters add column if not exists avatar_url text;

create table if not exists public.champions (
  division text primary key,
  fighter_id uuid references public.fighters(id) on delete set null,
  defenses integer not null default 0 check (defenses >= 0),
  granted_at timestamptz not null default now()
);
-- Retire older title labels and migrate the league divisions to UCS branding.
delete from public.champions where division in ('RBC','ABC','UFK IC');
insert into public.champions (division,fighter_id,defenses,granted_at)
select replace(division,'UFK','UCS'), fighter_id, defenses, granted_at
from public.champions where division in ('UFK World','UFK PS5','UFK PC','UFK XBOX')
on conflict (division) do update set fighter_id=excluded.fighter_id, defenses=excluded.defenses, granted_at=excluded.granted_at;
delete from public.champions where division in ('UFK World','UFK PS5','UFK PC','UFK XBOX');

create table if not exists public.results (
  id uuid primary key default gen_random_uuid(),
  winner_id uuid references public.fighters(id) on delete set null,
  loser_id uuid references public.fighters(id) on delete set null,
  method text not null,
  event_date date not null,
  created_at timestamptz not null default now()
);
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  event_date date not null,
  details text,
  status text not null default 'upcoming' check (status in ('upcoming','live','completed')),
  created_at timestamptz not null default now()
);
create table if not exists public.contract_activity (
  id uuid primary key default gen_random_uuid(),
  fighter_id uuid references public.fighters(id) on delete cascade,
  action text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.betting_markets (
  id uuid primary key default gen_random_uuid(),
  fighter_a_id uuid references public.fighters(id) on delete cascade,
  fighter_b_id uuid references public.fighters(id) on delete cascade,
  odds_a text not null,
  odds_b text not null,
  is_open boolean not null default true,
  created_at timestamptz not null default now(),
  check (fighter_a_id is distinct from fighter_b_id)
);
create table if not exists public.user_bets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  market_id uuid references public.betting_markets(id) on delete set null,
  selection_fighter_id uuid references public.fighters(id) on delete set null,
  stake numeric(12,2) not null check (stake > 0),
  odds text not null,
  potential_return numeric(12,2) not null check (potential_return >= 0),
  status text not null default 'open' check (status in ('open','won','lost','void')),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create table if not exists public.league_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Create profile + wallet automatically for every Supabase Auth account.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, region, platform)
  values (
    new.id,
    nullif(new.raw_user_meta_data->>'fighter_name',''),
    nullif(new.raw_user_meta_data->>'region',''),
    coalesce(nullif(upper(new.raw_user_meta_data->>'platform'),''), 'PS5')
  )
  on conflict (id) do nothing;

  insert into public.wallets (user_id, balance)
  values (new.id, 5000)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Backfill wallets/profiles for accounts that existed before v3.
insert into public.profiles (id, display_name, region, platform)
select u.id,
       nullif(u.raw_user_meta_data->>'fighter_name',''),
       nullif(u.raw_user_meta_data->>'region',''),
       coalesce(nullif(upper(u.raw_user_meta_data->>'platform'),''), 'PS5')
from auth.users u
on conflict (id) do nothing;

insert into public.wallets (user_id, balance)
select id, 5000 from auth.users
on conflict (user_id) do nothing;

create or replace function public.is_ufk_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select is_admin from public.profiles where id = (select auth.uid())), false);
$$;

-- Atomic server-side wager placement. Users cannot directly edit wallet balances.
create or replace function public.place_ufk_bet(p_market_id uuid, p_selection_id uuid, p_stake numeric)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_market public.betting_markets%rowtype;
  v_balance numeric(12,2);
  v_odds_text text;
  v_odds numeric;
  v_return numeric(12,2);
  v_bet_id uuid;
begin
  if v_uid is null then raise exception 'Sign in to place a UFK bet.'; end if;
  if p_stake is null or p_stake < 1 then raise exception 'Minimum stake is UF 1.'; end if;

  select * into v_market from public.betting_markets where id = p_market_id and is_open = true;
  if not found then raise exception 'This betting market is closed.'; end if;
  if p_selection_id <> v_market.fighter_a_id and p_selection_id <> v_market.fighter_b_id then
    raise exception 'Invalid fighter selection.';
  end if;

  select balance into v_balance from public.wallets where user_id = v_uid for update;
  if not found then raise exception 'UFK wallet not found. Run the latest database schema.'; end if;
  if v_balance < p_stake then raise exception 'Not enough UFK Credits.'; end if;

  v_odds_text := case when p_selection_id = v_market.fighter_a_id then v_market.odds_a else v_market.odds_b end;
  begin
    v_odds := regexp_replace(v_odds_text, '[^0-9+.-]', '', 'g')::numeric;
  exception when others then
    v_odds := 0;
  end;

  if v_odds > 0 then
    v_return := round(p_stake + (p_stake * v_odds / 100), 2);
  elsif v_odds < 0 then
    v_return := round(p_stake + (p_stake * 100 / abs(v_odds)), 2);
  else
    v_return := p_stake;
  end if;

  update public.wallets set balance = balance - p_stake, updated_at = now() where user_id = v_uid;
  insert into public.user_bets (user_id, market_id, selection_fighter_id, stake, odds, potential_return)
  values (v_uid, p_market_id, p_selection_id, p_stake, v_odds_text, v_return)
  returning id into v_bet_id;
  return v_bet_id;
end;
$$;



-- Backfill public avatar links for already-linked fighter accounts.
update public.fighters f set avatar_url=p.avatar_url, updated_at=now()
from public.profiles p where f.user_id=p.id and f.avatar_url is null and p.avatar_url is not null;

-- Public fighter avatar storage. Users may only write inside their own auth-id folder.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('fighter-avatars','fighter-avatars',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true, file_size_limit=5242880, allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "public fighter avatar read" on storage.objects;
create policy "public fighter avatar read" on storage.objects for select to public using (bucket_id='fighter-avatars');
drop policy if exists "fighter avatar upload" on storage.objects;
create policy "fighter avatar upload" on storage.objects for insert to authenticated
with check (bucket_id='fighter-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "fighter avatar update" on storage.objects;
create policy "fighter avatar update" on storage.objects for update to authenticated
using (bucket_id='fighter-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text)
with check (bucket_id='fighter-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "fighter avatar delete" on storage.objects;
create policy "fighter avatar delete" on storage.objects for delete to authenticated
using (bucket_id='fighter-avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);

-- Safely copy account identity fields into the user's linked public fighter row.
create or replace function public.sync_my_fighter_identity()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sign in first.'; end if;
  update public.fighters f
  set name=coalesce(nullif(p.display_name,''),f.name),
      region=p.region,
      platform=p.platform,
      avatar_url=p.avatar_url,
      updated_at=now()
  from public.profiles p
  where p.id=v_uid and f.user_id=v_uid;
end;
$$;

-- Smart ranking model: record strength + recent form + finishes + activity + championship experience.
-- This is deterministic/transparent rather than pretending a browser-side model is AI.
create or replace function public.recalculate_ucs_rankings()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f record;
  v_total numeric;
  v_win_rate numeric;
  v_recent_count integer;
  v_recent_points numeric;
  v_ko_wins integer;
  v_recent_activity integer;
  v_titles integer;
  v_resume numeric;
  v_momentum numeric;
  v_finishing numeric;
  v_activity numeric;
  v_big numeric;
  v_score numeric;
begin
  if auth.uid() is not null and not public.is_ufk_admin() then
    raise exception 'Admin permission required.';
  end if;

  for f in select * from public.fighters where active=true loop
    v_total := coalesce(f.wins,0)+coalesce(f.losses,0)+coalesce(f.draws,0);
    v_win_rate := case when v_total>0 then f.wins/v_total else 0 end;

    select count(*), coalesce(sum(case when r.winner_id=f.id then 1 when r.loser_id=f.id then -1 else 0 end),0)
      into v_recent_count,v_recent_points
      from (select * from public.results where winner_id=f.id or loser_id=f.id order by event_date desc, created_at desc limit 5) r;

    select count(*) into v_ko_wins from public.results r where r.winner_id=f.id and upper(r.method) like '%KO%';
    select count(*) into v_recent_activity from public.results r where (r.winner_id=f.id or r.loser_id=f.id) and r.event_date >= current_date-120;
    select count(*) into v_titles from public.champions c where c.fighter_id=f.id;

    if v_total=0 then
      v_resume:=0; v_momentum:=0; v_finishing:=0; v_activity:=0; v_big:=0; v_score:=0;
    else
      v_resume := least(10, 3.2 + (v_win_rate*4.8) + least(2, v_total/8.0));
      v_momentum := least(10, greatest(0, case when v_recent_count=0 then 4.5 else 5 + (v_recent_points*1.0) end));
      v_finishing := least(10, 2 + (case when f.wins>0 then (v_ko_wins::numeric/f.wins)*8 else 0 end));
      v_activity := least(10, 2 + (v_recent_activity*2.0));
      v_big := least(10, 2.5 + (v_titles*3.0) + least(2.5,v_total/8.0) + (v_win_rate*2.0));
      v_score := least(10, (v_resume*.30)+(v_momentum*.25)+(v_finishing*.15)+(v_activity*.15)+(v_big*.15));
    end if;

    update public.fighters set
      resume=round(v_resume,1), momentum=round(v_momentum,1), finishing=round(v_finishing,1),
      activity=round(v_activity,1), big_fight=round(v_big,1), score=round(v_score,1), updated_at=now()
    where id=f.id;
  end loop;
end;
$$;

-- Publish a result atomically, update the official W/L record, then recalculate ratings.
create or replace function public.publish_ucs_result(p_winner_id uuid,p_loser_id uuid,p_method text,p_event_date date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not public.is_ufk_admin() then raise exception 'Admin permission required.'; end if;
  if p_winner_id is null or p_loser_id is null or p_winner_id=p_loser_id then raise exception 'Choose two different fighters.'; end if;
  insert into public.results(winner_id,loser_id,method,event_date)
  values(p_winner_id,p_loser_id,p_method,p_event_date) returning id into v_id;
  update public.fighters set wins=wins+1,updated_at=now() where id=p_winner_id;
  update public.fighters set losses=losses+1,updated_at=now() where id=p_loser_id;
  perform public.recalculate_ucs_rankings();
  return v_id;
end;
$$;

alter table public.profiles enable row level security;
alter table public.wallets enable row level security;
alter table public.fighters enable row level security;
alter table public.champions enable row level security;
alter table public.results enable row level security;
alter table public.events enable row level security;
alter table public.contract_activity enable row level security;
alter table public.betting_markets enable row level security;
alter table public.user_bets enable row level security;
alter table public.league_settings enable row level security;

-- Profiles: owner reads/edits safe fields; admins can read profiles.
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select to authenticated using ((select auth.uid()) = id or (select public.is_ufk_admin()));
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Wallets: users can only READ their wallet. Balance mutation happens through server-side functions or admin access.
drop policy if exists "read own wallet" on public.wallets;
create policy "read own wallet" on public.wallets for select to authenticated using (user_id = (select auth.uid()) or (select public.is_ufk_admin()));
drop policy if exists "admin wallet update" on public.wallets;
create policy "admin wallet update" on public.wallets for update to authenticated using ((select public.is_ufk_admin())) with check ((select public.is_ufk_admin()));

-- Fighters are public to read. A signed-in user can create exactly one clean official fighter profile.
drop policy if exists "public read" on public.fighters;
create policy "public read" on public.fighters for select to anon, authenticated using (true);
drop policy if exists "fighter creates own profile" on public.fighters;
create policy "fighter creates own profile" on public.fighters for insert to authenticated
with check (user_id = (select auth.uid()) and wins=0 and losses=0 and draws=0 and resume=0 and momentum=0 and finishing=0 and activity=0 and big_fight=0 and score=0);

-- User bet history is private to the account, admins can also inspect it.
drop policy if exists "read own bets" on public.user_bets;
create policy "read own bets" on public.user_bets for select to authenticated using (user_id = (select auth.uid()) or (select public.is_ufk_admin()));

-- Admin CRUD for league-managed data.
do $$
declare t text;
begin
  foreach t in array array['fighters','champions','results','events','contract_activity','betting_markets','league_settings','user_bets'] loop
    execute format('drop policy if exists "admin insert" on public.%I', t);
    execute format('create policy "admin insert" on public.%I for insert to authenticated with check ((select public.is_ufk_admin()))', t);
    execute format('drop policy if exists "admin update" on public.%I', t);
    execute format('create policy "admin update" on public.%I for update to authenticated using ((select public.is_ufk_admin())) with check ((select public.is_ufk_admin()))', t);
    execute format('drop policy if exists "admin delete" on public.%I', t);
    execute format('create policy "admin delete" on public.%I for delete to authenticated using ((select public.is_ufk_admin()))', t);
  end loop;
end $$;

-- Public read for league-facing data.
do $$
declare t text;
begin
  foreach t in array array['champions','results','events','contract_activity','betting_markets','league_settings'] loop
    execute format('drop policy if exists "public read" on public.%I', t);
    execute format('create policy "public read" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

grant usage on schema public to anon, authenticated;
grant select on public.fighters, public.champions, public.results, public.events, public.contract_activity, public.betting_markets, public.league_settings to anon, authenticated;
grant select on public.profiles, public.wallets, public.user_bets to authenticated;
revoke update on public.profiles from authenticated;
grant update (display_name, region, platform, avatar_url, updated_at) on public.profiles to authenticated;
revoke all on public.wallets from anon;
revoke insert, update, delete on public.wallets from authenticated;
grant update on public.wallets to authenticated; -- RLS limits this to admins only.
grant insert on public.fighters to authenticated;
grant insert, update, delete on public.fighters, public.champions, public.results, public.events, public.contract_activity, public.betting_markets, public.league_settings, public.user_bets to authenticated;
grant execute on function public.is_ufk_admin() to authenticated;
grant execute on function public.place_ufk_bet(uuid,uuid,numeric) to authenticated;
grant execute on function public.sync_my_fighter_identity() to authenticated;
grant execute on function public.recalculate_ucs_rankings() to authenticated;
grant execute on function public.publish_ucs_result(uuid,uuid,text,date) to authenticated;

-- Existing fighters can be assigned a platform from Table Editor or admin UI after running this schema.
-- Existing title names such as RBC/ABC are not deleted automatically; vacate/delete them if no longer used.
-- First admin promotion remains:
-- update public.profiles p set is_admin = true from auth.users u
-- where p.id = u.id and u.email = 'YOUR-ADMIN-EMAIL@example.com';

-- Recalculate once after migration so existing fighters receive fresh UCS ratings.
select public.recalculate_ucs_rankings();


-- ============================================================
-- UCS v5 — FIGHTER-TO-FIGHTER CONTRACT CHALLENGES + ESCROW
-- ============================================================
-- Contract wagers use virtual UCS Credits only. No real-money settlement.

create table if not exists public.fighter_contracts (
  id uuid primary key default gen_random_uuid(),
  sender_fighter_id uuid not null references public.fighters(id) on delete cascade,
  receiver_fighter_id uuid not null references public.fighters(id) on delete cascade,
  wager numeric(12,2) not null default 0 check (wager >= 0),
  purse_split text not null default '100/0' check (purse_split in ('100/0','80/20','70/30','60/40','50/50')),
  rounds integer not null default 10 check (rounds in (3,5,8,10,12)),
  damage numeric(3,1) not null default 1.0 check (damage in (0.5,1.0,1.5,2.0)),
  weight_class text,
  rating_limit integer check (rating_limit is null or (rating_limit >= 0 and rating_limit <= 100)),
  bans text not null default 'No bans',
  rematch_clause boolean not null default false,
  live_fight boolean not null default false,
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled','expired','completed')),
  expires_at timestamptz not null default (now() + interval '72 hours'),
  accepted_at timestamptz,
  completed_at timestamptz,
  winner_fighter_id uuid references public.fighters(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (sender_fighter_id <> receiver_fighter_id)
);

create index if not exists fighter_contracts_sender_idx on public.fighter_contracts(sender_fighter_id, created_at desc);
create index if not exists fighter_contracts_receiver_idx on public.fighter_contracts(receiver_fighter_id, created_at desc);
create index if not exists fighter_contracts_status_idx on public.fighter_contracts(status, expires_at);

alter table public.fighter_contracts enable row level security;

drop policy if exists "fighters read own contracts" on public.fighter_contracts;
create policy "fighters read own contracts" on public.fighter_contracts
for select to authenticated
using (
  (select public.is_ufk_admin())
  or exists (
    select 1 from public.fighters f
    where f.user_id = (select auth.uid())
      and (f.id = sender_fighter_id or f.id = receiver_fighter_id)
  )
);

drop policy if exists "admin manages fighter contracts" on public.fighter_contracts;
create policy "admin manages fighter contracts" on public.fighter_contracts
for all to authenticated
using ((select public.is_ufk_admin()))
with check ((select public.is_ufk_admin()));

grant select on public.fighter_contracts to authenticated;
revoke insert, update, delete on public.fighter_contracts from authenticated;

-- Send a challenge and escrow the sender's wager immediately.
create or replace function public.create_fighter_contract(
  p_receiver_fighter_id uuid,
  p_wager numeric,
  p_purse_split text,
  p_rounds integer,
  p_damage numeric,
  p_weight_class text,
  p_rating_limit integer,
  p_bans text,
  p_rematch_clause boolean,
  p_live_fight boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sender public.fighters%rowtype;
  v_receiver public.fighters%rowtype;
  v_balance numeric(12,2);
  v_max numeric(12,2);
  v_id uuid;
begin
  if v_uid is null then raise exception 'Sign in to send a contract.'; end if;

  select * into v_sender from public.fighters where user_id = v_uid and active = true;
  if not found then raise exception 'Create your official fighter profile first.'; end if;

  select * into v_receiver from public.fighters where id = p_receiver_fighter_id and active = true;
  if not found then raise exception 'Opponent not found.'; end if;
  if v_receiver.id = v_sender.id then raise exception 'You cannot challenge yourself.'; end if;
  if v_receiver.user_id is null then raise exception 'That fighter is not linked to a UCS account yet.'; end if;

  if exists (
    select 1 from public.fighter_contracts c
    where c.status = 'pending'
      and ((c.sender_fighter_id=v_sender.id and c.receiver_fighter_id=v_receiver.id)
        or (c.sender_fighter_id=v_receiver.id and c.receiver_fighter_id=v_sender.id))
  ) then
    raise exception 'A pending contract already exists between these fighters.';
  end if;

  if coalesce(p_wager,0) < 0 then raise exception 'Wager cannot be negative.'; end if;
  if coalesce(p_purse_split,'') not in ('100/0','80/20','70/30','60/40','50/50') then raise exception 'Invalid purse split.'; end if;
  if p_rounds not in (3,5,8,10,12) then raise exception 'Invalid round count.'; end if;
  if p_damage not in (0.5,1.0,1.5,2.0) then raise exception 'Invalid damage setting.'; end if;

  select balance into v_balance from public.wallets where user_id = v_uid for update;
  if not found then raise exception 'UCS wallet not found.'; end if;
  v_max := floor(v_balance * 0.25);
  if coalesce(p_wager,0) > v_max then raise exception 'Wager exceeds the 25%% contract limit.'; end if;
  if v_balance < coalesce(p_wager,0) then raise exception 'Not enough UCS Credits.'; end if;

  update public.wallets
  set balance = balance - coalesce(p_wager,0), updated_at = now()
  where user_id = v_uid;

  insert into public.fighter_contracts(
    sender_fighter_id, receiver_fighter_id, wager, purse_split, rounds, damage,
    weight_class, rating_limit, bans, rematch_clause, live_fight
  ) values (
    v_sender.id, v_receiver.id, coalesce(p_wager,0), p_purse_split, p_rounds, p_damage,
    nullif(trim(coalesce(p_weight_class,'')),''), p_rating_limit,
    coalesce(nullif(trim(coalesce(p_bans,'')),''),'No bans'),
    coalesce(p_rematch_clause,false), coalesce(p_live_fight,false)
  ) returning id into v_id;

  insert into public.contract_activity(fighter_id,action)
  values(v_sender.id, 'sent a fight contract to ' || v_receiver.name);

  return v_id;
end;
$$;

-- Accept, decline, or cancel a pending contract.
-- Accepting escrows the receiver's matching wager.
create or replace function public.respond_fighter_contract(p_contract_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.fighters%rowtype;
  v_c public.fighter_contracts%rowtype;
  v_sender public.fighters%rowtype;
  v_receiver public.fighters%rowtype;
  v_balance numeric(12,2);
begin
  if v_uid is null then raise exception 'Sign in first.'; end if;
  select * into v_me from public.fighters where user_id=v_uid and active=true;
  if not found then raise exception 'Official fighter profile required.'; end if;

  select * into v_c from public.fighter_contracts where id=p_contract_id for update;
  if not found then raise exception 'Contract not found.'; end if;

  if v_c.status <> 'pending' then raise exception 'This contract is no longer pending.'; end if;

  if v_c.expires_at <= now() then
    update public.fighter_contracts set status='expired',updated_at=now() where id=v_c.id;
    select * into v_sender from public.fighters where id=v_c.sender_fighter_id;
    if v_sender.user_id is not null and v_c.wager > 0 then
      update public.wallets set balance=balance+v_c.wager,updated_at=now() where user_id=v_sender.user_id;
    end if;
    return;
  end if;

  select * into v_sender from public.fighters where id=v_c.sender_fighter_id;
  select * into v_receiver from public.fighters where id=v_c.receiver_fighter_id;

  if p_action='accept' then
    if v_me.id <> v_c.receiver_fighter_id then raise exception 'Only the challenged fighter can accept.'; end if;
    select balance into v_balance from public.wallets where user_id=v_uid for update;
    if not found then raise exception 'UCS wallet not found.'; end if;
    if v_balance < v_c.wager then raise exception 'You need enough UCS Credits to match the wager.'; end if;
    update public.wallets set balance=balance-v_c.wager,updated_at=now() where user_id=v_uid;
    update public.fighter_contracts set status='accepted',accepted_at=now(),updated_at=now() where id=v_c.id;
    insert into public.contract_activity(fighter_id,action)
    values(v_receiver.id, 'accepted a fight contract vs ' || v_sender.name);

  elsif p_action='decline' then
    if v_me.id <> v_c.receiver_fighter_id then raise exception 'Only the challenged fighter can decline.'; end if;
    if v_sender.user_id is not null and v_c.wager > 0 then
      update public.wallets set balance=balance+v_c.wager,updated_at=now() where user_id=v_sender.user_id;
    end if;
    update public.fighter_contracts set status='declined',updated_at=now() where id=v_c.id;
    insert into public.contract_activity(fighter_id,action)
    values(v_receiver.id, 'declined a fight contract from ' || v_sender.name);

  elsif p_action='cancel' then
    if v_me.id <> v_c.sender_fighter_id then raise exception 'Only the sender can cancel this contract.'; end if;
    if v_sender.user_id is not null and v_c.wager > 0 then
      update public.wallets set balance=balance+v_c.wager,updated_at=now() where user_id=v_sender.user_id;
    end if;
    update public.fighter_contracts set status='cancelled',updated_at=now() where id=v_c.id;
    insert into public.contract_activity(fighter_id,action)
    values(v_sender.id, 'cancelled a fight contract vs ' || v_receiver.name);
  else
    raise exception 'Action must be accept, decline or cancel.';
  end if;
end;
$$;

-- Refund expired pending contracts. Safe to call whenever an account loads.
create or replace function public.expire_my_fighter_contracts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer := 0;
  c record;
  v_sender_user uuid;
begin
  if v_uid is null then return 0; end if;

  for c in
    select fc.*
    from public.fighter_contracts fc
    join public.fighters me on me.user_id=v_uid
    where fc.status='pending'
      and fc.expires_at <= now()
      and (fc.sender_fighter_id=me.id or fc.receiver_fighter_id=me.id)
    for update of fc
  loop
    select user_id into v_sender_user from public.fighters where id=c.sender_fighter_id;
    if v_sender_user is not null and c.wager > 0 then
      update public.wallets set balance=balance+c.wager,updated_at=now() where user_id=v_sender_user;
    end if;
    update public.fighter_contracts set status='expired',updated_at=now() where id=c.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Settle an accepted contract after an official result.
-- The accepted contract holds one wager from each fighter.
create or replace function public.settle_fighter_contract(p_contract_id uuid, p_winner_fighter_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.fighter_contracts%rowtype;
  v_sender public.fighters%rowtype;
  v_receiver public.fighters%rowtype;
  v_winner_user uuid;
  v_loser_user uuid;
  v_pool numeric(12,2);
  v_win_pct numeric;
  v_lose_pct numeric;
  v_win_pay numeric(12,2);
  v_lose_pay numeric(12,2);
begin
  if not public.is_ufk_admin() then raise exception 'Admin permission required.'; end if;
  select * into v_c from public.fighter_contracts where id=p_contract_id for update;
  if not found then raise exception 'Contract not found.'; end if;
  if v_c.status <> 'accepted' then raise exception 'Only accepted contracts can be completed.'; end if;
  if p_winner_fighter_id not in (v_c.sender_fighter_id,v_c.receiver_fighter_id) then raise exception 'Winner is not part of this contract.'; end if;

  select * into v_sender from public.fighters where id=v_c.sender_fighter_id;
  select * into v_receiver from public.fighters where id=v_c.receiver_fighter_id;
  v_winner_user := case when p_winner_fighter_id=v_sender.id then v_sender.user_id else v_receiver.user_id end;
  v_loser_user := case when p_winner_fighter_id=v_sender.id then v_receiver.user_id else v_sender.user_id end;
  v_pool := v_c.wager * 2;

  v_win_pct := split_part(v_c.purse_split,'/',1)::numeric / 100;
  v_lose_pct := split_part(v_c.purse_split,'/',2)::numeric / 100;
  v_win_pay := round(v_pool*v_win_pct,2);
  v_lose_pay := round(v_pool*v_lose_pct,2);

  if v_winner_user is not null and v_win_pay > 0 then
    update public.wallets set balance=balance+v_win_pay,updated_at=now() where user_id=v_winner_user;
  end if;
  if v_loser_user is not null and v_lose_pay > 0 then
    update public.wallets set balance=balance+v_lose_pay,updated_at=now() where user_id=v_loser_user;
  end if;

  update public.fighter_contracts
  set status='completed',winner_fighter_id=p_winner_fighter_id,completed_at=now(),updated_at=now()
  where id=v_c.id;
end;
$$;

-- Override result publishing so an accepted fighter contract between the two
-- competitors is automatically completed and its UCS Credit escrow is paid.
create or replace function public.publish_ucs_result(p_winner_id uuid,p_loser_id uuid,p_method text,p_event_date date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_contract_id uuid;
begin
  if not public.is_ufk_admin() then raise exception 'Admin permission required.'; end if;
  if p_winner_id is null or p_loser_id is null or p_winner_id=p_loser_id then raise exception 'Choose two different fighters.'; end if;

  insert into public.results(winner_id,loser_id,method,event_date)
  values(p_winner_id,p_loser_id,p_method,p_event_date) returning id into v_id;

  update public.fighters set wins=wins+1,updated_at=now() where id=p_winner_id;
  update public.fighters set losses=losses+1,updated_at=now() where id=p_loser_id;

  select id into v_contract_id
  from public.fighter_contracts
  where status='accepted'
    and ((sender_fighter_id=p_winner_id and receiver_fighter_id=p_loser_id)
      or (sender_fighter_id=p_loser_id and receiver_fighter_id=p_winner_id))
  order by accepted_at desc nulls last, created_at desc
  limit 1;

  if v_contract_id is not null then
    perform public.settle_fighter_contract(v_contract_id,p_winner_id);
  end if;

  perform public.recalculate_ucs_rankings();
  return v_id;
end;
$$;

grant execute on function public.create_fighter_contract(uuid,numeric,text,integer,numeric,text,integer,text,boolean,boolean) to authenticated;
grant execute on function public.respond_fighter_contract(uuid,text) to authenticated;
grant execute on function public.expire_my_fighter_contracts() to authenticated;
grant execute on function public.settle_fighter_contract(uuid,uuid) to authenticated;


-- ============================================================
-- UCS v6 — REBUILT FROM THE WEBSITE AND BOT CODE
-- Everything the live site and Discord bot use that the old
-- schema file never contained.
-- ============================================================

-- ---------- extra columns on existing tables ----------
alter table public.profiles add column if not exists is_photographer boolean not null default false;

alter table public.fighters add column if not exists banner_url text;
alter table public.fighters add column if not exists fighter_bio text;
alter table public.fighters add column if not exists server_icon_url text;
alter table public.fighters add column if not exists profile_image_url text;
alter table public.fighters add column if not exists is_underdog boolean not null default false;
alter table public.fighters add column if not exists sim_division boolean not null default false;
alter table public.fighters add column if not exists matcherino_verified boolean not null default false;
alter table public.fighters add column if not exists offline_wins integer not null default 0 check (offline_wins >= 0);
alter table public.fighters add column if not exists offline_losses integer not null default 0 check (offline_losses >= 0);

alter table public.champions add column if not exists showcase_image_url text;
alter table public.champions add column if not exists showcase_flag text;
alter table public.champions add column if not exists portrait_y numeric not null default 50;

alter table public.results add column if not exists event_name text;
alter table public.results add column if not exists fight_title text;
alter table public.results add column if not exists fight_description text;
alter table public.results add column if not exists is_good_win boolean not null default false;
alter table public.results add column if not exists profile_banner_url text;

alter table public.events add column if not exists poster_url text;
alter table public.events add column if not exists updated_at timestamptz not null default now();

-- ---------- fights ----------
create table if not exists public.scheduled_bouts (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events(id) on delete set null,
  fighter_a_id uuid not null references public.fighters(id) on delete cascade,
  fighter_b_id uuid not null references public.fighters(id) on delete cascade,
  event_name text,
  bout_date date,
  belt text,
  is_title_eliminator boolean not null default false,
  is_co_main boolean not null default false,
  scheduled_rounds integer check (scheduled_rounds between 1 and 15),
  poster_url text,
  contribution_url text,
  fighter_a_bout_image text,
  fighter_b_bout_image text,
  status text not null default 'scheduled' check (status in ('scheduled','completed','cancelled')),
  winner_id uuid references public.fighters(id) on delete set null,
  result_id uuid references public.results(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fighter_a_id <> fighter_b_id)
);

create table if not exists public.fighter_earnings (
  fighter_id uuid primary key references public.fighters(id) on delete cascade,
  amount numeric(12,2) not null default 0 check (amount >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.ucs_former_championships (
  id uuid primary key default gen_random_uuid(),
  fighter_id uuid not null references public.fighters(id) on delete cascade,
  division text not null,
  ended_at timestamptz not null default now(),
  unique (fighter_id, division)
);

-- ---------- Discord bot ----------
create table if not exists public.ucs_discord_links (
  fighter_id uuid primary key references public.fighters(id) on delete cascade,
  discord_user_id text not null unique check (discord_user_id ~ '^[0-9]{17,20}$'),
  linked_by_discord_id text not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.ucs_fighter_presence (
  fighter_id uuid primary key references public.fighters(id) on delete cascade,
  status text not null default 'offline' check (status in ('online','idle','dnd','offline')),
  updated_at timestamptz not null default now()
);
create table if not exists public.ucs_signup_posts (
  kind text primary key check (kind in ('offline','live')),
  channel_id text not null,
  message_id text not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.ucs_signup_queue (
  kind text not null check (kind in ('offline','live')),
  discord_user_id text not null,
  fighter_id uuid not null references public.fighters(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (kind, discord_user_id)
);
create table if not exists public.ucs_signup_matches (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('offline','live')),
  red_fighter_id uuid not null references public.fighters(id) on delete cascade,
  blue_fighter_id uuid not null references public.fighters(id) on delete cascade,
  red_discord_id text not null,
  blue_discord_id text not null,
  channel_id text,
  message_id text,
  status text not null default 'upcoming' check (status in ('upcoming','completed','cancelled')),
  winner_fighter_id uuid references public.fighters(id) on delete set null,
  result_method text,
  is_good_win boolean not null default false,
  profile_poster_url text,
  finalized_by_discord_id text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  check (red_fighter_id <> blue_fighter_id)
);
create index if not exists ucs_signup_matches_channel_idx on public.ucs_signup_matches(channel_id);
create index if not exists ucs_signup_matches_status_idx on public.ucs_signup_matches(kind, status, created_at desc);

create table if not exists public.ucs_callouts (
  id uuid primary key default gen_random_uuid(),
  challenger_fighter_id uuid not null references public.fighters(id) on delete cascade,
  target_fighter_id uuid not null references public.fighters(id) on delete cascade,
  challenger_discord_id text not null,
  target_discord_id text not null,
  status text not null default 'pending'
    check (status in ('pending','accepted','declined','expired','cancelled','completed')),
  expires_at timestamptz not null default (now() + interval '7 days'),
  responded_at timestamptz,
  concluded_at timestamptz,
  channel_id text,
  title_belt_division text,
  winner_fighter_id uuid references public.fighters(id) on delete set null,
  result_method text,
  is_good_win boolean not null default false,
  opponent_prefight_record_override text,
  profile_poster_url text,
  profile_banner_url text,
  created_at timestamptz not null default now(),
  check (challenger_fighter_id <> target_fighter_id)
);
-- One pending callout per pair, whichever way round. The bot relies on this.
create unique index if not exists ucs_callouts_one_pending_idx on public.ucs_callouts
  (least(challenger_fighter_id, target_fighter_id), greatest(challenger_fighter_id, target_fighter_id))
  where status = 'pending';

create table if not exists public.ucs_contract_activity (
  id uuid primary key default gen_random_uuid(),
  callout_id uuid not null references public.ucs_callouts(id) on delete cascade,
  event_type text not null check (event_type in
    ('sent','accepted','declined','expired','cancelled','completed','channel_created')),
  detail text,
  created_at timestamptz not null default now()
);

-- ---------- profile extras ----------
create table if not exists public.ucs_fighter_activity (
  fighter_id uuid primary key references public.fighters(id) on delete cascade,
  last_message_at timestamptz,
  last_game_at timestamptz,
  updated_at timestamptz not null default now()
);
create table if not exists public.ucs_fighter_socials (
  fighter_id uuid primary key references public.fighters(id) on delete cascade,
  youtube_url text, twitch_url text, tiktok_url text, instagram_url text, x_url text,
  updated_at timestamptz not null default now()
);
create table if not exists public.ucs_matcherino_contributions (
  id uuid primary key default gen_random_uuid(),
  fighter_id uuid not null references public.fighters(id) on delete cascade,
  title text not null,
  matcherino_url text not null,
  is_upcoming boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- community ----------
create table if not exists public.ucs_fighter_follows (
  fighter_id uuid primary key references public.fighters(id) on delete cascade,
  follow_clicks bigint not null default 0
);
create table if not exists public.ucs_follow_events (
  id bigint generated always as identity primary key,
  fighter_id uuid not null references public.fighters(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists ucs_follow_events_recent_idx on public.ucs_follow_events(created_at, fighter_id);
create table if not exists public.ucs_p4p_votes (
  voter_id uuid primary key,
  fighter_ids uuid[] not null,
  updated_at timestamptz not null default now()
);

-- ---------- media ----------
create table if not exists public.ucs_news (
  id uuid primary key default gen_random_uuid(),
  headline text not null,
  summary text,
  body text,
  image_url text,
  banner_url text,
  tagged_fighter_ids uuid[] not null default '{}',
  is_published boolean not null default true,
  is_auto_report boolean not null default false,
  published_at timestamptz default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.ucs_photos (
  id uuid primary key default gen_random_uuid(),
  photographer_id uuid references auth.users(id) on delete set null,
  image_url text not null,
  event_name text,
  caption text,
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.ucs_fight_replays (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  fighter_a_id uuid references public.fighters(id) on delete set null,
  fighter_b_id uuid references public.fighters(id) on delete set null,
  event_name text,
  fought_on date,
  bout_type text not null default 'regular' check (bout_type in ('regular','main_event','title_fight')),
  championship_name text,
  weight_class text,
  scheduled_rounds integer check (scheduled_rounds between 1 and 30),
  bout_notes text,
  video_url text not null,
  storage_path text,
  published boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============================================================
-- AUTOMATIC HISTORY
-- ============================================================
-- Writes the public contract activity feed whenever the bot changes a callout.
create or replace function public.ucs_log_callout_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.ucs_contract_activity(callout_id,event_type) values (new.id,'sent');
    return new;
  end if;
  if new.status is distinct from old.status and new.status <> 'pending' then
    insert into public.ucs_contract_activity(callout_id,event_type,detail)
    values (new.id,new.status,new.result_method);
  end if;
  if new.channel_id is not null and old.channel_id is null then
    insert into public.ucs_contract_activity(callout_id,event_type) values (new.id,'channel_created');
  end if;
  return new;
end; $$;
drop trigger if exists ucs_callout_activity on public.ucs_callouts;
create trigger ucs_callout_activity after insert or update on public.ucs_callouts
for each row execute function public.ucs_log_callout_activity();

-- Remembers a former champion when a belt changes hands or is vacated.
create or replace function public.ucs_log_former_champion()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.fighter_id is not null and new.fighter_id is distinct from old.fighter_id then
    insert into public.ucs_former_championships(fighter_id,division)
    values (old.fighter_id,old.division)
    on conflict (fighter_id,division) do update set ended_at = now();
  end if;
  return new;
end; $$;
drop trigger if exists ucs_former_champion on public.champions;
create trigger ucs_former_champion after update of fighter_id on public.champions
for each row execute function public.ucs_log_former_champion();

-- ============================================================
-- FUNCTIONS
-- ============================================================
-- Rankings, now including the admin "good win" boost to Resume and Big Fight.
create or replace function public.recalculate_ucs_rankings()
returns void language plpgsql security definer set search_path = '' as $$
declare
  f record;
  v_total numeric; v_win_rate numeric; v_recent_count integer; v_recent_points numeric;
  v_ko_wins integer; v_recent_activity integer; v_titles integer; v_good integer;
  v_resume numeric; v_momentum numeric; v_finishing numeric; v_activity numeric; v_big numeric; v_score numeric;
begin
  if auth.uid() is not null and not public.is_ufk_admin() then
    raise exception 'Admin permission required.';
  end if;

  for f in select * from public.fighters where active=true loop
    v_total := coalesce(f.wins,0)+coalesce(f.losses,0)+coalesce(f.draws,0);
    v_win_rate := case when v_total>0 then f.wins/v_total else 0 end;

    select count(*), coalesce(sum(case when r.winner_id=f.id then 1 when r.loser_id=f.id then -1 else 0 end),0)
      into v_recent_count,v_recent_points
      from (select * from public.results where winner_id=f.id or loser_id=f.id
            order by event_date desc, created_at desc limit 5) r;
    select count(*) into v_ko_wins from public.results r where r.winner_id=f.id and upper(r.method) like '%KO%';
    select count(*) into v_recent_activity from public.results r
      where (r.winner_id=f.id or r.loser_id=f.id) and r.event_date >= current_date-120;
    select count(*) into v_titles from public.champions c where c.fighter_id=f.id;
    select (select count(*) from public.results where winner_id=f.id and is_good_win)
         + (select count(*) from public.ucs_signup_matches where winner_fighter_id=f.id and status='completed' and is_good_win)
         + (select count(*) from public.ucs_callouts where winner_fighter_id=f.id and status='completed' and is_good_win)
      into v_good;

    if v_total=0 then
      v_resume:=0; v_momentum:=0; v_finishing:=0; v_activity:=0; v_big:=0; v_score:=0;
    else
      v_resume := least(10, 3.2 + (v_win_rate*4.8) + least(2, v_total/8.0) + least(1.5, v_good*0.5));
      v_momentum := least(10, greatest(0, case when v_recent_count=0 then 4.5 else 5 + (v_recent_points*1.0) end));
      v_finishing := least(10, 2 + (case when f.wins>0 then (v_ko_wins::numeric/f.wins)*8 else 0 end));
      v_activity := least(10, 2 + (v_recent_activity*2.0));
      v_big := least(10, 2.5 + (v_titles*3.0) + least(2.5,v_total/8.0) + (v_win_rate*2.0) + least(1.5, v_good*0.5));
      v_score := least(10, (v_resume*.30)+(v_momentum*.25)+(v_finishing*.15)+(v_activity*.15)+(v_big*.15));
    end if;

    update public.fighters set
      resume=round(v_resume,1), momentum=round(v_momentum,1), finishing=round(v_finishing,1),
      activity=round(v_activity,1), big_fight=round(v_big,1), score=round(v_score,1), updated_at=now()
    where id=f.id;
  end loop;
end; $$;

-- Admin: conclude a scheduled bout, publish the result and update both records.
create or replace function public.conclude_ucs_scheduled_bout(
  p_bout_id uuid, p_winner_id uuid, p_method text, p_event_date date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare b public.scheduled_bouts%rowtype; v_loser uuid; v_result uuid;
begin
  if not public.is_ufk_admin() then raise exception 'Admin permission required.'; end if;
  select * into b from public.scheduled_bouts where id=p_bout_id for update;
  if not found then raise exception 'Scheduled bout not found.'; end if;
  if b.status <> 'scheduled' then raise exception 'This bout is already %.', b.status; end if;
  if p_winner_id is null or p_winner_id not in (b.fighter_a_id,b.fighter_b_id) then
    raise exception 'Winner must be one of the two scheduled fighters.';
  end if;
  v_loser := case when p_winner_id=b.fighter_a_id then b.fighter_b_id else b.fighter_a_id end;
  v_result := public.publish_ucs_result(p_winner_id,v_loser,p_method,coalesce(p_event_date,b.bout_date,current_date));
  update public.results set event_name=b.event_name, fight_title=b.belt where id=v_result;
  update public.scheduled_bouts
    set status='completed', winner_id=p_winner_id, result_id=v_result, updated_at=now() where id=b.id;
  return v_result;
end; $$;

-- Bot only: /cancelbout and /concludebout.
create or replace function public.ucs_finalize_signup_bout(
  p_bout_id uuid, p_action text, p_winner_id uuid, p_method text, p_actor text)
returns text language plpgsql security definer set search_path = '' as $$
declare b public.ucs_signup_matches%rowtype; v_loser uuid;
begin
  select * into b from public.ucs_signup_matches where id=p_bout_id for update;
  if not found then raise exception 'Bout not found.'; end if;
  if b.status <> 'upcoming' then raise exception 'This bout is already %.', b.status; end if;

  if p_action='cancel' then
    update public.ucs_signup_matches
      set status='cancelled', completed_at=now(), finalized_by_discord_id=p_actor where id=b.id;
    return 'cancelled';
  elsif p_action is distinct from 'conclude' then
    raise exception 'Unknown action.';
  end if;

  if p_winner_id is null or p_winner_id not in (b.red_fighter_id,b.blue_fighter_id) then
    raise exception 'Winner must be one of the two matched fighters.';
  end if;
  v_loser := case when p_winner_id=b.red_fighter_id then b.blue_fighter_id else b.red_fighter_id end;
  update public.ucs_signup_matches
    set status='completed', winner_fighter_id=p_winner_id, result_method=p_method,
        completed_at=now(), finalized_by_discord_id=p_actor where id=b.id;

  if b.kind='offline' then
    update public.fighters set offline_wins=offline_wins+1, updated_at=now() where id=p_winner_id;
    update public.fighters set offline_losses=offline_losses+1, updated_at=now() where id=v_loser;
  else
    insert into public.results(winner_id,loser_id,method,event_date,event_name)
    values (p_winner_id,v_loser,coalesce(p_method,'Decision'),current_date,'UCS Discord Live Bout');
    update public.fighters set wins=wins+1, updated_at=now() where id=p_winner_id;
    update public.fighters set losses=losses+1, updated_at=now() where id=v_loser;
    perform public.recalculate_ucs_rankings();
  end if;
  return 'completed';
end; $$;

create or replace function public.ucs_admin_set_bout_good_win(p_source text, p_bout_id uuid, p_good boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_ufk_admin() then raise exception 'Admin permission required.'; end if;
  if p_source='result' then
    update public.results set is_good_win=coalesce(p_good,false) where id=p_bout_id;
  elsif p_source='offline' then
    update public.ucs_signup_matches set is_good_win=coalesce(p_good,false) where id=p_bout_id and status='completed';
  elsif p_source='contract' then
    update public.ucs_callouts set is_good_win=coalesce(p_good,false) where id=p_bout_id and status='completed';
  else raise exception 'Unknown fight type.';
  end if;
  if not found then raise exception 'Completed fight not found.'; end if;
  perform public.recalculate_ucs_rankings();
end; $$;

create or replace function public.ucs_admin_set_contract_belt(p_callout_id uuid, p_division text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_ufk_admin() then raise exception 'Admin permission required.'; end if;
  update public.ucs_callouts set title_belt_division=nullif(trim(p_division),'') where id=p_callout_id;
  if not found then raise exception 'Contract fight not found.'; end if;
end; $$;

create or replace function public.is_ucs_photographer()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select is_photographer or is_admin from public.profiles where id=(select auth.uid())), false);
$$;

create or replace function public.set_ucs_photographer(p_email text, p_approved boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_ufk_admin() then raise exception 'Admin permission required.'; end if;
  select id into v_id from auth.users where lower(email)=lower(trim(p_email));
  if v_id is null then raise exception 'No UCS login exists for that email.'; end if;
  update public.profiles set is_photographer=coalesce(p_approved,false), updated_at=now() where id=v_id;
  return case when p_approved then 'Photographer approved.' else 'Photographer access removed.' end;
end; $$;

-- Links a Discord login to the fighter that staff linked with /link fighter.
-- Uses auth.identities, which users cannot edit.
create or replace function public.ucs_claim_discord_fighter()
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_mine uuid; v_fighter uuid;
begin
  if v_uid is null then return null; end if;
  select id into v_mine from public.fighters where user_id=v_uid;
  if v_mine is not null then return v_mine; end if;
  select l.fighter_id into v_fighter
    from auth.identities i join public.ucs_discord_links l on l.discord_user_id=i.provider_id
    where i.user_id=v_uid and i.provider='discord' limit 1;
  if v_fighter is null then return null; end if;
  update public.fighters set user_id=v_uid, updated_at=now() where id=v_fighter and user_id is null;
  if not found then return null; end if;
  return v_fighter;
end; $$;

create or replace function public.ucs_click_follow(p_fighter_id uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_count bigint;
begin
  if not exists (select 1 from public.fighters where id=p_fighter_id) then raise exception 'Fighter not found.'; end if;
  insert into public.ucs_fighter_follows(fighter_id,follow_clicks) values (p_fighter_id,1)
    on conflict (fighter_id) do update set follow_clicks=public.ucs_fighter_follows.follow_clicks+1
    returning follow_clicks into v_count;
  insert into public.ucs_follow_events(fighter_id) values (p_fighter_id);
  return v_count;
end; $$;

create or replace function public.ucs_follow_trending()
returns table(fighter_id uuid, follow_count bigint)
language sql stable security definer set search_path = '' as $$
  select e.fighter_id, count(*) from public.ucs_follow_events e
  where e.created_at > now() - interval '24 hours'
  group by e.fighter_id order by count(*) desc limit 10;
$$;

create or replace function public.ucs_submit_p4p(p_voter_id uuid, p_fighter_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_voter_id is null or coalesce(cardinality(p_fighter_ids),0) not between 1 and 10 then
    raise exception 'Choose between 1 and 10 fighters.';
  end if;
  if (select count(distinct f.id) from public.fighters f where f.id = any(p_fighter_ids)) <> cardinality(p_fighter_ids) then
    raise exception 'Each choice must be a different UCS fighter.';
  end if;
  insert into public.ucs_p4p_votes(voter_id,fighter_ids) values (p_voter_id,p_fighter_ids)
    on conflict (voter_id) do update set fighter_ids=excluded.fighter_ids, updated_at=now();
end; $$;

-- 10 points for first place down to 1 for tenth.
create or replace function public.ucs_p4p_standings()
returns table(fighter_id uuid, points bigint, votes bigint)
language sql stable security definer set search_path = '' as $$
  select f.id, sum(11 - u.pos)::bigint, count(*)
  from public.ucs_p4p_votes v
  cross join lateral unnest(v.fighter_ids) with ordinality as u(fid,pos)
  join public.fighters f on f.id=u.fid
  group by f.id order by 2 desc, 3 desc;
$$;

-- ============================================================
-- SECURITY
-- ============================================================
do $$
declare t text;
begin
  foreach t in array array['scheduled_bouts','fighter_earnings','ucs_former_championships','ucs_discord_links',
    'ucs_fighter_presence','ucs_signup_posts','ucs_signup_queue','ucs_signup_matches','ucs_callouts',
    'ucs_contract_activity','ucs_fighter_activity','ucs_fighter_socials','ucs_matcherino_contributions',
    'ucs_fighter_follows','ucs_follow_events','ucs_p4p_votes','ucs_news','ucs_photos','ucs_fight_replays'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;

  -- Public pages can read these.
  foreach t in array array['scheduled_bouts','fighter_earnings','ucs_former_championships','ucs_fighter_presence',
    'ucs_contract_activity','ucs_fighter_activity','ucs_fighter_socials','ucs_matcherino_contributions',
    'ucs_fighter_follows','ucs_signup_matches','ucs_callouts'] loop
    execute format('drop policy if exists "public read" on public.%I', t);
    execute format('create policy "public read" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
  foreach t in array array['scheduled_bouts','fighter_earnings','ucs_former_championships','ucs_fighter_presence',
    'ucs_contract_activity','ucs_fighter_activity','ucs_fighter_socials','ucs_matcherino_contributions',
    'ucs_fighter_follows'] loop
    execute format('grant select on public.%I to anon, authenticated', t);
  end loop;

  -- Only admins can change these.
  foreach t in array array['scheduled_bouts','fighter_earnings','ucs_former_championships','ucs_fighter_socials',
    'ucs_matcherino_contributions','ucs_news','ucs_photos','ucs_fight_replays'] loop
    execute format('drop policy if exists "admin manages" on public.%I', t);
    execute format('create policy "admin manages" on public.%I for all to authenticated using ((select public.is_ufk_admin())) with check ((select public.is_ufk_admin()))', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
  end loop;

  foreach t in array array['ucs_signup_matches','ucs_callouts'] loop
    execute format('drop policy if exists "admin poster update" on public.%I', t);
    execute format('create policy "admin poster update" on public.%I for update to authenticated using ((select public.is_ufk_admin())) with check ((select public.is_ufk_admin()))', t);
  end loop;
end $$;

-- Fight data is public, but members' Discord IDs are not.
grant select (id,kind,red_fighter_id,blue_fighter_id,status,winner_fighter_id,result_method,is_good_win,
  profile_poster_url,completed_at,created_at) on public.ucs_signup_matches to anon, authenticated;
grant select (id,challenger_fighter_id,target_fighter_id,status,expires_at,responded_at,concluded_at,title_belt_division,
  winner_fighter_id,result_method,is_good_win,opponent_prefight_record_override,profile_poster_url,profile_banner_url,created_at)
  on public.ucs_callouts to anon, authenticated;
grant update (profile_poster_url) on public.ucs_signup_matches to authenticated;
grant update (profile_poster_url,profile_banner_url) on public.ucs_callouts to authenticated;

-- News, photos and replays: visitors only see published ones.
grant select on public.ucs_news, public.ucs_photos, public.ucs_fight_replays to anon, authenticated;
drop policy if exists "read published news" on public.ucs_news;
create policy "read published news" on public.ucs_news for select to anon, authenticated using (is_published);
drop policy if exists "read published replays" on public.ucs_fight_replays;
create policy "read published replays" on public.ucs_fight_replays for select to anon, authenticated using (published);
drop policy if exists "read published photos" on public.ucs_photos;
create policy "read published photos" on public.ucs_photos for select to anon, authenticated
  using (published or photographer_id=(select auth.uid()));
drop policy if exists "photographer adds photos" on public.ucs_photos;
create policy "photographer adds photos" on public.ucs_photos for insert to authenticated
  with check (photographer_id=(select auth.uid()) and (select public.is_ucs_photographer()));
drop policy if exists "photographer edits own photos" on public.ucs_photos;
create policy "photographer edits own photos" on public.ucs_photos for update to authenticated
  using (photographer_id=(select auth.uid()) and (select public.is_ucs_photographer()))
  with check (photographer_id=(select auth.uid()) and (select public.is_ucs_photographer()));

-- New fighters start clean: nobody can give themselves records or a verified tick.
drop policy if exists "fighter creates own profile" on public.fighters;
create policy "fighter creates own profile" on public.fighters for insert to authenticated
with check (user_id=(select auth.uid()) and wins=0 and losses=0 and draws=0 and resume=0 and momentum=0
  and finishing=0 and activity=0 and big_fight=0 and score=0 and offline_wins=0 and offline_losses=0
  and matcherino_verified=false and sim_division=false and is_underdog=false);

-- Functions: nobody can call one unless it is listed here.
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p
    where p.pronamespace='public'::regnamespace
      and p.proname in ('handle_new_user','is_ufk_admin','place_ufk_bet','sync_my_fighter_identity',
        'recalculate_ucs_rankings','publish_ucs_result','create_fighter_contract','respond_fighter_contract',
        'expire_my_fighter_contracts','settle_fighter_contract','ucs_log_callout_activity','ucs_log_former_champion',
        'conclude_ucs_scheduled_bout','ucs_finalize_signup_bout','ucs_admin_set_bout_good_win',
        'ucs_admin_set_contract_belt','is_ucs_photographer','set_ucs_photographer','ucs_claim_discord_fighter',
        'ucs_click_follow','ucs_follow_trending','ucs_submit_p4p','ucs_p4p_standings') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
    execute format('grant execute on function %s to service_role', r.sig);
  end loop;
end $$;
grant execute on function
  public.is_ufk_admin(), public.is_ucs_photographer(),
  public.place_ufk_bet(uuid,uuid,numeric), public.sync_my_fighter_identity(),
  public.recalculate_ucs_rankings(), public.publish_ucs_result(uuid,uuid,text,date),
  public.create_fighter_contract(uuid,numeric,text,integer,numeric,text,integer,text,boolean,boolean),
  public.respond_fighter_contract(uuid,text), public.expire_my_fighter_contracts(),
  public.settle_fighter_contract(uuid,uuid),
  public.conclude_ucs_scheduled_bout(uuid,uuid,text,date),
  public.ucs_admin_set_bout_good_win(text,uuid,boolean), public.ucs_admin_set_contract_belt(uuid,text),
  public.set_ucs_photographer(text,boolean), public.ucs_claim_discord_fighter() to authenticated;
grant execute on function
  public.ucs_click_follow(uuid), public.ucs_follow_trending(),
  public.ucs_submit_p4p(uuid,uuid[]), public.ucs_p4p_standings() to anon, authenticated;

-- The bot's secret key needs full access.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- ============================================================
-- FILE STORAGE
-- ============================================================
update storage.buckets set file_size_limit=10485760 where id='fighter-avatars'; -- bout posters go up to 10 MB
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values
  ('ucs-news','ucs-news',true,5242880,array['image/jpeg','image/png','image/webp']),
  ('ucs-photography','ucs-photography',true,10485760,array['image/jpeg','image/png','image/webp']),
  ('ucs-fight-replays','ucs-fight-replays',true,52428800,array['video/mp4','video/webm','video/quicktime'])
on conflict (id) do update set public=true, file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "ucs admin manages files" on storage.objects;
create policy "ucs admin manages files" on storage.objects for all to authenticated
using (bucket_id in ('fighter-avatars','ucs-news','ucs-photography','ucs-fight-replays') and (select public.is_ufk_admin()))
with check (bucket_id in ('fighter-avatars','ucs-news','ucs-photography','ucs-fight-replays') and (select public.is_ufk_admin()));
drop policy if exists "ucs photographer uploads" on storage.objects;
create policy "ucs photographer uploads" on storage.objects for insert to authenticated
with check (bucket_id='ucs-photography' and (storage.foldername(name))[1]=(select auth.uid())::text
  and (select public.is_ucs_photographer()));

-- ============================================================
-- LIVE UPDATES ON THE WEBSITE
-- ============================================================
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime') then
    foreach t in array array['fighters','results','fighter_earnings','ucs_news','scheduled_bouts',
      'league_settings','champions','ucs_former_championships'] loop
      if not exists (select 1 from pg_publication_tables
        where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

select public.recalculate_ucs_rankings();
notify pgrst, 'reload schema';
select 'UCS database ready' as status;
