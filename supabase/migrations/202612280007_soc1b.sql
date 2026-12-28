-- SOC-1B: friends. Run once, after 202612280006_soc1a.sql. It adds three tables
-- and changes no diary entry. From here on people can see what a profile shares.
begin;

-- How the app refers to a person. Usernames can change hands; this can't, and it
-- says nothing about the account. Removing a profile retires it.
alter table public.stubs_profiles add column public_id uuid not null default gen_random_uuid();
create unique index stubs_profiles_public_id on public.stubs_profiles (public_id);

-- One row for each pair of people, whichever of them asked.
create table public.stubs_friends (
  low uuid not null references auth.users (id) on delete cascade,
  high uuid not null references auth.users (id) on delete cascade,
  asked_by uuid not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (low, high),
  check (low < high and asked_by in (low, high))
);
create index stubs_friends_high on public.stubs_friends (high);

create table public.stubs_blocks (
  id uuid not null unique default gen_random_uuid(),
  blocker uuid not null references auth.users (id) on delete cascade,
  blocked uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index stubs_blocks_blocked on public.stubs_blocks (blocked);

-- How often each person has searched this minute and asked today.
create table public.stubs_social_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null,
  period bigint not null,
  used integer not null,
  primary key (user_id, action)
);

-- Only the functions below may touch these. No policies means no access.
alter table public.stubs_friends enable row level security;
alter table public.stubs_blocks enable row level security;
alter table public.stubs_social_usage enable row level security;
revoke all on public.stubs_friends, public.stubs_blocks, public.stubs_social_usage from public, anon, authenticated;

/* ---------- not callable from the app ---------- */
-- What `viewer` counts as for `owner`: 0 = sees nothing, 1 = anyone signed in,
-- 2 = a friend. A block in either direction comes first. A request isn't enough.
create function public.stubs_viewer_level(viewer uuid, owner uuid) returns integer
language sql stable set search_path = '' as $$
  select case
    when viewer is null or owner is null then 0
    when viewer = owner then 2
    when exists (select 1 from public.stubs_blocks where (blocker = viewer and blocked = owner) or (blocker = owner and blocked = viewer)) then 0
    when exists (select 1 from public.stubs_friends where low = least(viewer, owner) and high = greatest(viewer, owner) and accepted_at is not null) then 2
    else 1 end
$$;
-- "friends", "sent", "received" or "none", as the viewer sees it.
create function public.stubs_connection(viewer uuid, owner uuid) returns text
language sql stable set search_path = '' as $$
  select coalesce((select case when accepted_at is not null then 'friends' when asked_by = viewer then 'sent' else 'received' end
    from public.stubs_friends where low = least(viewer, owner) and high = greatest(viewer, owner)), 'none')
$$;
-- The part of a profile everyone signed in can see. A photo the app already has
-- ({"person id": "photo mark"}) isn't sent again.
create function public.stubs_person(p public.stubs_profiles, known jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', p.public_id, 'username', p.username, 'name', p.display_name, 'bio', p.bio, 'mark', md5(p.photo))
    || case when p.photo is null or known ->> p.public_id::text = md5(p.photo) then '{}' else jsonb_build_object('photo', p.photo) end
$$;
create function public.stubs_social_allowance(person uuid, what text, seconds integer, most integer) returns void
language plpgsql set search_path = '' as $$
declare
  now_period bigint := floor(extract(epoch from now()) / seconds);
  n integer;
begin
  insert into public.stubs_social_usage as u (user_id, action, period, used) values (person, what, now_period, 1)
    on conflict (user_id, action) do update set used = case when u.period = excluded.period then u.used + 1 else 1 end, period = excluded.period
    returning used into n;
  if n > most then raise exception 'stubs_slow_down_%', what using errcode = '54000'; end if;
end
$$;

/* ---------- called by the app, always as the person signed in ---------- */
create function public.stubs_find_people(words text, known jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  q text := lower(btrim(regexp_replace(coalesce(words, ''), '^[[:space:]]*@', '')));
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if not exists (select 1 from public.stubs_profiles where user_id = uid and username is not null) then
    raise exception 'stubs_needs_profile' using errcode = '22023'; end if;
  if char_length(q) not between 2 and 50 then return '[]'; end if;
  perform public.stubs_social_allowance(uid, 'search', 60, 40);
  return (select coalesce(jsonb_agg(public.stubs_person(f.p, known) || jsonb_build_object('connection', public.stubs_connection(uid, (f.p).user_id))
      order by f.rank, lower((f.p).display_name), (f.p).username), '[]')
    from (select p, case when p.username = q then 0 when starts_with(p.username, q) then 1 else 2 end as rank
      from public.stubs_profiles p
      where p.username is not null and p.findable and p.user_id <> uid
        and (starts_with(p.username, q) or position(q in lower(p.display_name)) > 0)
        and public.stubs_viewer_level(uid, p.user_id) > 0
      order by rank, lower(p.display_name), p.username limit 20) f);
end
$$;

-- Everything on the Friends page. null when the caller has no profile.
create function public.stubs_my_people(known jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if not exists (select 1 from public.stubs_profiles where user_id = uid and username is not null) then return null; end if;
  return (
    with links as (
      select p, f.accepted_at, f.created_at, f.asked_by = uid as mine
      from public.stubs_friends f join public.stubs_profiles p on p.user_id = case when f.low = uid then f.high else f.low end
      where uid in (f.low, f.high) and p.username is not null
    )
    select jsonb_build_object(
      'friends', coalesce(jsonb_agg(public.stubs_person(l.p, known) || jsonb_build_object('since', l.accepted_at::date) order by lower((l.p).display_name), (l.p).username) filter (where l.accepted_at is not null), '[]'),
      'received', coalesce(jsonb_agg(public.stubs_person(l.p, known) order by l.created_at desc) filter (where l.accepted_at is null and not l.mine), '[]'),
      'sent', coalesce(jsonb_agg(public.stubs_person(l.p, known) order by l.created_at desc) filter (where l.accepted_at is null and l.mine), '[]'),
      -- The ID here is the block's own, so it still works if they left.
      'blocked', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'username', p.username, 'name', p.display_name) order by b.created_at desc), '[]')
        from public.stubs_blocks b left join public.stubs_profiles p on p.user_id = b.blocked where b.blocker = uid))
    from links l);
