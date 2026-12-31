-- PRO-1: what the new profile pages show. Run once, after 202612280014_soc3a.sql.
-- It adds no tables and changes no saved data. People who can already see your
-- activity now also see which titles you liked or rewatched, and your most
-- watched genres. Viewings marked private stay out of all of it.
begin;

-- As before, with two marks added to each viewing. `again` is a rewatch.
create or replace function public.stubs_shared_viewings(owner uuid, viewer integer, media text default null, title bigint default null,
  below date default null, tie text default null, most integer default null, entries text[] default null)
returns table (record_id text, watched_on date, d jsonb, rating numeric, review text)
language sql stable set search_path = '' as $$
  select x.record_id, x.watched_on, public.stubs_shared_title(x.record_data)
      || case when x.record_data -> 'liked' = 'true'::jsonb then '{"liked": true}'::jsonb else '{}' end
      || case when x.record_data -> 'rewatch' = 'true'::jsonb then '{"again": true}'::jsonb else '{}' end,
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

-- The same title gives the same key, with or without a TMDB link.
create function public.stubs_title_mark(d jsonb) returns text
language sql immutable set search_path = '' as $$
  select coalesce(d ->> 'kind' || '#' || (d ->> 'tmdb'), d ->> 'kind' || '|' || lower(btrim(d ->> 'title')) || '|' || coalesce(d ->> 'year', ''))
$$;

-- The counts and charts on a profile, worked out only from what is shared with the
-- caller. Null when their activity isn't. `member` lets someone check their own
-- page as a person who isn't their friend; it does nothing on anyone else's.
create function public.stubs_person_stats(person uuid, member boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  p public.stubs_profiles%rowtype;
  viewer integer;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select * into p from public.stubs_profiles where public_id = person and username is not null;
  viewer := case when p.user_id = uid and member then 1 else public.stubs_viewer_level(uid, p.user_id) end;
  if viewer < 1 or not public.stubs_may_see(p.sharing ->> 'activity', viewer) then return null; end if;
  return (
    with seen as materialized (select v.*, public.stubs_title_mark(v.d) as mark from public.stubs_shared_viewings(p.user_id, viewer) v),
    genres as (
      select left(g.v, 40) as name, count(distinct s.mark) as n
      from seen s join public.stubs_records x on x.user_id = p.user_id and x.record_id = s.record_id and x.kind = 'viewing'
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(x.record_data -> 'genres') = 'array' then x.record_data -> 'genres' else '[]' end) as g (v)
      where btrim(g.v) <> '' group by 1 order by 2 desc, 1 limit 4
    ), best as (
      select distinct on (s.mark) s.d, s.rating, s.watched_on from seen s
      where s.d ->> 'tmdb' is not null and s.rating is not null
      order by s.mark, s.watched_on desc nulls last, s.record_id
    )
    select jsonb_build_object(
      'dated', (select count(*) from seen where watched_on is not null),
      'year', extract(year from current_date)::integer,
      'months', (select jsonb_agg((select count(*) from seen where watched_on >= make_date(extract(year from current_date)::integer, m, 1) and watched_on < make_date(extract(year from current_date)::integer, m, 1) + interval '1 month') order by m) from generate_series(1, 12) m),
      'years', (select coalesce(jsonb_agg(y.y order by y.y desc), '[]') from (select distinct extract(year from watched_on)::integer as y from seen where watched_on is not null) y),
      'ratings', (select jsonb_agg((select count(*) from seen where rating is not null and greatest(1, least(10, round(rating * 2))) = h) order by h) from generate_series(1, 10) h),
      'genres', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n) order by n desc, name), '[]') from genres))
      -- Their favourites among titles the caller has never logged.
      || case when p.user_id = uid then '{}' else jsonb_build_object('loved', (
        select coalesce(jsonb_agg(l.d || jsonb_build_object('rating', l.rating) order by l.rating desc, l.watched_on desc nulls last, l.d ->> 'title'), '[]')
        from (select b.* from best b where b.rating >= 4 and not exists (select 1 from public.stubs_records x
            where x.user_id = uid and x.kind = 'viewing' and x.deleted_u is null and x.media_type = b.d ->> 'kind' and x.tmdb_id = (b.d ->> 'tmdb')::bigint)
          order by b.rating desc, b.watched_on desc nulls last, b.d ->> 'title' limit 8) l)) end);
