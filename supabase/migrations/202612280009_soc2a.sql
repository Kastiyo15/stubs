-- SOC-2A: compare your library with someone who shares theirs. Run once, after
-- 202612280008_soc1c.sql. It adds one function: no table and no entry changes.
begin;

-- What the caller and one person have in common, matched by TMDB title. Their side
-- comes only from what they share with the caller, through the same functions as
-- their profile. The caller's side is the caller's own library, which nobody else
-- receives. A part they don't share is left out. After the first 60 titles both
-- have seen, `skip` asks for the next 60 only.
create function public.stubs_compare(person uuid, skip integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  p public.stubs_profiles%rowtype;
  viewer integer;
  result jsonb;
  from_row integer := greatest(coalesce(skip, 0), 0);
  picks jsonb;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select * into p from public.stubs_profiles where public_id = person and username is not null;
  viewer := public.stubs_viewer_level(uid, p.user_id);
  if viewer < 1 or p.user_id = uid then return null; end if;
  result := jsonb_build_object('name', p.display_name);

  if public.stubs_may_see(p.sharing ->> 'activity', viewer) then
    -- One row for each title: the newest viewing that has a rating, or the newest.
    with theirs as (
      select distinct on (v.d ->> 'kind', v.d ->> 'tmdb') v.d, v.d ->> 'kind' as media, (v.d ->> 'tmdb')::bigint as title, v.rating
      from public.stubs_shared_viewings(p.user_id, viewer) v where v.d ->> 'tmdb' is not null
      order by v.d ->> 'kind', v.d ->> 'tmdb', v.rating is null, v.watched_on desc nulls last, v.record_id
    ), mine as (
      select distinct on (x.media_type, x.tmdb_id) x.media_type as media, x.tmdb_id as title,
        case when x.record_data ->> 'rating' ~ '^[0-5](\.[0-9]{1,2})?$' then nullif((x.record_data ->> 'rating')::numeric, 0) end as rating
      from public.stubs_records x
      where x.user_id = uid and x.kind = 'viewing' and x.deleted_u is null and x.tmdb_id is not null
      order by x.media_type, x.tmdb_id, case when x.record_data ->> 'rating' ~ '^[0-5](\.[0-9]{1,2})?$' then nullif((x.record_data ->> 'rating')::numeric, 0) end is null, x.watched_on desc nulls last, x.record_id
    ), both_seen as materialized (
      select t.d || jsonb_build_object('mine', m.rating, 'theirs', t.rating) as j, abs(m.rating - t.rating) as gap, m.rating + t.rating as total,
        row_number() over (order by lower(t.d ->> 'title'), t.media, t.title) as at
      from theirs t join mine m using (media, title)
    )
    select case when from_row > 0 then jsonb_build_object('titles', (select coalesce(jsonb_agg(b.j order by b.at), '[]') from both_seen b where b.at > from_row and b.at <= from_row + 60))
      else result || jsonb_build_object(
        'seen', (select count(*) from both_seen),
        'rated', (select count(gap) from both_seen),
        'gap', (select round(avg(gap), 2) from both_seen),
        'titles', (select coalesce(jsonb_agg(b.j order by b.at), '[]') from both_seen b where b.at <= 60),
        'agree', (select coalesce(jsonb_agg(a.j order by a.gap, a.total desc, a.at), '[]') from (select * from both_seen where gap <= 0.5 order by gap, total desc, at limit 6) a),
        'differ', (select coalesce(jsonb_agg(a.j order by a.gap desc, a.at), '[]') from (select * from both_seen where gap >= 1 order by gap desc, at limit 6) a)) end
    into result;
  end if;
  if from_row > 0 then return coalesce(result -> 'titles', '[]'); end if;

  picks := public.stubs_shared_view(p.user_id, viewer) -> 'favourites';
  if picks is not null then
    result := result || jsonb_build_object('favourites', (select coalesce(jsonb_agg(f.v order by f.at), '[]') from jsonb_array_elements(picks) with ordinality as f (v, at)
      where exists (select 1 from public.stubs_profiles me cross join lateral jsonb_array_elements(me.favourites) o
        where me.user_id = uid and o ->> 'kind' = f.v ->> 'kind' and o ->> 'tmdb' = f.v ->> 'tmdb')));
  end if;

  if public.stubs_may_see(p.sharing ->> 'watchlist', viewer) then
    result := result || (select jsonb_build_object('watchlist', coalesce(jsonb_agg(w.d order by w.at) filter (where w.n <= 60), '[]'), 'saved', count(*))
      from (select s.d, s.at, row_number() over (order by s.at) as n from public.stubs_shared_watchlist(p.user_id, viewer) s
        where exists (select 1 from public.stubs_records x where x.user_id = uid and x.kind = 'watchlist' and x.deleted_u is null
          and x.media_type = s.d ->> 'kind' and x.tmdb_id = (s.d ->> 'tmdb')::bigint)) w);
  end if;
  return result;
end
$$;

revoke all on function public.stubs_compare(uuid, integer) from public, anon, authenticated;
grant execute on function public.stubs_compare(uuid, integer) to authenticated;

commit;
