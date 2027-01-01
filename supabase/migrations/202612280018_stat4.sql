-- STAT-4: a Stats page friends can see. Run once, after 202612280017_badge2.sql.
-- It adds a "Stats" choice that starts as Only me, so nothing is shared until
-- someone chooses it. It adds no tables and changes no saved data.
begin;

/* ---------- not callable from the app ---------- */
-- "S1-S3, S5" -> {1,2,3,5}, read the way the app reads it.
create function public.stubs_season_numbers(seasons text) returns integer[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct n), '{}') from regexp_matches(left(coalesce(seasons, ''), 300), 'S?([0-9]{1,4})\s*[–-]\s*S?([0-9]{1,4})|S?([0-9]{1,4})', 'gi') m
    cross join lateral generate_series(least(coalesce(m[3], m[1])::integer, coalesce(m[3], m[2])::integer), case when m[3] is not null then m[3]::integer else least(greatest(m[1]::integer, m[2]::integer), 60) end) n
$$;
-- The date in some text, or null when it isn't a real one.
create function public.stubs_real_day(v text) returns date
language sql immutable set search_path = '' as $$
  select case when v ~ '^[12][0-9]{3}-(0[1-9]|1[0-2])-[0-3][0-9]$' and substr(v, 9)::integer between 1 and
    extract(day from make_date(substr(v, 1, 4)::integer, substr(v, 6, 2)::integer, 1) + interval '1 month' - interval '1 day') then v::date end
$$;

