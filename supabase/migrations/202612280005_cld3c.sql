-- CLD-3C: limits, off switch and shared answers for film lookups. Run once, after
-- 202612280004_cld3b.sql and before deploying the stubs-film Edge Function.
-- It adds three tables and changes nothing that already exists. No key goes here.
begin;

-- One row. Edit it in the Table Editor. Turning `enabled` off stops shared
-- lookups at once and deletes every stored answer.
create table public.stubs_film_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  per_minute integer not null default 120 check (per_minute between 1 and 1000),
  per_day integer not null default 3000 check (per_day between 1 and 100000),
  everyone_per_second integer not null default 20 check (everyone_per_second between 1 and 35),
  second bigint not null default 0,
  used integer not null default 0
);
insert into public.stubs_film_settings default values;

-- TMDB's answers, shared by everyone. Never says who asked.
create table public.stubs_film_answers (
  request text primary key check (length(request) between 1 and 1200),
  answer jsonb not null,
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null,
  -- TMDB allows six months. Nothing here can be kept for more than 30 days.
  check (expires_at <= fetched_at + interval '30 days')
);
create index stubs_film_answers_expires on public.stubs_film_answers (expires_at);
create index stubs_film_answers_fetched on public.stubs_film_answers (fetched_at, request);

-- How many lookups each person has made this minute and today. Not what they were.
create table public.stubs_film_usage (
  user_id uuid primary key references auth.users (id) on delete cascade,
  minute bigint not null default 0,
  minute_used integer not null default 0,
  day date not null default current_date,
  day_used integer not null default 0
);

-- Only the two functions below may touch these. No policies means no access.
alter table public.stubs_film_settings enable row level security;
alter table public.stubs_film_answers enable row level security;
alter table public.stubs_film_usage enable row level security;
revoke all on public.stubs_film_settings, public.stubs_film_answers, public.stubs_film_usage from public, anon, authenticated;

create function public.stubs_film_tidy() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not new.enabled then delete from public.stubs_film_answers where true; end if;
  return null;
end
$$;
create trigger stubs_film_tidy after update of enabled on public.stubs_film_settings
  for each row execute function public.stubs_film_tidy();

-- Asked before every lookup, as the signed-in person. Replies with a stored
-- answer, "go" to fetch a new one, "wait" with a number of seconds, or "off".
create function public.stubs_film_ask(p_request text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  conf public.stubs_film_settings;
  mine public.stubs_film_usage;
  clock constant timestamptz := clock_timestamp();
  this_second constant bigint := floor(extract(epoch from clock));
  this_minute constant bigint := this_second / 60;
  today constant date := (clock at time zone 'utc')::date;
  found_answer jsonb;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select * into conf from public.stubs_film_settings;
  if conf.enabled is not true then return '{"state":"off"}'; end if;

  -- Expired answers go as others are asked for, a few at a time.
  delete from public.stubs_film_answers where request in (
    select a.request from public.stubs_film_answers a where a.expires_at < clock order by a.expires_at limit 20 for update skip locked);

  begin
    insert into public.stubs_film_usage as u (user_id, minute, minute_used, day, day_used) values (uid, this_minute, 1, today, 1)
      on conflict (user_id) do update set
        minute = this_minute, minute_used = case when u.minute = this_minute then u.minute_used else 0 end + 1,
        day = today, day_used = case when u.day = today then u.day_used else 0 end + 1
      where (u.minute <> this_minute or u.minute_used < conf.per_minute) and (u.day <> today or u.day_used < conf.per_day)
      returning * into mine;
  exception when foreign_key_violation then
    raise exception 'Sign in required' using errcode = '42501'; -- a deleted account's last session
  end;
  if mine.user_id is null then
    select * into mine from public.stubs_film_usage where user_id = uid;
    if mine.day = today and mine.day_used >= conf.per_day then
      return jsonb_build_object('state', 'wait', 'why', 'day', 'seconds',
        ceil(extract(epoch from (((today + 1)::timestamp at time zone 'utc') - clock))));
    end if;
    return jsonb_build_object('state', 'wait', 'why', 'minute', 'seconds', 60 - this_second % 60);
  end if;

  select a.answer into found_answer from public.stubs_film_answers a where a.request = p_request and a.expires_at > clock;
  if found then return jsonb_build_object('state', 'hit', 'answer', found_answer); end if;

  update public.stubs_film_settings s set second = this_second, used = case when s.second = this_second then s.used else 0 end + 1
    where s.second <> this_second or s.used < s.everyone_per_second;
  if not found then return '{"state":"wait","why":"busy","seconds":1}'; end if;
  return '{"state":"go"}';
end
$$;
revoke all on function public.stubs_film_ask(text) from public, anon, authenticated;
grant execute on function public.stubs_film_ask(text) to authenticated;

-- Only the Edge Function can store answers, so nobody can plant a false one.
create function public.stubs_film_store(p_request text, p_answer jsonb, p_seconds integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.stubs_film_settings where enabled) then return; end if;
  insert into public.stubs_film_answers (request, answer, fetched_at, expires_at)
    values (p_request, p_answer, now(), now() + make_interval(secs => p_seconds))
    on conflict (request) do update set answer = excluded.answer, fetched_at = excluded.fetched_at, expires_at = excluded.expires_at;
  -- Room for 8,000 answers. The oldest go first, so libraries always have space.
  delete from public.stubs_film_answers where request in (
    select a.request from public.stubs_film_answers a order by a.fetched_at desc offset 8000 limit 50);
end
$$;
revoke all on function public.stubs_film_store(text, jsonb, integer) from public, anon, authenticated;
revoke all on function public.stubs_film_tidy() from public, anon, authenticated;
grant execute on function public.stubs_film_store(text, jsonb, integer) to service_role;

commit;