end
$$;

-- One person's diary, or everything they have watched with each title once, 60 at a
-- time. The filter may hold kind, year (watched), least and most (stars), unseen
-- (not logged by the caller) and sort. Anything else in it is ignored.
create function public.stubs_person_titles(person uuid, part text, filter jsonb default '{}', skip integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  p public.stubs_profiles%rowtype;
  viewer integer;
  from_row integer := greatest(coalesce(skip, 0), 0);
  f_kind text := case when filter ->> 'kind' in ('film', 'tv') then filter ->> 'kind' end;
  f_year integer := case when filter ->> 'year' ~ '^(18|19|20)[0-9]{2}$' then (filter ->> 'year')::integer end;
  f_least numeric := case when filter ->> 'least' ~ '^[0-5](\.5)?$' then (filter ->> 'least')::numeric end;
  f_most numeric := case when filter ->> 'most' ~ '^[0-5](\.5)?$' then (filter ->> 'most')::numeric end;
  f_unseen boolean := coalesce(filter -> 'unseen' = 'true'::jsonb, false);
  f_sort text := coalesce(filter ->> 'sort', 'newest');
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if part is null or part not in ('diary', 'titles') then raise exception 'stubs_action_invalid' using errcode = '22023'; end if;
  select * into p from public.stubs_profiles where public_id = person and username is not null;
  viewer := public.stubs_viewer_level(uid, p.user_id);
  return (
    with seen as materialized (select v.*, public.stubs_title_mark(v.d) as mark from public.stubs_shared_viewings(p.user_id, viewer) v),
    picked as (
      select s.* from seen s where part = 'diary' and s.watched_on is not null
      union all
      -- The newest viewing with a rating speaks for the title, as in a comparison.
      select o.* from (select distinct on (s.mark) s.* from seen s where part = 'titles'
        order by s.mark, s.rating is null, s.watched_on desc nulls last, s.record_id) o
    ), kept as materialized (
      select k.*, row_number() over (order by
        case when f_sort = 'oldest' then k.watched_on end asc nulls last,
        case when f_sort = 'rating' then k.rating end desc nulls last,
        case when f_sort = 'title' then lower(k.d ->> 'title') end asc nulls last,
        case when f_sort = 'release' then (k.d ->> 'year')::integer end desc nulls last,
        k.watched_on desc nulls last, k.record_id) as at
      from picked k
      where (f_kind is null or k.d ->> 'kind' = f_kind)
        and (f_year is null or (k.watched_on >= make_date(f_year, 1, 1) and k.watched_on < make_date(f_year + 1, 1, 1)))
        and (f_least is null or k.rating >= f_least) and (f_most is null or k.rating <= f_most)
        and (not f_unseen or k.d ->> 'tmdb' is null or not exists (select 1 from public.stubs_records x
          where x.user_id = uid and x.kind = 'viewing' and x.deleted_u is null and x.media_type = k.d ->> 'kind' and x.tmdb_id = (k.d ->> 'tmdb')::bigint))
    )
    select jsonb_build_object('total', (select count(*) from kept),
      'rows', (select coalesce(jsonb_agg(public.stubs_viewing_json(k.record_id, k.watched_on, k.d, k.rating, k.review) order by k.at), '[]')
        from kept k where k.at > from_row and k.at <= from_row + 60)));
end
$$;

revoke all on function public.stubs_title_mark(jsonb), public.stubs_person_stats(uuid, boolean), public.stubs_person_titles(uuid, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.stubs_person_stats(uuid, boolean), public.stubs_person_titles(uuid, text, jsonb, integer) to authenticated;

commit;
