-- SOC-1C: friends' activity, and what they thought of a title. Run once, after
-- 202612280007_soc1b.sql. It adds functions only: no table and no entry changes.
begin;

/* ---------- not callable from the app ---------- */
-- Every viewing the viewer may see, newest first, with only the shared details.
-- This is the one place that applies the activity and review settings, "from a day
-- you choose" and private viewings. `below` and `tie` continue after a known row.
create function public.stubs_shared_viewings(owner uuid, viewer integer, media text default null, title bigint default null,
  below date default null, tie text default null, most integer default null)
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
    and (below is null or x.watched_on < below or (x.watched_on = below and x.record_id > tie))
  order by x.watched_on desc nulls last, x.record_id limit most
$$;
create function public.stubs_shared_watchlist(owner uuid, viewer integer) returns table (at bigint, d jsonb)
language sql stable set search_path = '' as $$
  select row_number() over (order by lower(x.record_data ->> 'title'), x.record_id), public.stubs_shared_title(x.record_data)
  from public.stubs_profiles p join public.stubs_records x on x.user_id = p.user_id
  where p.user_id = owner and p.username is not null and public.stubs_may_see(p.sharing ->> 'watchlist', viewer)
    and x.kind = 'watchlist' and x.deleted_u is null and x.record_data -> 'priv' is distinct from 'true'::jsonb
$$;
create function public.stubs_viewing_json(id text, watched date, d jsonb, rating numeric, review text) returns jsonb
language sql immutable set search_path = '' as $$
  select d || jsonb_build_object('id', id, 'watched', watched, 'rating', rating) || case when review is null then '{}' else jsonb_build_object('review', review) end
$$;

-- The same answer as before, now built from the two functions above. Each viewing
-- also carries its ID, so the next page can start after it.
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

/* ---------- called by the app, always as the person signed in ---------- */
-- What friends watched in the last year, newest first, 30 at a time. `after` is
-- the last row already shown: {"watched", "person", "id"}.
create function public.stubs_friend_feed(after jsonb default null, known jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  -- A date in the future is a slip, and would sit at the top for good.
  from_day date := least((after ->> 'watched')::date, current_date + 2);
  from_person uuid := (after ->> 'person')::uuid;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  return (
    with rows as (
      select p, v.record_id, v.watched_on, public.stubs_viewing_json(v.record_id, v.watched_on, v.d, v.rating, v.review) as j
      from public.stubs_friends f join public.stubs_profiles p on p.user_id = case when f.low = uid then f.high else f.low end
      cross join lateral public.stubs_shared_viewings(p.user_id, 2, below => coalesce(from_day, current_date + 2),
        tie => case when p.public_id > from_person then '' when p.public_id = from_person then after ->> 'id' end, most => 30) v
      where uid in (f.low, f.high) and f.accepted_at is not null and public.stubs_viewer_level(uid, p.user_id) = 2
        and v.watched_on > current_date - 366
      order by v.watched_on desc, p.public_id, v.record_id limit 30
    )
    select jsonb_build_object(
      'items', coalesce(jsonb_agg(r.j || jsonb_build_object('person', (r.p).public_id) order by r.watched_on desc, (r.p).public_id, r.record_id), '[]'),
      'people', (select coalesce(jsonb_agg(public.stubs_person(o.p, known)), '[]') from (select distinct on ((x.p).public_id) x.p from rows x) o))
    from rows r);
end
$$;

-- Friends who logged one title. Each appears once, with the viewing that says the
-- most: a review first, then a rating, then the newest.
create function public.stubs_title_friends(media text, title bigint, known jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if media is null or title is null then return '[]'; end if;
  return (
    select coalesce(jsonb_agg(public.stubs_viewing_json(v.record_id, v.watched_on, v.d, v.rating, v.review) || jsonb_build_object('person', public.stubs_person(p, known), 'times', v.times)
      order by v.watched_on desc nulls last, p.public_id), '[]')
    from public.stubs_friends f join public.stubs_profiles p on p.user_id = case when f.low = uid then f.high else f.low end
    cross join lateral (select s.*, count(*) over () as times from public.stubs_shared_viewings(p.user_id, 2, media, title) s
      order by s.review is null, s.rating is null, s.watched_on desc nulls last, s.record_id limit 1) v
    where uid in (f.low, f.high) and f.accepted_at is not null and public.stubs_viewer_level(uid, p.user_id) = 2);
end
$$;

-- The rest of a profile, a page at a time. part: activity (after the last row shown:
-- {"watched", "id"}), watchlist or list (after {"skip": how many are shown}).
create function public.stubs_person_more(person uuid, part text, after jsonb, list text default null) returns jsonb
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

revoke all on function public.stubs_shared_viewings(uuid, integer, text, bigint, date, text, integer), public.stubs_shared_watchlist(uuid, integer),
  public.stubs_viewing_json(text, date, jsonb, numeric, text),
  public.stubs_friend_feed(jsonb, jsonb), public.stubs_title_friends(text, bigint, jsonb), public.stubs_person_more(uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.stubs_friend_feed(jsonb, jsonb), public.stubs_title_friends(text, bigint, jsonb), public.stubs_person_more(uuid, text, jsonb, text) to authenticated;

commit;
