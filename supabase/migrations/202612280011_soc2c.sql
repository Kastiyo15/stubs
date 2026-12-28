-- SOC-2C: watchlists that several friends can edit. Run once, after
-- 202612280010_soc2b.sql. It adds three tables and changes no diary entry.
begin;

create table public.stubs_group_lists (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);
create index stubs_group_lists_owner on public.stubs_group_lists (owner);

-- Everyone except the owner. joined_at stays empty until they accept.
create table public.stubs_group_members (
  list uuid not null references public.stubs_group_lists (id) on delete cascade,
  member uuid not null references auth.users (id) on delete cascade,
  invited_at timestamptz not null default now(),
  joined_at timestamptz,
  primary key (list, member)
);
create index stubs_group_members_member on public.stubs_group_members (member);

create table public.stubs_group_items (
  list uuid not null references public.stubs_group_lists (id) on delete cascade,
  media text not null check (media in ('film', 'tv')),
  tmdb bigint not null check (tmdb > 0),
  -- Only what stubs_shared_title keeps: title, kind, year, TMDB number and poster.
  title_data jsonb not null,
  added_by uuid references auth.users (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (list, media, tmdb)
);
create index stubs_group_items_adder on public.stubs_group_items (added_by);

-- Only the functions below may touch these. No policies means no access.
alter table public.stubs_group_lists enable row level security;
alter table public.stubs_group_members enable row level security;
alter table public.stubs_group_items enable row level security;
revoke all on public.stubs_group_lists, public.stubs_group_members, public.stubs_group_items from public, anon, authenticated;

/* ---------- not callable from the app ---------- */
-- owner, member, invited or null.
create function public.stubs_group_role(which uuid, person uuid) returns text
language sql stable set search_path = '' as $$
  select case when l.owner = person then 'owner' when m.joined_at is not null then 'member' when m.member is not null then 'invited' end
  from public.stubs_group_lists l left join public.stubs_group_members m on m.list = l.id and m.member = person where l.id = which
$$;
-- Everyone on a list as one of them sees it, owner first. Two people who have
-- blocked each other can share someone else's list, but aren't shown to each other.
-- Only the owner sees who hasn't answered yet.
create function public.stubs_group_people(which uuid, viewer uuid, known jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(public.stubs_person(p, known) || jsonb_build_object('role', x.role, 'me', x.person = viewer) order by x.role = 'owner' desc, x.at, p.public_id), '[]')
  from (select l.owner as person, 'owner' as role, l.created_at as at from public.stubs_group_lists l where l.id = which
    union all select m.member, case when m.joined_at is null then 'invited' else 'member' end, m.invited_at from public.stubs_group_members m where m.list = which) x
  join public.stubs_profiles p on p.user_id = x.person
  where p.username is not null and public.stubs_viewer_level(viewer, x.person) > 0
    and (x.role <> 'invited' or public.stubs_group_role(which, viewer) = 'owner')
$$;

-- Ending a friendship also ends what depended on it: recommendations between the
-- two, and either one's place on a list the other owns.
create or replace function public.stubs_friendship_ended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.stubs_recommendations where (sender = old.low and receiver = old.high) or (sender = old.high and receiver = old.low);
  delete from public.stubs_group_members m using public.stubs_group_lists l
    where l.id = m.list and ((l.owner = old.low and m.member = old.high) or (l.owner = old.high and m.member = old.low));
  return null;
end
$$;

/* ---------- called by the app, always as the person signed in ---------- */
-- The caller's lists and invitations. With a title, `has` says which hold it.
create function public.stubs_my_group_lists(known jsonb default '{}', media text default null, title bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'joined', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'mine', l.owner = uid,
        'count', (select count(*) from public.stubs_group_items i where i.list = l.id),
        'has', exists (select 1 from public.stubs_group_items i where i.list = l.id and i.media = stubs_my_group_lists.media and i.tmdb = stubs_my_group_lists.title),
        'people', public.stubs_group_people(l.id, uid, known)) order by lower(l.name), l.id), '[]')
      from public.stubs_group_lists l where public.stubs_group_role(l.id, uid) in ('owner', 'member')
        and l.id in (select id from public.stubs_group_lists where owner = uid union all select list from public.stubs_group_members where member = uid)),
    'invited', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'person', public.stubs_person(p, known)) order by m.invited_at desc, l.id), '[]')
      from public.stubs_group_members m join public.stubs_group_lists l on l.id = m.list join public.stubs_profiles p on p.user_id = l.owner
      where m.member = uid and m.joined_at is null and p.username is not null and public.stubs_viewer_level(uid, l.owner) = 2));
