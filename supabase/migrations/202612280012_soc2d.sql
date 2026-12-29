-- SOC-2D: likes and comments on friends' reviews. Run once, after
-- 202612280011_soc2c.sql. It adds three tables and changes no diary entry.
begin;

-- A review is named by its author and the ID of the diary entry that holds it.
create table public.stubs_review_likes (
  owner uuid not null references auth.users (id) on delete cascade,
  record_id text not null check (char_length(record_id) between 1 and 512),
  person uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- Whether the author has seen it, for the count on the menu.
  seen boolean not null default false,
  primary key (owner, record_id, person),
  check (owner <> person)
);
create index stubs_review_likes_person on public.stubs_review_likes (person);
create index stubs_review_likes_new on public.stubs_review_likes (owner) where not seen;

create table public.stubs_review_comments (
  -- Made by the app, so sending again after a lost reply doesn't post twice.
  id uuid primary key,
  owner uuid not null references auth.users (id) on delete cascade,
  record_id text not null check (char_length(record_id) between 1 and 512),
  person uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  seen boolean not null default false
);
create index stubs_review_comments_review on public.stubs_review_comments (owner, record_id, created_at);
create index stubs_review_comments_person on public.stubs_review_comments (person);
create index stubs_review_comments_new on public.stubs_review_comments (owner) where not seen;

-- Reviews whose author has turned comments off.
create table public.stubs_review_closed (
  owner uuid not null references auth.users (id) on delete cascade,
  record_id text not null check (char_length(record_id) between 1 and 512),
  primary key (owner, record_id)
);

-- Only the functions below may touch these. No policies means no access.
alter table public.stubs_review_likes enable row level security;
alter table public.stubs_review_comments enable row level security;
alter table public.stubs_review_closed enable row level security;
revoke all on public.stubs_review_likes, public.stubs_review_comments, public.stubs_review_closed from public, anon, authenticated;

/* ---------- not callable from the app ---------- */
-- The same function as before, which can now also be asked about certain entries.
drop function public.stubs_shared_viewings(uuid, integer, text, bigint, date, text, integer);
create function public.stubs_shared_viewings(owner uuid, viewer integer, media text default null, title bigint default null,
  below date default null, tie text default null, most integer default null, entries text[] default null)
returns table (record_id text, watched_on date, d jsonb, rating numeric, review text)
language sql stable set search_path = '' as $$
  select x.record_id, x.watched_on, public.stubs_shared_title(x.record_data),
    case when x.record_data ->> 'rating' ~ '^[0-5](\.[0-9]{1,2})?$' then nullif((x.record_data ->> 'rating')::numeric, 0) end,
    -- A review names the title it is about, so it is never shared more widely.
    case when public.stubs_may_see(p.sharing ->> 'reviews', viewer) and btrim(coalesce(x.record_data ->> 'review', '')) <> '' then left(x.record_data ->> 'review', 10000) end
  from public.stubs_profiles p join public.stubs_records x on x.user_id = p.user_id
  where p.user_id = owner and p.username is not null and public.stubs_may_see(p.sharing ->> 'activity', viewer)
    and x.kind = 'viewing' and x.deleted_u is null and x.record_data -> 'priv' is distinct from 'true'::jsonb
    and (p.shared_from is null or x.watched_on >= p.shared_from)
    and (media is null or (x.media_type = media and x.tmdb_id = title))
    and (entries is null or x.record_id = any (entries))
    and (below is null or x.watched_on < below or (x.watched_on = below and x.record_id > tie))
  order by x.watched_on desc nulls last, x.record_id limit most
$$;

-- The author's account, when the caller is the author or a friend and the review is
-- shared with friends right now. Otherwise null. No person means the caller's own.
create function public.stubs_review_owner(uid uuid, person uuid, review text) returns uuid
language sql stable set search_path = '' as $$
  select p.user_id from public.stubs_profiles p
  where (p.public_id = person or (person is null and p.user_id = uid)) and p.username is not null and public.stubs_viewer_level(uid, p.user_id) = 2
    and exists (select 1 from public.stubs_shared_viewings(p.user_id, 2, entries => array[review]) v where v.review is not null)
