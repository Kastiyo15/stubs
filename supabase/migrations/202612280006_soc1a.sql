-- SOC-1A: profiles and privacy choices. Run once, after 202612280005_cld3c.sql.
-- Nothing becomes visible to anyone else: this batch has no way to read another
-- person's profile or library. No diary row is changed or deleted.
begin;

/* ---------- the profile ---------- */
-- Accounts can already read their own row here and nobody else's, and can't write
-- to it. A row with a username is a profile.
alter table public.stubs_profiles
  add column username text check (username ~ '^[a-z0-9_]{3,20}$'),
  add column bio text not null default '' check (char_length(bio) <= 300),
  -- A small picture kept with the profile. Only a JPEG, never a link.
  add column photo text check (char_length(photo) <= 60000 and photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'),
  -- [{"kind":"film"|"tv","tmdb":number}] Titles come from the library when shown.
  add column favourites jsonb not null default '[]' check (jsonb_typeof(favourites) = 'array'),
  -- Who sees what: "me", "friends" or "everyone". Anything missing means "me".
  add column sharing jsonb not null default '{}' check (jsonb_typeof(sharing) = 'object'),
  -- The same for single lists: {"list id": "friends"}.
  add column lists jsonb not null default '{}' check (jsonb_typeof(lists) = 'object'),
  -- When set, viewings dated before this day (or not dated) are not shared.
  add column shared_from date,
  add column findable boolean not null default true,
  add column created_at timestamptz not null default now();
create unique index stubs_profiles_username on public.stubs_profiles (username);

-- Saves only the parts that are sent, so two devices changing different settings
-- don't undo each other. Takes no account ID: a caller can only change their own.
create function public.stubs_save_profile(changes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  p public.stubs_profiles%rowtype;
  item record;
  bad text;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if changes is null or jsonb_typeof(changes) <> 'object' or octet_length(changes::text) > 200000 then
    raise exception 'stubs_profile_invalid' using errcode = '22023'; end if;
  select string_agg(k, ', ') into bad from jsonb_object_keys(changes) k
    where k not in ('username', 'name', 'bio', 'photo', 'favourites', 'sharing', 'lists', 'shared_from', 'findable');
  if bad is not null then raise exception 'stubs_profile_invalid: %', bad using errcode = '22023'; end if;

  insert into public.stubs_profiles (user_id) values (uid) on conflict (user_id) do nothing;
  select * into p from public.stubs_profiles where user_id = uid for update;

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
      if (item.k in ('favourites', 'activity', 'reviews', 'watchlist') and item.v in ('me', 'friends', 'everyone')) is not true then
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

  begin
    update public.stubs_profiles set username = p.username, display_name = p.display_name, bio = p.bio, photo = p.photo,
      favourites = p.favourites, sharing = p.sharing, lists = p.lists, shared_from = p.shared_from, findable = p.findable, updated_at = now()
      where user_id = uid returning * into p;
  exception when unique_violation then raise exception 'stubs_username_taken' using errcode = '23505'; end;
  return to_jsonb(p) - 'user_id';
end
$$;

-- Removes the profile and every sharing choice. The library is not touched.
create function public.stubs_delete_profile() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  delete from public.stubs_profiles where user_id = auth.uid();
end
$$;

/* ---------- what other people would see ---------- */
-- Everything shared goes through these, so there is one place to check. They are
-- not callable from the app. Later batches add the functions that work out how
-- two people are connected and then call stubs_shared_view.

-- Seen by: 1 = anyone signed in, 2 = a friend. Unknown settings share nothing.
create function public.stubs_may_see(setting text, viewer integer) returns boolean
language sql immutable set search_path = '' as $$
  select case setting when 'everyone' then viewer >= 1 when 'friends' then viewer >= 2 else false end is true
$$;

-- The only details of a title that ever leave a library. Built field by field, so
-- notes, reflections, tags and anything added later stay private.
create function public.stubs_shared_title(d jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'title', left(coalesce(d ->> 'title', ''), 300),
    'kind', case when d ->> 'kind' = 'tv' then 'tv' else 'film' end,
    'year', case when d ->> 'year' ~ '^(18|19|20)[0-9]{2}$' then (d ->> 'year')::integer end,
    'tmdb', case when d ->> 'tmdb' ~ '^[1-9][0-9]{0,14}$' then (d ->> 'tmdb')::bigint end,
    'po', case when d ->> 'po' ~ '^/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)$' then left(d ->> 'po', 200) end)
$$;

create function public.stubs_shared_view(owner uuid, viewer integer) returns jsonb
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
    with seen as (
      select x.record_id, x.watched_on, x.record_data as d,
        case when x.record_data ->> 'rating' ~ '^[0-5](\.[0-9]{1,2})?$' then nullif((x.record_data ->> 'rating')::numeric, 0) end as rating,
        coalesce(x.media_type || '#' || x.tmdb_id, x.media_type || '|' || lower(btrim(x.record_data ->> 'title')) || '|' || coalesce(x.record_data ->> 'year', '')) as title
      from public.stubs_records x
      where x.user_id = owner and x.kind = 'viewing' and x.deleted_u is null
        and x.record_data -> 'priv' is distinct from 'true'::jsonb
        and (p.shared_from is null or x.watched_on >= p.shared_from)
    ), latest as (
      select * from seen where watched_on is not null order by watched_on desc, record_id limit 30
    )
    select result || jsonb_build_object(
      'watched', (select count(distinct title) from seen),
      'rated', (select count(*) from seen where rating is not null),
      'activity', (select coalesce(jsonb_agg(public.stubs_shared_title(l.d) || jsonb_build_object('watched', l.watched_on, 'rating', l.rating)
          || case when with_reviews and btrim(coalesce(l.d ->> 'review', '')) <> '' then jsonb_build_object('review', left(l.d ->> 'review', 10000)) else '{}' end
        order by l.watched_on desc, l.record_id), '[]') from latest l))
    into result;
    if with_reviews then
      result := result || jsonb_build_object('reviewed', (select count(*) from public.stubs_records x
        where x.user_id = owner and x.kind = 'viewing' and x.deleted_u is null and x.record_data -> 'priv' is distinct from 'true'::jsonb
          and (p.shared_from is null or x.watched_on >= p.shared_from) and btrim(coalesce(x.record_data ->> 'review', '')) <> ''));
    end if;
  end if;

  if public.stubs_may_see(p.sharing ->> 'watchlist', viewer) then
    result := result || (
      select jsonb_build_object('watchlist', coalesce(jsonb_agg(public.stubs_shared_title(w.record_data) order by w.at) filter (where w.at <= 60), '[]'), 'saved', count(*))
      from (select x.record_data, row_number() over (order by lower(x.record_data ->> 'title'), x.record_id) as at from public.stubs_records x
        where x.user_id = owner and x.kind = 'watchlist' and x.deleted_u is null and x.record_data -> 'priv' is distinct from 'true'::jsonb) w);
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

-- "View as": the caller's own profile, exactly as a friend or anyone else signed
-- in would receive it. Takes no account ID.
create function public.stubs_preview_profile(friend boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  return public.stubs_shared_view(auth.uid(), case when friend then 2 else 1 end);
end
$$;

revoke all on function public.stubs_save_profile(jsonb), public.stubs_delete_profile(), public.stubs_preview_profile(boolean),
  public.stubs_may_see(text, integer), public.stubs_shared_title(jsonb), public.stubs_shared_view(uuid, integer) from public, anon, authenticated;
grant execute on function public.stubs_save_profile(jsonb), public.stubs_delete_profile(), public.stubs_preview_profile(boolean) to authenticated;

commit;