end
$$;

create function public.stubs_request_count() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.stubs_friends f join public.stubs_profiles p on p.user_id = f.asked_by
  where auth.uid() in (f.low, f.high) and f.asked_by <> auth.uid() and f.accepted_at is null and p.username is not null
$$;

-- One person's profile, cut down to what they share with the caller. null when
-- there is nobody to show, without saying whether that is because of a block.
create function public.stubs_view_person(person uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  owner uuid;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select user_id into owner from public.stubs_profiles where public_id = person and username is not null;
  return public.stubs_shared_view(owner, public.stubs_viewer_level(uid, owner)) || jsonb_build_object('id', person, 'connection',
    case when owner = uid then 'self' else public.stubs_connection(uid, owner) end);
end
$$;

-- action: ask, cancel, accept, decline, remove, block or unblock. Answers with how
-- the two are now connected. Repeating an action whose reply was lost is harmless.
create function public.stubs_connect(person uuid, action text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  other uuid;
  was text;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if action is null or action not in ('ask', 'cancel', 'accept', 'decline', 'remove', 'block', 'unblock') then
    raise exception 'stubs_action_invalid' using errcode = '22023'; end if;
  if action = 'unblock' then
    delete from public.stubs_blocks where id = person and blocker = uid;
    return 'none';
  end if;
  if not exists (select 1 from public.stubs_profiles where user_id = uid and username is not null) then
    raise exception 'stubs_needs_profile' using errcode = '22023'; end if;
  select user_id into other from public.stubs_profiles where public_id = person and username is not null;
  if other is null or other = uid then raise exception 'stubs_person_missing' using errcode = 'P0002'; end if;
  -- One change at a time for each pair, so two people can act at once safely.
  perform pg_advisory_xact_lock(hashtextextended('stubs-pair:' || least(uid, other) || greatest(uid, other), 0));

  if action = 'block' then
    if (select count(*) from public.stubs_blocks where blocker = uid) >= 500 then raise exception 'stubs_too_many_people' using errcode = '54000'; end if;
    insert into public.stubs_blocks (blocker, blocked) values (uid, other) on conflict do nothing;
    delete from public.stubs_friends where low = least(uid, other) and high = greatest(uid, other);
    return 'blocked';
  end if;
  if public.stubs_viewer_level(uid, other) = 0 then raise exception 'stubs_person_missing' using errcode = 'P0002'; end if;

  was := public.stubs_connection(uid, other);
  if (action = 'ask' and was = 'received') or (action = 'accept' and was = 'received') then
    if (select count(*) from public.stubs_friends f where uid in (f.low, f.high) and f.accepted_at is not null) >= 500 then
      raise exception 'stubs_too_many_people' using errcode = '54000'; end if;
    update public.stubs_friends set accepted_at = now() where low = least(uid, other) and high = greatest(uid, other);
  elsif action = 'ask' and was = 'none' then
    perform public.stubs_social_allowance(uid, 'ask', 86400, 30);
    if (select count(*) from public.stubs_friends f where f.asked_by = uid and f.accepted_at is null) >= 100 then
      raise exception 'stubs_too_many_people' using errcode = '54000'; end if;
    insert into public.stubs_friends (low, high, asked_by) values (least(uid, other), greatest(uid, other), uid);
  elsif action = 'accept' and was <> 'friends' then
    raise exception 'stubs_request_gone' using errcode = 'P0002';
  elsif (action = 'cancel' and was = 'sent') or (action = 'decline' and was = 'received') or (action = 'remove' and was = 'friends') then
    delete from public.stubs_friends where low = least(uid, other) and high = greatest(uid, other);
  end if;
  return public.stubs_connection(uid, other);
end
$$;

-- Removing a profile now also ends its friendships and requests. Blocks stay.
create or replace function public.stubs_delete_profile() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  delete from public.stubs_friends where auth.uid() in (low, high);
  delete from public.stubs_profiles where user_id = auth.uid();
end
$$;

revoke all on function public.stubs_viewer_level(uuid, uuid), public.stubs_connection(uuid, uuid), public.stubs_person(public.stubs_profiles, jsonb),
  public.stubs_social_allowance(uuid, text, integer, integer), public.stubs_find_people(text, jsonb), public.stubs_my_people(jsonb), public.stubs_request_count(),
  public.stubs_view_person(uuid), public.stubs_connect(uuid, text) from public, anon, authenticated;
grant execute on function public.stubs_find_people(text, jsonb), public.stubs_my_people(jsonb), public.stubs_request_count(),
  public.stubs_view_person(uuid), public.stubs_connect(uuid, text) to authenticated;

commit;