$$;
-- Whether the viewer may be shown what someone else did. Not across a block.
create function public.stubs_review_shows(viewer uuid, person uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.stubs_profiles where user_id = person and username is not null) and public.stubs_viewer_level(viewer, person) > 0
$$;
-- What the author hasn't seen yet, on reviews that are still shared.
create function public.stubs_review_fresh(author uuid) returns table (record_id text, person uuid, comment boolean, created_at timestamptz, d jsonb)
language sql stable set search_path = '' as $$
  with fresh as materialized (
    select l.record_id, l.person, false as comment, l.created_at from public.stubs_review_likes l where l.owner = author and not l.seen
    union all
    select c.record_id, c.person, true, c.created_at from public.stubs_review_comments c where c.owner = author and not c.seen and c.person <> author
      and not exists (select 1 from public.stubs_review_closed x where x.owner = author and x.record_id = c.record_id)
  )
  select f.record_id, f.person, f.comment, f.created_at, v.d from fresh f
  join public.stubs_shared_viewings(author, 2, entries => array(select distinct y.record_id from fresh y)) v on v.record_id = f.record_id and v.review is not null
  where public.stubs_review_shows(author, f.person)
$$;

-- Ending a friendship also ends what depended on it: recommendations between the
-- two, either one's place on a list the other owns, and what each left on the
-- other's reviews.
create or replace function public.stubs_friendship_ended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.stubs_recommendations where (sender = old.low and receiver = old.high) or (sender = old.high and receiver = old.low);
  delete from public.stubs_group_members m using public.stubs_group_lists l
    where l.id = m.list and ((l.owner = old.low and m.member = old.high) or (l.owner = old.high and m.member = old.low));
  delete from public.stubs_review_likes where (owner = old.low and person = old.high) or (owner = old.high and person = old.low);
  delete from public.stubs_review_comments where (owner = old.low and person = old.high) or (owner = old.high and person = old.low);
  return null;
end
$$;

/* ---------- called by the app, always as the person signed in ---------- */
-- Counts for up to 60 reviews: [{"person", "id"}]. Anything the caller may not see
-- is left out. comments is null when they are off.
create function public.stubs_review_marks(reviews jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if jsonb_typeof(reviews) is distinct from 'array' or jsonb_array_length(reviews) > 60 then raise exception 'stubs_action_invalid' using errcode = '22023'; end if;
  return (
    with asked as (select distinct (v ->> 'person')::uuid as person, v ->> 'id' as id from jsonb_array_elements(reviews) v),
    owners as materialized (select p.user_id, a.person, array_agg(a.id) as ids
      from asked a join public.stubs_profiles p on p.public_id = a.person or (a.person is null and p.user_id = uid)
      where p.username is not null and public.stubs_viewer_level(uid, p.user_id) = 2 group by p.user_id, a.person)
    select coalesce(jsonb_agg(jsonb_build_object('person', o.person, 'id', v.record_id, 'mine', o.user_id = uid,
      'liked', exists (select 1 from public.stubs_review_likes l where l.owner = o.user_id and l.record_id = v.record_id and l.person = uid),
      'likes', (select count(*) from public.stubs_review_likes l where l.owner = o.user_id and l.record_id = v.record_id and public.stubs_review_shows(uid, l.person)),
      'comments', case when not exists (select 1 from public.stubs_review_closed x where x.owner = o.user_id and x.record_id = v.record_id) then
        (select count(*) from public.stubs_review_comments c where c.owner = o.user_id and c.record_id = v.record_id and public.stubs_review_shows(uid, c.person)) end)), '[]')
    from owners o cross join lateral public.stubs_shared_viewings(o.user_id, 2, entries => o.ids) v where v.review is not null);
end
$$;

-- One review with its likes and comments, oldest first. null when it isn't shared.
create function public.stubs_review_thread(person uuid, review text, known jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  author uuid;
  off boolean;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  author := public.stubs_review_owner(uid, person, review);
  if author is null then return null; end if;
  off := exists (select 1 from public.stubs_review_closed x where x.owner = author and x.record_id = review);
  return (
    with likes as (select l.person, l.created_at from public.stubs_review_likes l where l.owner = author and l.record_id = review and public.stubs_review_shows(uid, l.person)),
    said as (select c.* from public.stubs_review_comments c where not off and c.owner = author and c.record_id = review and public.stubs_review_shows(uid, c.person))
    select public.stubs_viewing_json(v.record_id, v.watched_on, v.d, v.rating, v.review) || jsonb_build_object('mine', author = uid, 'off', off, 'now', now(),
      'person', (select public_id from public.stubs_profiles where user_id = author),
      'liked', exists (select 1 from likes l where l.person = uid),
      'likes', (select coalesce(jsonb_agg(p.public_id order by l.created_at, p.public_id), '[]') from likes l join public.stubs_profiles p on p.user_id = l.person),
      'comments', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'person', p.public_id, 'text', s.body, 'at', s.created_at, 'mine', s.person = uid) order by s.created_at, s.id), '[]')
        from said s join public.stubs_profiles p on p.user_id = s.person),
      'people', (select jsonb_agg(public.stubs_person(p, known)) from public.stubs_profiles p
        where p.user_id = author or p.user_id in (select l.person from likes l) or p.user_id in (select s.person from said s)))
    from public.stubs_shared_viewings(author, 2, entries => array[review]) v);