-- As before, with the Stats choice added.
create or replace function public.stubs_save_profile(changes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  p public.stubs_profiles%rowtype;
  was public.stubs_profiles%rowtype;
  item record;
  bad text;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if changes is null or jsonb_typeof(changes) <> 'object' or octet_length(changes::text) > 200000 then
    raise exception 'stubs_profile_invalid' using errcode = '22023'; end if;
  select string_agg(k, ', ') into bad from jsonb_object_keys(changes) k
    where k not in ('username', 'name', 'bio', 'photo', 'favourites', 'sharing', 'lists', 'shared_from', 'findable', 'badge_picks');
  if bad is not null then raise exception 'stubs_profile_invalid: %', bad using errcode = '22023'; end if;

  insert into public.stubs_profiles (user_id) values (uid) on conflict (user_id) do nothing;
  select * into p from public.stubs_profiles where user_id = uid for update;
  was := p;

  if changes ? 'username' then
    p.username := lower(btrim(changes ->> 'username'));
    if p.username is null or p.username !~ '^[a-z0-9_]{3,20}$' then raise exception 'stubs_username_invalid' using errcode = '22023'; end if;
    if p.username in ('admin', 'administrator', 'stubs', 'support', 'help', 'moderator', 'owner', 'official', 'everyone', 'friends') then
      raise exception 'stubs_username_taken' using errcode = '23505'; end if;
  end if;
  if changes ? 'name' then p.display_name := btrim(changes ->> 'name'); end if;
  if changes ? 'bio' then p.bio := btrim(coalesce(changes ->> 'bio', ''), E' \t\r\n'); end if;
  if p.username is null then raise exception 'stubs_username_invalid' using errcode = '22023'; end if;
  if coalesce(p.display_name, '') = '' or char_length(p.display_name) > 50 or p.display_name ~ '[[:cntrl:]]' then
    raise exception 'stubs_name_invalid' using errcode = '22023'; end if;
  if char_length(p.bio) > 300 then raise exception 'stubs_bio_invalid' using errcode = '22023'; end if;

  if changes ? 'photo' then
    p.photo := changes ->> 'photo';
    if char_length(p.photo) > 60000 or p.photo !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$' then
      raise exception 'stubs_photo_invalid' using errcode = '22023'; end if;
  end if;

  if changes ? 'favourites' then
    if jsonb_typeof(changes -> 'favourites') <> 'array' or jsonb_array_length(changes -> 'favourites') > 8 then
      raise exception 'stubs_favourites_invalid' using errcode = '22023'; end if;
    p.favourites := '[]';
    for item in select value as v from jsonb_array_elements(changes -> 'favourites') loop
      if (item.v ->> 'kind' in ('film', 'tv') and item.v ->> 'tmdb' ~ '^[1-9][0-9]{0,14}$') is not true then
        raise exception 'stubs_favourites_invalid' using errcode = '22023'; end if;
      p.favourites := p.favourites || jsonb_build_object('kind', item.v ->> 'kind', 'tmdb', (item.v ->> 'tmdb')::bigint);
    end loop;
    if exists (select 1 from jsonb_array_elements(p.favourites) f group by f ->> 'kind' having count(*) > 4 or count(distinct f) < count(*)) then
      raise exception 'stubs_favourites_invalid' using errcode = '22023'; end if;
  end if;

  if changes ? 'sharing' then
    if jsonb_typeof(changes -> 'sharing') <> 'object' then raise exception 'stubs_sharing_invalid' using errcode = '22023'; end if;
    for item in select key as k, value as v from jsonb_each_text(changes -> 'sharing') loop
      if (item.k in ('favourites', 'activity', 'reviews', 'watchlist', 'badges', 'stats') and item.v in ('me', 'friends', 'everyone')) is not true then
        raise exception 'stubs_sharing_invalid' using errcode = '22023'; end if;
      p.sharing := p.sharing || jsonb_build_object(item.k, item.v);
    end loop;
  end if;

  if changes ? 'lists' then
    if jsonb_typeof(changes -> 'lists') <> 'object' then raise exception 'stubs_sharing_invalid' using errcode = '22023'; end if;
    for item in select key as k, value as v from jsonb_each_text(changes -> 'lists') loop
      if (char_length(item.k) between 1 and 512 and item.v in ('me', 'friends', 'everyone')) is not true then
        raise exception 'stubs_sharing_invalid' using errcode = '22023'; end if;
      p.lists := case when item.v = 'me' then p.lists - item.k else p.lists || jsonb_build_object(item.k, item.v) end;
    end loop;
    -- Forget lists that have since been deleted.
    select p.lists - coalesce(array_agg(l.list_id), '{}') into p.lists from public.stubs_lists l
      where l.user_id = uid and l.deleted_u is not null and p.lists ? l.list_id;
    if (select count(*) from jsonb_object_keys(p.lists)) > 200 then raise exception 'stubs_too_many_lists' using errcode = '54000'; end if;
  end if;

  if changes ? 'shared_from' then
    if changes ->> 'shared_from' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'stubs_sharing_invalid' using errcode = '22023'; end if;
    begin p.shared_from := (changes ->> 'shared_from')::date;
    exception when others then raise exception 'stubs_sharing_invalid' using errcode = '22023'; end;
  end if;
  if changes ? 'findable' then
    if jsonb_typeof(changes -> 'findable') <> 'boolean' then raise exception 'stubs_sharing_invalid' using errcode = '22023'; end if;
    p.findable := (changes ->> 'findable')::boolean;
  end if;
  if changes ? 'badge_picks' then
    if jsonb_typeof(changes -> 'badge_picks') <> 'array' or jsonb_array_length(changes -> 'badge_picks') > 6
      or exists (select 1 from jsonb_array_elements(changes -> 'badge_picks') b where jsonb_typeof(b) <> 'string' or char_length(b #>> '{}') not between 1 and 600)
      or (select count(distinct b) < count(*) from jsonb_array_elements(changes -> 'badge_picks') b) then
      raise exception 'stubs_badges_invalid' using errcode = '22023'; end if;
    p.badge_picks := changes -> 'badge_picks';
  end if;
  -- The saved badges were worked out for the old choices. Forget them, so nothing
  -- outlives the choice that allowed it. The app then saves the right ones.
  if (p.sharing ->> 'badges', p.shared_from, p.lists) is distinct from (was.sharing ->> 'badges', was.shared_from, was.lists) then p.badges := '[]'; end if;

  begin
    update public.stubs_profiles set username = p.username, display_name = p.display_name, bio = p.bio, photo = p.photo,
      favourites = p.favourites, sharing = p.sharing, lists = p.lists, shared_from = p.shared_from, findable = p.findable, badges = p.badges, badge_picks = p.badge_picks, updated_at = now()
      where user_id = uid returning * into p;
  exception when unique_violation then raise exception 'stubs_username_taken' using errcode = '23505'; end;
  return to_jsonb(p) - 'user_id';
end
$$;

-- As before, and it now says whether this person shares a Stats page.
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

  -- Only whether there is a Stats page. stubs_person_insights works it out.
  if public.stubs_may_see(p.sharing ->> 'stats', viewer) then result := result || '{"stats": true}'; end if;

  -- A pick is only passed on with the badge it names.
  if public.stubs_may_see(p.sharing ->> 'badges', viewer) then
    result := result || jsonb_build_object('badges', p.badges, 'badge_picks', (
      select coalesce(jsonb_agg(k.v order by k.at), '[]') from jsonb_array_elements(p.badge_picks) with ordinality as k (v, at)
      where exists (select 1 from jsonb_array_elements(p.badges) b where k.v in (b -> 'id', b -> 'family'))));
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

/* ---------- called by the app, always as the person signed in ---------- */
-- One person's totals, for all time or one year. Only numbers, months and the names
-- of people and countries leave it, never a title or a day. Null when they don't
-- share stats with the caller. Private viewings, and any from before the first
-- shared day, count towards nothing. `member` is for checking your own page as
-- someone who isn't a friend.
create function public.stubs_person_insights(person uuid, in_year integer default null, member boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  p public.stubs_profiles%rowtype;
  viewer integer;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select * into p from public.stubs_profiles where public_id = person and username is not null;
  viewer := case when p.user_id = uid and member then 1 else public.stubs_viewer_level(uid, p.user_id) end;
  if viewer < 1 or not public.stubs_may_see(p.sharing ->> 'stats', viewer) then return null; end if;
  return (
    with rows as materialized (
      select x.record_id, x.media_type as kind, x.watched_on, x.record_data as d, public.stubs_title_mark(public.stubs_shared_title(x.record_data)) as mark,
        case when x.media_type = 'tv' then public.stubs_season_numbers(x.record_data ->> 'seasons') end as seasons
      from public.stubs_records x where x.user_id = p.user_id and x.kind = 'viewing' and x.deleted_u is null
        and x.record_data -> 'priv' is distinct from 'true'::jsonb and (p.shared_from is null or x.watched_on >= p.shared_from)
    ), ticked as materialized (
      -- Episodes ticked one by one, and those of whole seasons whose length is known.
      select r.mark, s.key || '.' || n.v as ep from rows r cross join lateral jsonb_each(case when jsonb_typeof(r.d -> 'eps') = 'object' then r.d -> 'eps' else '{}' end) s
        cross join lateral jsonb_array_elements_text(case when jsonb_typeof(s.value) = 'array' then s.value else '[]' end) n (v) where r.kind = 'tv'
      union
      select r.mark, s.key || '.' || n from rows r cross join lateral jsonb_each_text(case when jsonb_typeof(r.d -> 'sn') = 'object' then r.d -> 'sn' else '{}' end) s
        cross join lateral generate_series(1, case when s.value ~ '^[0-9]{1,3}$' then s.value::integer else 0 end) n
        where r.kind = 'tv' and s.key ~ '^[0-9]{1,2}$' and case when s.key ~ '^[0-9]{1,2}$' then s.key::integer end = any (r.seasons)
    ), episodes as materialized (
      -- Each day an episode was watched. A date left on an episode that has since been unticked doesn't count.
      select distinct r.mark, e.key as ep, day.v as watched_on
      from rows r cross join lateral jsonb_each_text(case when jsonb_typeof(r.d -> 'epd') = 'object' then r.d -> 'epd' else '{}' end) e
        cross join lateral (select public.stubs_real_day(t) as v from regexp_split_to_table(e.value, ' ') t) day
      where r.kind = 'tv' and e.key ~ '^[0-9]{1,2}\.[0-9]{1,3}$' and day.v is not null and (p.shared_from is null or day.v >= p.shared_from)
        and (exists (select 1 from ticked t where t.mark = r.mark and t.ep = e.key)
          or (split_part(e.key, '.', 1)::integer = any (r.seasons) and not coalesce(r.d -> 'sn', '{}') ? split_part(e.key, '.', 1)))
    ), events as materialized (
      -- Logging a show on the day one of its episodes was watched is one evening, not two.
      select r.watched_on from rows r where r.watched_on is not null and not (r.kind = 'tv' and exists (select 1 from episodes e where e.mark = r.mark and e.watched_on = r.watched_on))
      union all select watched_on from episodes
    ), chosen as materialized (select * from events where in_year is null or extract(year from watched_on) = in_year),
    picked as materialized (select * from rows where in_year is null or extract(year from watched_on) = in_year),
    months as (select to_char(watched_on, 'YYYY-MM') as k, count(*) as n from chosen group by 1),
    runs as (select count(*) as n from (select d.day - (row_number() over (order by d.day))::integer as island from (select distinct watched_on as day from chosen) d) i group by island),
    names as (
      select f.field, left(n.v, 80) as name, count(distinct r.mark) as n from picked r
        cross join (values ('cast'), ('directors'), ('countries')) f (field)
        cross join lateral jsonb_array_elements_text(case when jsonb_typeof(r.d -> f.field) = 'array' then r.d -> f.field else '[]' end) n (v)
      where btrim(n.v) <> '' group by 1, 2
    ), ranked as (select *, row_number() over (partition by field order by n desc, name) as at from names)
    select jsonb_build_object(
      'years', (select coalesce(jsonb_agg(y order by y desc), '[]') from (select distinct extract(year from watched_on)::integer as y from events) q),
      'films', (select count(distinct mark) from picked where kind = 'film'),
      'shows', (select count(distinct mark) from picked where kind = 'tv'
        and coalesce(nullif(d ->> 'status', ''), case when d -> 'ongoing' = 'true'::jsonb then 'watching' else 'completed' end) = 'completed'),
      -- A year, or a first shared day, can only count episodes that have a date.
      'episodes', (select count(*) from (select mark, ep from episodes where in_year is null or extract(year from watched_on) = in_year
        union select mark, ep from ticked where in_year is null and p.shared_from is null) q),
      'minutes', (select coalesce(sum(case when d ->> 'runtime' ~ '^[0-9]{1,4}$' then (d ->> 'runtime')::integer end), 0) from picked where kind = 'film' and watched_on is not null),
      'streak', (select coalesce(max(n), 0) from runs),
      'busiest', (select jsonb_build_object('month', k, 'n', n) from months order by n desc, k desc limit 1),
      'series', case when in_year is null then (select coalesce(jsonb_agg(jsonb_build_object('k', k, 'n', n) order by k), '[]') from (select left(k, 4) as k, sum(n) as n from months group by 1) q)
        else (select jsonb_agg(jsonb_build_object('k', m.k, 'n', coalesce(months.n, 0)) order by m.k) from (select lpad(in_year::text, 4, '0') || '-' || lpad(g::text, 2, '0') as k from generate_series(1, 12) g) m left join months using (k)) end,
      'actors', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n) order by at), '[]') from ranked where field = 'cast' and at <= 5),
      'directors', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n) order by at), '[]') from ranked where field = 'directors' and at <= 5),
      'places', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n) order by at), '[]') from ranked where field = 'countries' and at <= 5),
      'countries', (select count(*) from names where field = 'countries'),
      'decades', (select coalesce(jsonb_agg(jsonb_build_object('k', k, 'n', n) order by k), '[]') from (select (d ->> 'year')::integer / 10 * 10 as k, count(distinct mark) as n
        from picked where case when d ->> 'year' ~ '^(18|19|20)[0-9]{2}$' then true else false end group by 1) q)));
end
$$;

revoke all on function public.stubs_season_numbers(text), public.stubs_real_day(text), public.stubs_person_insights(uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.stubs_person_insights(uuid, integer, boolean) to authenticated;

commit;