end
$$;

-- One list with everything on it, newest first. null for anyone who hasn't joined.
create function public.stubs_group_list(which uuid, known jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  people jsonb;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if public.stubs_group_role(which, uid) is null or public.stubs_group_role(which, uid) = 'invited' then return null; end if;
  people := public.stubs_group_people(which, uid, known);
  return (select jsonb_build_object('id', l.id, 'name', l.name, 'mine', l.owner = uid, 'people', people,
    -- A name is given only for people still on the list and visible to the caller.
    'items', (select coalesce(jsonb_agg(i.title_data || jsonb_build_object('added', i.added_at::date,
          'by', (select p.public_id from public.stubs_profiles p where p.user_id = i.added_by and people @> jsonb_build_array(jsonb_build_object('id', p.public_id))))
        order by i.added_at desc, i.media, i.tmdb), '[]') from public.stubs_group_items i where i.list = l.id))
    from public.stubs_group_lists l where l.id = which);
end
$$;

-- Creates a list (no ID) or renames one the caller owns. Answers with its ID.
create function public.stubs_group_save(which uuid, name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  clean text := btrim(regexp_replace(coalesce(name, ''), '[[:space:]]+', ' ', 'g'));
  made uuid;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if char_length(clean) not between 1 and 80 then raise exception 'stubs_name_invalid' using errcode = '22023'; end if;
  if which is not null then
    update public.stubs_group_lists l set name = clean where l.id = which and l.owner = uid returning l.id into made;
    if made is null then raise exception 'stubs_list_missing' using errcode = 'P0002'; end if;
    return made;
  end if;
  if not exists (select 1 from public.stubs_profiles where user_id = uid and username is not null) then
    raise exception 'stubs_needs_profile' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('stubs-group:' || uid, 0));
  if (select count(*) from public.stubs_group_lists where owner = uid) >= 20 then raise exception 'stubs_too_many_groups' using errcode = '54000'; end if;
  perform public.stubs_social_allowance(uid, 'group', 86400, 20);
  insert into public.stubs_group_lists (owner, name) values (uid, clean) returning id into made;
  return made;
end
$$;

-- join and leave (or decline) are for the person themselves. invite, remove and
-- delete are for the owner. Repeating one whose reply was lost is harmless.
create function public.stubs_group_act(which uuid, action text, person uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  role text;
  other uuid;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if action is null or action not in ('join', 'leave', 'invite', 'remove', 'delete') then raise exception 'stubs_action_invalid' using errcode = '22023'; end if;
  -- One change at a time for each list.
  perform 1 from public.stubs_group_lists where id = which for update;
  role := public.stubs_group_role(which, uid);
  if action = 'leave' then
    if role = 'owner' then raise exception 'stubs_action_invalid' using errcode = '22023'; end if;
    delete from public.stubs_group_members where list = which and member = uid;
    return;
  elsif action = 'delete' then
    delete from public.stubs_group_lists where id = which and owner = uid;
    return;
  elsif action = 'join' then
    if role is null then raise exception 'stubs_list_missing' using errcode = 'P0002'; end if;
    update public.stubs_group_members set joined_at = now() where list = which and member = uid and joined_at is null;
    return;
  end if;
  if role is distinct from 'owner' then raise exception 'stubs_list_missing' using errcode = 'P0002'; end if;
  select user_id into other from public.stubs_profiles where public_id = person and username is not null;
  if action = 'remove' then
    delete from public.stubs_group_members where list = which and member = other;
    return;
  end if;
  if other is null or other = uid or public.stubs_viewer_level(uid, other) <> 2 then raise exception 'stubs_person_missing' using errcode = 'P0002'; end if;
  -- Waits for, and then respects, an unfriend or block happening at the same moment.
  perform 1 from public.stubs_friends where low = least(uid, other) and high = greatest(uid, other) and accepted_at is not null for share;
  if not found then raise exception 'stubs_person_missing' using errcode = 'P0002'; end if;
  if exists (select 1 from public.stubs_group_members where list = which and member = other) then return; end if;
  if (select count(*) from public.stubs_group_members where list = which) >= 19 then raise exception 'stubs_group_full' using errcode = '54000'; end if;
  perform public.stubs_social_allowance(uid, 'invite', 86400, 50);
  insert into public.stubs_group_members (list, member) values (which, other);
end
$$;

-- Adds a title, or removes it. Anyone who has joined may do both.
create function public.stubs_group_item(which uuid, title jsonb, present boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  clean jsonb := public.stubs_shared_title(title);
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if clean ->> 'tmdb' is null or present is null or (present and btrim(clean ->> 'title') = '') then raise exception 'stubs_title_invalid' using errcode = '22023'; end if;
  perform 1 from public.stubs_group_lists where id = which for update;
  if coalesce(public.stubs_group_role(which, uid), 'invited') = 'invited' then raise exception 'stubs_list_missing' using errcode = 'P0002'; end if;
  if not present then
    delete from public.stubs_group_items where list = which and media = clean ->> 'kind' and tmdb = (clean ->> 'tmdb')::bigint;
    return;
  end if;
  if exists (select 1 from public.stubs_group_items where list = which and media = clean ->> 'kind' and tmdb = (clean ->> 'tmdb')::bigint) then return; end if;
  if (select count(*) from public.stubs_group_items where list = which) >= 500 then raise exception 'stubs_list_full' using errcode = '54000'; end if;
  perform public.stubs_social_allowance(uid, 'add', 86400, 500);
  insert into public.stubs_group_items (list, media, tmdb, title_data, added_by) values (which, clean ->> 'kind', (clean ->> 'tmdb')::bigint, clean, uid);
end
$$;

-- Everything waiting on the Friends page: requests, recommendations and invitations.
create or replace function public.stubs_request_count() returns integer
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.stubs_friends f join public.stubs_profiles p on p.user_id = f.asked_by
      where auth.uid() in (f.low, f.high) and f.asked_by <> auth.uid() and f.accepted_at is null and p.username is not null)::integer
    + (select count(*) from public.stubs_recommendations r join public.stubs_profiles p on p.user_id = r.sender
      where r.receiver = auth.uid() and r.answered_at is null and p.username is not null and public.stubs_viewer_level(auth.uid(), r.sender) = 2)::integer
    + (select count(*) from public.stubs_group_members m join public.stubs_group_lists l on l.id = m.list join public.stubs_profiles p on p.user_id = l.owner
      where m.member = auth.uid() and m.joined_at is null and p.username is not null and public.stubs_viewer_level(auth.uid(), l.owner) = 2)::integer
$$;

-- Removing a profile also deletes the shared watchlists it owns and leaves the rest.
create or replace function public.stubs_delete_profile() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  delete from public.stubs_group_lists where owner = auth.uid();
  delete from public.stubs_group_members where member = auth.uid();
  delete from public.stubs_friends where auth.uid() in (low, high);
  delete from public.stubs_profiles where user_id = auth.uid();
end
$$;

revoke all on function public.stubs_group_role(uuid, uuid), public.stubs_group_people(uuid, uuid, jsonb), public.stubs_my_group_lists(jsonb, text, bigint), public.stubs_group_list(uuid, jsonb),
  public.stubs_group_save(uuid, text), public.stubs_group_act(uuid, text, uuid), public.stubs_group_item(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.stubs_my_group_lists(jsonb, text, bigint), public.stubs_group_list(uuid, jsonb),
  public.stubs_group_save(uuid, text), public.stubs_group_act(uuid, text, uuid), public.stubs_group_item(uuid, jsonb, boolean) to authenticated;

commit;
