-- SOC-3A: what the redesigned friends pages show. Run once, after
-- 202612280013_soc2e.sql. It adds no tables, changes no saved data and shares
-- nothing with anyone who couldn't already see it.
begin;

create or replace function public.stubs_shared_title(d jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'title', left(coalesce(d ->> 'title', ''), 300),
    'kind', case when d ->> 'kind' = 'tv' then 'tv' else 'film' end,
    'year', case when d ->> 'year' ~ '^(18|19|20)[0-9]{2}$' then (d ->> 'year')::integer end,
    'tmdb', case when d ->> 'tmdb' ~ '^[1-9][0-9]{0,14}$' then (d ->> 'tmdb')::bigint end,
    'po', case when d ->> 'po' ~ '^/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)$' then left(d ->> 'po', 200) end)
    -- The wide picture from TMDB, for cards. Left out when there isn't one.
    || case when d ->> 'bd' ~ '^/[A-Za-z0-9_.-]{1,199}\.(jpg|jpeg|png|webp)$' then jsonb_build_object('bd', d ->> 'bd') else '{}' end
$$;

create or replace function public.stubs_shared_view(owner uuid, viewer integer) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  p public.stubs_profiles%rowtype;
  result jsonb;
  with_reviews boolean;
begin
  select * into p from public.stubs_profiles where user_id = owner and username is not null;
  if not found or coalesce(viewer, 0) < 1 then return null; end if;
  result := jsonb_build_object('username', p.username, 'name', p.display_name, 'bio', p.bio, 'photo', p.photo);

  if public.stubs_may_see(p.sharing ->> 'favourites', viewer) then
    result := result || jsonb_build_object('favourites', (
      select coalesce(jsonb_agg(public.stubs_shared_title(r.record_data) order by f.at), '[]')
      from jsonb_array_elements(p.favourites) with ordinality as f (v, at)
      cross join lateral (
        select x.record_data from public.stubs_records x
        where x.user_id = owner and x.media_type = f.v ->> 'kind' and x.tmdb_id = (f.v ->> 'tmdb')::bigint
          and x.kind = 'viewing' and x.deleted_u is null and x.record_data -> 'priv' is distinct from 'true'::jsonb
        order by x.watched_on desc nulls last, x.record_id limit 1) r));
  end if;

  if public.stubs_may_see(p.sharing ->> 'activity', viewer) then
    -- A review names the title it is about, so it is never shared more widely.
    with_reviews := public.stubs_may_see(p.sharing ->> 'reviews', viewer);
    with seen as materialized (select * from public.stubs_shared_viewings(owner, viewer))
    select result || jsonb_build_object(
      'watched', (select count(distinct coalesce(s.d ->> 'kind' || '#' || (s.d ->> 'tmdb'), s.d ->> 'kind' || '|' || lower(btrim(s.d ->> 'title')) || '|' || coalesce(s.d ->> 'year', ''))) from seen s),
      'rated', (select count(*) from seen where rating is not null),
      'average', (select round(avg(rating), 1) from seen),
      'activity', (select coalesce(jsonb_agg(public.stubs_viewing_json(l.record_id, l.watched_on, l.d, l.rating, l.review) order by l.watched_on desc, l.record_id), '[]')
        from (select * from seen where watched_on is not null order by watched_on desc, record_id limit 30) l))
      || case when with_reviews then jsonb_build_object('reviewed', (select count(*) from seen where review is not null)) else '{}' end
    into result;
  end if;

  if public.stubs_may_see(p.sharing ->> 'watchlist', viewer) then
    result := result || (
      select jsonb_build_object('watchlist', coalesce(jsonb_agg(w.d order by w.at) filter (where w.at <= 60), '[]'), 'saved', count(*))
      from public.stubs_shared_watchlist(owner, viewer) w);
  end if;

  -- Smart Lists are worked out on the owner's device, so there is nothing to show.
  result := result || jsonb_build_object('lists', (
    select coalesce(jsonb_agg(jsonb_build_object('id', l.list_id, 'name', left(coalesce(l.list_data ->> 'name', ''), 80), 'desc', left(coalesce(l.list_data ->> 'desc', ''), 500),
        'ranked', l.list_data -> 'ranked' = 'true'::jsonb or l.list_data -> 'franchise' = 'true'::jsonb,
        'count', (select count(*) from jsonb_array_elements(l.items)),
        'items', (select coalesce(jsonb_agg(public.stubs_shared_title(i.v) order by i.at), '[]') from jsonb_array_elements(l.items) with ordinality as i (v, at) where i.at <= 12)
      ) order by lower(l.list_data ->> 'name'), l.list_id), '[]')
    from (select x.list_id, x.list_data, case when jsonb_typeof(x.list_data -> 'items') = 'array' then x.list_data -> 'items' else '[]' end as items
      from public.stubs_lists x where x.user_id = owner and x.kind = 'custom' and x.deleted_u is null
        and public.stubs_may_see(p.lists ->> x.list_id, viewer)) l));
  return result;
