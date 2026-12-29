-- SOC-2E: group challenges, counted from each person's diary. Run once, after
-- 202612280012_soc2d.sql. It adds two tables and changes no diary entry.
begin;

create table public.stubs_challenges (
  -- Made by the app, so sending again after a lost reply doesn't make a second one.
  id uuid primary key,
  owner uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  goal integer not null check (goal between 1 and 1000),
  -- Whether everyone's titles add up to the goal, or each person has their own.
  together boolean not null,
  -- What counts never changes after it is made, because people join on those terms.
  media text check (media in ('film', 'tv')),
  genre text check (char_length(genre) between 1 and 40),
  first_day date not null,
  last_day date not null,
  created_at timestamptz not null default now(),
  check (last_day between first_day and first_day + 366)
);
create index stubs_challenges_owner on public.stubs_challenges (owner);

-- Everyone except the owner. joined_at stays empty until they accept.
create table public.stubs_challenge_members (
  challenge uuid not null references public.stubs_challenges (id) on delete cascade,
  member uuid not null references auth.users (id) on delete cascade,
  invited_at timestamptz not null default now(),
  joined_at timestamptz,
  primary key (challenge, member)
);
create index stubs_challenge_members_member on public.stubs_challenge_members (member);

-- Only the functions below may touch these. No policies means no access.
alter table public.stubs_challenges enable row level security;
alter table public.stubs_challenge_members enable row level security;
revoke all on public.stubs_challenges, public.stubs_challenge_members from public, anon, authenticated;

/* ---------- not callable from the app ---------- */
-- The titles someone finished between two days, each once, with its newest viewing.
-- Private viewings, and anything before the day they chose to share from, never count.
create function public.stubs_counted_titles(person uuid, media text, genre text, first_day date, last_day date) returns table (watched_on date, d jsonb)
language sql stable set search_path = '' as $$
  select distinct on (t.key) t.watched_on, public.stubs_shared_title(t.record_data) from (
    select x.watched_on, x.record_id, x.record_data,
      x.media_type || coalesce('#' || x.tmdb_id, '|' || lower(btrim(x.record_data ->> 'title')) || '|' || coalesce(x.record_data ->> 'year', '')) as key
    from public.stubs_profiles p join public.stubs_records x on x.user_id = p.user_id
    where p.user_id = person and x.kind = 'viewing' and x.deleted_u is null and x.record_data -> 'priv' is distinct from 'true'::jsonb
      and x.watched_on between first_day and least(last_day, current_date + 1) and (p.shared_from is null or x.watched_on >= p.shared_from)
      and (media is null or x.media_type = media) and (genre is null or x.record_data -> 'genres' ? genre)
      -- A show counts once it is marked as finished.
      and (x.media_type = 'film' or coalesce(nullif(x.record_data ->> 'status', ''), case when x.record_data -> 'ongoing' = 'true'::jsonb then 'watching' else 'completed' end) = 'completed')
  ) t order by t.key, t.watched_on desc, t.record_id
$$;
-- owner, member, invited or null.
create function public.stubs_challenge_role(which uuid, person uuid) returns text
language sql stable set search_path = '' as $$
  select case when c.owner = person then 'owner' when m.joined_at is not null then 'member' when m.member is not null then 'invited' end
  from public.stubs_challenges c left join public.stubs_challenge_members m on m.challenge = c.id and m.member = person where c.id = which
$$;
create function public.stubs_challenge_rules(c public.stubs_challenges) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'name', c.name, 'goal', c.goal, 'together', c.together, 'media', c.media, 'genre', c.genre, 'first', c.first_day, 'last', c.last_day)
$$;
-- A challenge as one of its people sees it. Two people who blocked each other aren't
-- shown to each other, though both still count towards a shared total. Only the owner
-- sees who hasn't answered yet.
create function public.stubs_challenge_view(c public.stubs_challenges, viewer uuid, known jsonb) returns jsonb
language sql stable set search_path = '' as $$
  with everyone as (select c.owner as person, 'owner' as role, c.created_at as at
    union all select m.member, case when m.joined_at is null then 'invited' else 'member' end, m.invited_at from public.stubs_challenge_members m where m.challenge = c.id),
  counted as materialized (select e.*, case when e.role <> 'invited' then (select count(*) from public.stubs_counted_titles(e.person, c.media, c.genre, c.first_day, c.last_day)) end as done from everyone e)
  select public.stubs_challenge_rules(c) || jsonb_build_object('mine', c.owner = viewer, 'total', (select coalesce(sum(done), 0) from counted),
    'people', (select coalesce(jsonb_agg(public.stubs_person(p, known) || jsonb_build_object('role', x.role, 'me', x.person = viewer, 'done', x.done) order by x.done desc nulls last, x.at, p.public_id), '[]')
      from counted x join public.stubs_profiles p on p.user_id = x.person
      where p.username is not null and public.stubs_viewer_level(viewer, x.person) > 0 and (x.role <> 'invited' or c.owner = viewer)))
