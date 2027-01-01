-- BADGE-2: badges friends can see. Run once, after 202612280016_pro2.sql.
-- It adds two columns to profiles and a "Badges" choice that starts as Only me,
-- so nothing is shared until someone chooses it. No library entry is changed.
begin;

-- Badges are worked out by their owner's app, because franchise lists live there.
-- Only earned ones are kept here, and only while they are shared.
alter table public.stubs_profiles
  add column badges jsonb not null default '[]' check (jsonb_typeof(badges) = 'array'),
  -- Up to six to show first, by milestone ("films") or badge ("triple").
  add column badge_picks jsonb not null default '[]' check (jsonb_typeof(badge_picks) = 'array');

-- As before, with the Badges choice and badge_picks added.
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
      if (item.k in ('favourites', 'activity', 'reviews', 'watchlist', 'badges') and item.v in ('me', 'friends', 'everyone')) is not true then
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

-- Saves the caller's earned badges. `choices` is what they were worked out for:
-- { level, from, lists }. False, and nothing saved, when those have since changed,
-- so a device that is behind can't share something its owner has just hidden.
create function public.stubs_save_badges(earned jsonb, choices jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  p public.stubs_profiles%rowtype;
  item record;
  kept jsonb := '[]';
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if earned is null or jsonb_typeof(earned) <> 'array' or octet_length(earned::text) > 200000 or jsonb_array_length(earned) > 400 then
    raise exception 'stubs_badges_invalid' using errcode = '22023'; end if;
  select * into p from public.stubs_profiles where user_id = uid and username is not null for update;
  if not found or coalesce(p.sharing ->> 'badges', 'me') not in ('friends', 'everyone') or p.sharing ->> 'badges' is distinct from choices ->> 'level'
    or to_char(p.shared_from, 'YYYY-MM-DD') is distinct from choices ->> 'from' or p.lists is distinct from choices -> 'lists' then return false; end if;
  -- Built field by field, so nothing else can be stored or passed on.
  for item in select value as v from jsonb_array_elements(earned) loop
    if (char_length(item.v ->> 'id') between 1 and 600 and char_length(item.v ->> 'n') between 1 and 8 and char_length(item.v ->> 'name') between 1 and 80
      and item.v ->> 'look' in ('film', 'tv', 'gold', 'pink', 'pale') and char_length(coalesce(item.v ->> 'family', '')) <= 20
      and char_length(coalesce(item.v ->> 'say', '')) <= 160 and coalesce(item.v ->> 'date', '') ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2})?$') is not true then
      raise exception 'stubs_badges_invalid' using errcode = '22023'; end if;
    kept := kept || jsonb_build_object('id', item.v ->> 'id', 'family', coalesce(item.v ->> 'family', ''), 'n', item.v ->> 'n', 'name', item.v ->> 'name',
      'look', item.v ->> 'look', 'say', coalesce(item.v ->> 'say', ''),
      -- A day before the first shared one is never given away.
      'date', case when p.shared_from is not null and item.v ->> 'date' < to_char(p.shared_from, 'YYYY-MM-DD') then '' else coalesce(item.v ->> 'date', '') end);
  end loop;
  update public.stubs_profiles set badges = kept where user_id = uid;
  return true;
end
$$;

-- As before, with badges for the people who may see them.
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

revoke all on function public.stubs_save_badges(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.stubs_save_badges(jsonb, jsonb) to authenticated;

commit;