end
$$;

create or replace function public.stubs_view_person(person uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  owner uuid;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select user_id into owner from public.stubs_profiles where public_id = person and username is not null;
  return public.stubs_shared_view(owner, public.stubs_viewer_level(uid, owner)) || jsonb_build_object('id', person, 'connection',
    case when owner = uid then 'self' else public.stubs_connection(uid, owner) end,
    'since', (select f.accepted_at::date from public.stubs_friends f where f.low = least(uid, owner) and f.high = greatest(uid, owner)));
end
$$;

create or replace function public.stubs_person_more(person uuid, part text, after jsonb, list text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  p public.stubs_profiles%rowtype;
  viewer integer;
  skip integer := greatest(coalesce((after ->> 'skip')::integer, 0), 0);
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select * into p from public.stubs_profiles where public_id = person and username is not null;
  viewer := public.stubs_viewer_level(uid, p.user_id);
  if part = 'activity' then
    return (select coalesce(jsonb_agg(public.stubs_viewing_json(v.record_id, v.watched_on, v.d, v.rating, v.review) order by v.watched_on desc, v.record_id), '[]')
      from public.stubs_shared_viewings(p.user_id, viewer, below => coalesce((after ->> 'watched')::date, 'infinity'), tie => after ->> 'id', most => 30) v);
  elsif part = 'reviews' then
    -- The review is already left out for anyone who may not read it.
    return (select coalesce(jsonb_agg(r.j order by r.watched_on desc, r.record_id), '[]') from (
      select v.watched_on, v.record_id, public.stubs_viewing_json(v.record_id, v.watched_on, v.d, v.rating, v.review) as j
      from public.stubs_shared_viewings(p.user_id, viewer, below => coalesce((after ->> 'watched')::date, 'infinity'), tie => after ->> 'id') v
      where v.review is not null order by v.watched_on desc, v.record_id limit 30) r);
  elsif part = 'watchlist' then
    return (select coalesce(jsonb_agg(w.d order by w.at), '[]') from public.stubs_shared_watchlist(p.user_id, viewer) w where w.at > skip and w.at <= skip + 60);
  elsif part = 'list' then
    if not public.stubs_may_see(p.lists ->> list, viewer) then return '[]'; end if;
    return (select coalesce(jsonb_agg(public.stubs_shared_title(i.v) order by i.at), '[]') from public.stubs_lists l
      cross join lateral jsonb_array_elements(case when jsonb_typeof(l.list_data -> 'items') = 'array' then l.list_data -> 'items' else '[]' end) with ordinality as i (v, at)
      where l.user_id = p.user_id and l.list_id = list and l.kind = 'custom' and l.deleted_u is null and i.at > skip and i.at <= skip + 60);
  end if;
  raise exception 'stubs_action_invalid' using errcode = '22023';
end
$$;

create or replace function public.stubs_my_group_lists(known jsonb default '{}', media text default null, title bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'joined', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'mine', l.owner = uid,
        'count', (select count(*) from public.stubs_group_items i where i.list = l.id),
        'covers', (select coalesce(jsonb_agg(c.po), '[]') from (select i.title_data ->> 'po' as po from public.stubs_group_items i where i.list = l.id and i.title_data ->> 'po' is not null order by i.added_at desc limit 3) c),
        'has', exists (select 1 from public.stubs_group_items i where i.list = l.id and i.media = stubs_my_group_lists.media and i.tmdb = stubs_my_group_lists.title),
        'people', public.stubs_group_people(l.id, uid, known)) order by lower(l.name), l.id), '[]')
      from public.stubs_group_lists l where public.stubs_group_role(l.id, uid) in ('owner', 'member')
        and l.id in (select id from public.stubs_group_lists where owner = uid union all select list from public.stubs_group_members where member = uid)),
    'invited', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'person', public.stubs_person(p, known)) order by m.invited_at desc, l.id), '[]')
      from public.stubs_group_members m join public.stubs_group_lists l on l.id = m.list join public.stubs_profiles p on p.user_id = l.owner
      where m.member = uid and m.joined_at is null and p.username is not null and public.stubs_viewer_level(uid, l.owner) = 2));
end
$$;

commit;