$$;

-- Ending a friendship also ends what depended on it: recommendations between the
-- two, either one's place on a list or challenge the other owns, and what each left
-- on the other's reviews.
create or replace function public.stubs_friendship_ended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.stubs_recommendations where (sender = old.low and receiver = old.high) or (sender = old.high and receiver = old.low);
  delete from public.stubs_group_members m using public.stubs_group_lists l
    where l.id = m.list and ((l.owner = old.low and m.member = old.high) or (l.owner = old.high and m.member = old.low));
  delete from public.stubs_review_likes where (owner = old.low and person = old.high) or (owner = old.high and person = old.low);
  delete from public.stubs_review_comments where (owner = old.low and person = old.high) or (owner = old.high and person = old.low);
  delete from public.stubs_challenge_members m using public.stubs_challenges c
    where c.id = m.challenge and ((c.owner = old.low and m.member = old.high) or (c.owner = old.high and m.member = old.low));
  return null;
end
$$;

/* ---------- called by the app, always as the person signed in ---------- */
create function public.stubs_my_challenges(known jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'joined', (select coalesce(jsonb_agg(public.stubs_challenge_view(c, uid, known) order by c.last_day < current_date, c.last_day, c.id), '[]') from public.stubs_challenges c
      where c.owner = uid or c.id in (select m.challenge from public.stubs_challenge_members m where m.member = uid and m.joined_at is not null)),
    'invited', (select coalesce(jsonb_agg(public.stubs_challenge_rules(c) || jsonb_build_object('person', public.stubs_person(p, known)) order by m.invited_at desc, c.id), '[]')
      from public.stubs_challenge_members m join public.stubs_challenges c on c.id = m.challenge join public.stubs_profiles p on p.user_id = c.owner
      where m.member = uid and m.joined_at is null and p.username is not null and public.stubs_viewer_level(uid, c.owner) = 2));
end
$$;

-- One challenge, with the caller's own titles that count. Other people's are only
-- ever a number. null for anyone who hasn't joined.
create function public.stubs_challenge(which uuid, known jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if coalesce(public.stubs_challenge_role(which, uid), 'invited') = 'invited' then return null; end if;
  return (select public.stubs_challenge_view(c, uid, known) || jsonb_build_object('titles', (
      select coalesce(jsonb_agg(t.d || jsonb_build_object('watched', t.watched_on) order by t.watched_on desc, t.d ->> 'title'), '[]')
      from public.stubs_counted_titles(uid, c.media, c.genre, c.first_day, c.last_day) t))
    from public.stubs_challenges c where c.id = which);
end
$$;

-- Makes a challenge, or renames one the caller owns when there are no rules.
-- rules: {"goal", "together", "media", "genre", "first", "last"}
create function public.stubs_challenge_save(which uuid, name text, rules jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  clean text := btrim(regexp_replace(coalesce(name, ''), '[[:space:]]+', ' ', 'g'));
  day_one date;
  day_last date;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if char_length(clean) not between 1 and 80 then raise exception 'stubs_name_invalid' using errcode = '22023'; end if;
  update public.stubs_challenges c set name = clean where c.id = which and c.owner = uid;
  if found then return; end if;
  if which is null or rules is null then raise exception 'stubs_challenge_missing' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.stubs_profiles where user_id = uid and username is not null) then raise exception 'stubs_needs_profile' using errcode = '22023'; end if;
  begin
    day_one := (rules ->> 'first')::date;
    day_last := (rules ->> 'last')::date;
  exception when others then raise exception 'stubs_challenge_invalid' using errcode = '22023'; end;
  -- It can't reach far into the past, so it can't be used to look through old diaries.
  if coalesce(rules ->> 'goal', '') !~ '^[1-9][0-9]{0,2}$' or coalesce(rules ->> 'media', 'film') not in ('film', 'tv') or coalesce(char_length(rules ->> 'genre'), 1) not between 1 and 40
    or day_one is null or day_last is null or day_one < current_date - 32 or day_one > current_date + 366 or day_last < greatest(day_one, current_date - 1) or day_last > day_one + 366 then
    raise exception 'stubs_challenge_invalid' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('stubs-challenge:' || uid, 0));
  if (select count(*) from public.stubs_challenges c where c.owner = uid) >= 20 then raise exception 'stubs_too_many_challenges' using errcode = '54000'; end if;
  perform public.stubs_social_allowance(uid, 'challenge', 86400, 20);
  insert into public.stubs_challenges (id, owner, name, goal, together, media, genre, first_day, last_day)
    values (which, uid, clean, (rules ->> 'goal')::integer, coalesce(rules -> 'together' = 'true'::jsonb, false), rules ->> 'media', rules ->> 'genre', day_one, day_last);
end
$$;