end
$$;

-- like and unlike are for friends. off, on and seen are for the author, and seen
-- covers everything up to a moment. Repeating one is harmless.
create function public.stubs_review_act(person uuid, review text, action text, upto timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  author uuid;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if action is null or action not in ('like', 'unlike', 'off', 'on', 'seen') then raise exception 'stubs_action_invalid' using errcode = '22023'; end if;
  if action = 'seen' then
    update public.stubs_review_likes l set seen = true where l.owner = uid and l.record_id = review and not l.seen and l.created_at <= coalesce(upto, now());
    update public.stubs_review_comments c set seen = true where c.owner = uid and c.record_id = review and not c.seen and c.created_at <= coalesce(upto, now());
    return;
  end if;
  author := public.stubs_review_owner(uid, person, review);
  if author is null or (action in ('off', 'on')) <> (author = uid) then raise exception 'stubs_review_missing' using errcode = 'P0002'; end if;
  if action = 'off' then
    insert into public.stubs_review_closed (owner, record_id) values (uid, review) on conflict do nothing;
  elsif action = 'on' then
    delete from public.stubs_review_closed x where x.owner = uid and x.record_id = review;
  elsif action = 'unlike' then
    delete from public.stubs_review_likes l where l.owner = author and l.record_id = review and l.person = uid;
  else
    -- Waits for, and then respects, an unfriend or block happening at the same moment.
    perform 1 from public.stubs_friends where low = least(uid, author) and high = greatest(uid, author) and accepted_at is not null for share;
    if not found then raise exception 'stubs_review_missing' using errcode = 'P0002'; end if;
    if exists (select 1 from public.stubs_review_likes l where l.owner = author and l.record_id = review and l.person = uid) then return; end if;
    perform public.stubs_social_allowance(uid, 'like', 86400, 200);
    insert into public.stubs_review_likes (owner, record_id, person) values (author, review, uid) on conflict do nothing;
  end if;
end
$$;

create function public.stubs_review_comment(person uuid, review text, body text, id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  author uuid;
  words text := btrim(coalesce(body, ''), E' \t\r\n');
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if id is null or char_length(words) not between 1 and 1000 then raise exception 'stubs_comment_invalid' using errcode = '22023'; end if;
  author := public.stubs_review_owner(uid, person, review);
  if author is null then raise exception 'stubs_review_missing' using errcode = 'P0002'; end if;
  if author <> uid then
    perform 1 from public.stubs_friends where low = least(uid, author) and high = greatest(uid, author) and accepted_at is not null for share;
    if not found then raise exception 'stubs_review_missing' using errcode = 'P0002'; end if;
  end if;
  -- One at a time for each review, so the limit can't be passed by sending twice at once.
  perform pg_advisory_xact_lock(hashtextextended('stubs-review:' || author || review, 0));
  if exists (select 1 from public.stubs_review_comments c where c.id = stubs_review_comment.id and c.person = uid) then return; end if;
  if exists (select 1 from public.stubs_review_closed x where x.owner = author and x.record_id = review) then raise exception 'stubs_comments_off' using errcode = '22023'; end if;
  if (select count(*) from public.stubs_review_comments c where c.owner = author and c.record_id = review) >= 300 then raise exception 'stubs_comments_full' using errcode = '54000'; end if;
  perform public.stubs_social_allowance(uid, 'comment', 86400, 100);
  insert into public.stubs_review_comments (id, owner, record_id, person, body, seen) values (stubs_review_comment.id, author, review, uid, words, author = uid);
end
$$;

-- For whoever wrote the comment, and for the author of the review.
create function public.stubs_review_uncomment(comment uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  delete from public.stubs_review_comments c where c.id = comment and auth.uid() in (c.person, c.owner);
end
$$;

-- What is new on the caller's reviews, newest first.
create function public.stubs_review_news() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  gone text[];
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  -- Deleting an entry hides what was left on it, so that undoing brings it back.
  -- After 30 days it is removed for good.
  select array_agg(x.record_id) into gone from (select l.record_id from public.stubs_review_likes l where l.owner = uid union select c.record_id from public.stubs_review_comments c where c.owner = uid
      union select o.record_id from public.stubs_review_closed o where o.owner = uid) x
    left join public.stubs_records r on r.user_id = uid and r.record_id = x.record_id
    where r.record_id is null or r.deleted_u < (extract(epoch from now()) - 30 * 86400) * 1000;
  if gone is not null then
    delete from public.stubs_review_likes l where l.owner = uid and l.record_id = any (gone);
    delete from public.stubs_review_comments c where c.owner = uid and c.record_id = any (gone);
    delete from public.stubs_review_closed o where o.owner = uid and o.record_id = any (gone);
  end if;
  return (select coalesce(jsonb_agg(n.j order by n.at desc), '[]') from (
    select max(f.created_at) as at, f.d || jsonb_build_object('id', f.record_id, 'at', max(f.created_at),
      'likes', coalesce(jsonb_agg(p.display_name order by f.created_at) filter (where not f.comment), '[]'),
      'comments', coalesce(jsonb_agg(p.display_name order by f.created_at) filter (where f.comment), '[]')) as j
    from public.stubs_review_fresh(uid) f join public.stubs_profiles p on p.user_id = f.person group by f.record_id, f.d) n);
end
$$;

-- Everything the caller has written or liked, for the account download. A title is
-- named only while its review is still shared with them.
create function public.stubs_my_remarks() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  return (
    with mine as (select c.owner, c.record_id, c.body, c.created_at from public.stubs_review_comments c where c.person = uid
      union all select l.owner, l.record_id, null, l.created_at from public.stubs_review_likes l where l.person = uid),
    named as (select o.owner, v.record_id, v.d ->> 'title' as title from (select m.owner, array_agg(distinct m.record_id) as ids from mine m group by m.owner) o
      cross join lateral public.stubs_shared_viewings(o.owner, public.stubs_viewer_level(uid, o.owner), entries => o.ids) v),
    whole as (select m.body, jsonb_build_object('on', p.username, 'title', n.title, 'at', m.created_at) as j, m.created_at
      from mine m left join public.stubs_profiles p on p.user_id = m.owner left join named n on n.owner = m.owner and n.record_id = m.record_id)
    select jsonb_build_object('comments', coalesce(jsonb_agg(w.j || jsonb_build_object('text', w.body) order by w.created_at) filter (where w.body is not null), '[]'),
      'likes', coalesce(jsonb_agg(w.j order by w.created_at) filter (where w.body is null), '[]')) from whole w);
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
$$;

-- Removing a profile also removes everything left on its reviews.
create or replace function public.stubs_delete_profile() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  delete from public.stubs_review_likes where auth.uid() in (owner, person);
  delete from public.stubs_review_comments where auth.uid() in (owner, person);
  delete from public.stubs_review_closed where owner = auth.uid();
  delete from public.stubs_group_lists where owner = auth.uid();
  delete from public.stubs_group_members where member = auth.uid();
  delete from public.stubs_friends where auth.uid() in (low, high);
  delete from public.stubs_profiles where user_id = auth.uid();
end
$$;

revoke all on function public.stubs_shared_viewings(uuid, integer, text, bigint, date, text, integer, text[]), public.stubs_review_owner(uuid, uuid, text), public.stubs_review_shows(uuid, uuid),
  public.stubs_review_fresh(uuid), public.stubs_review_marks(jsonb), public.stubs_review_thread(uuid, text, jsonb), public.stubs_review_act(uuid, text, text, timestamptz),
  public.stubs_review_comment(uuid, text, text, uuid), public.stubs_review_uncomment(uuid), public.stubs_review_news(), public.stubs_my_remarks() from public, anon, authenticated;
grant execute on function public.stubs_review_marks(jsonb), public.stubs_review_thread(uuid, text, jsonb), public.stubs_review_act(uuid, text, text, timestamptz),
  public.stubs_review_comment(uuid, text, text, uuid), public.stubs_review_uncomment(uuid), public.stubs_review_news(), public.stubs_my_remarks() to authenticated;

commit;