-- join and leave (or decline) are for the person themselves. invite, remove and
-- delete are for the owner. Repeating one whose reply was lost is harmless.
create function public.stubs_challenge_act(which uuid, action text, person uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  role text;
  other uuid;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if action is null or action not in ('join', 'leave', 'invite', 'remove', 'delete') then raise exception 'stubs_action_invalid' using errcode = '22023'; end if;
  -- One change at a time for each challenge.
  perform 1 from public.stubs_challenges where id = which for update;
  role := public.stubs_challenge_role(which, uid);
  if action = 'leave' then
    if role = 'owner' then raise exception 'stubs_action_invalid' using errcode = '22023'; end if;
    delete from public.stubs_challenge_members where challenge = which and member = uid;
    return;
  elsif action = 'delete' then
    delete from public.stubs_challenges where id = which and owner = uid;
    return;
  elsif action = 'join' then
    if role is null then raise exception 'stubs_challenge_missing' using errcode = 'P0002'; end if;
    update public.stubs_challenge_members set joined_at = now() where challenge = which and member = uid and joined_at is null;
    return;
  end if;
  if role is distinct from 'owner' then raise exception 'stubs_challenge_missing' using errcode = 'P0002'; end if;
  select user_id into other from public.stubs_profiles where public_id = person and username is not null;
  if action = 'remove' then
    delete from public.stubs_challenge_members where challenge = which and member = other;
    return;
  end if;
  if other is null or other = uid or public.stubs_viewer_level(uid, other) <> 2 then raise exception 'stubs_person_missing' using errcode = 'P0002'; end if;
  -- Waits for, and then respects, an unfriend or block happening at the same moment.
  perform 1 from public.stubs_friends where low = least(uid, other) and high = greatest(uid, other) and accepted_at is not null for share;
  if not found then raise exception 'stubs_person_missing' using errcode = 'P0002'; end if;
  if exists (select 1 from public.stubs_challenge_members where challenge = which and member = other) then return; end if;
  if (select count(*) from public.stubs_challenge_members where challenge = which) >= 19 then raise exception 'stubs_challenge_full' using errcode = '54000'; end if;
  perform public.stubs_social_allowance(uid, 'invite', 86400, 50);
  insert into public.stubs_challenge_members (challenge, member) values (which, other);
end
$$;

-- Everything waiting on the Friends page: requests, recommendations, invitations and
-- reviews with something new on them.
create or replace function public.stubs_request_count() returns integer
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.stubs_friends f join public.stubs_profiles p on p.user_id = f.asked_by
      where auth.uid() in (f.low, f.high) and f.asked_by <> auth.uid() and f.accepted_at is null and p.username is not null)::integer
    + (select count(*) from public.stubs_recommendations r join public.stubs_profiles p on p.user_id = r.sender
      where r.receiver = auth.uid() and r.answered_at is null and p.username is not null and public.stubs_viewer_level(auth.uid(), r.sender) = 2)::integer
    + (select count(*) from public.stubs_group_members m join public.stubs_group_lists l on l.id = m.list join public.stubs_profiles p on p.user_id = l.owner
      where m.member = auth.uid() and m.joined_at is null and p.username is not null and public.stubs_viewer_level(auth.uid(), l.owner) = 2)::integer
    + (select count(distinct record_id) from public.stubs_review_fresh(auth.uid()))::integer
    + (select count(*) from public.stubs_challenge_members m join public.stubs_challenges c on c.id = m.challenge join public.stubs_profiles p on p.user_id = c.owner
      where m.member = auth.uid() and m.joined_at is null and p.username is not null and public.stubs_viewer_level(auth.uid(), c.owner) = 2)::integer
$$;

-- Removing a profile also deletes the challenges it owns and leaves the rest.
create or replace function public.stubs_delete_profile() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  delete from public.stubs_review_likes where auth.uid() in (owner, person);
  delete from public.stubs_review_comments where auth.uid() in (owner, person);
  delete from public.stubs_review_closed where owner = auth.uid();
  delete from public.stubs_group_lists where owner = auth.uid();
  delete from public.stubs_group_members where member = auth.uid();
  delete from public.stubs_challenges where owner = auth.uid();
  delete from public.stubs_challenge_members where member = auth.uid();
  delete from public.stubs_friends where auth.uid() in (low, high);
  delete from public.stubs_profiles where user_id = auth.uid();
end
$$;

revoke all on function public.stubs_counted_titles(uuid, text, text, date, date), public.stubs_challenge_role(uuid, uuid), public.stubs_challenge_rules(public.stubs_challenges),
  public.stubs_challenge_view(public.stubs_challenges, uuid, jsonb), public.stubs_my_challenges(jsonb), public.stubs_challenge(uuid, jsonb),
  public.stubs_challenge_save(uuid, text, jsonb), public.stubs_challenge_act(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.stubs_my_challenges(jsonb), public.stubs_challenge(uuid, jsonb),
  public.stubs_challenge_save(uuid, text, jsonb), public.stubs_challenge_act(uuid, text, uuid) to authenticated;

commit;
