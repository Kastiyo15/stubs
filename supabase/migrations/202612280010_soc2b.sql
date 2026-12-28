-- SOC-2B: recommend a title to a friend. Run once, after 202612280009_soc2a.sql.
-- It adds one table and changes no diary entry.
begin;

create table public.stubs_recommendations (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references auth.users (id) on delete cascade,
  receiver uuid not null references auth.users (id) on delete cascade,
  media text not null check (media in ('film', 'tv')),
  tmdb bigint not null check (tmdb > 0),
  -- Only what stubs_shared_title keeps: title, kind, year, TMDB number and poster.
  title_data jsonb not null,
  note text not null default '' check (char_length(note) <= 280),
  created_at timestamptz not null default now(),
  -- Set when it is added or dismissed. The sender is never told, and the row stays
  -- so that the same title can't be sent again and again.
  answered_at timestamptz,
  unique (sender, receiver, media, tmdb),
  check (sender <> receiver)
);
create index stubs_recommendations_receiver on public.stubs_recommendations (receiver, created_at desc);

-- Only the functions below may touch it. No policies means no access.
alter table public.stubs_recommendations enable row level security;
revoke all on public.stubs_recommendations from public, anon, authenticated;

-- Removing a friend, blocking or removing a profile also removes what the two sent.
create function public.stubs_friendship_ended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.stubs_recommendations where (sender = old.low and receiver = old.high) or (sender = old.high and receiver = old.low);
  return null;
end
$$;
create trigger stubs_friendship_ended after delete on public.stubs_friends for each row execute function public.stubs_friendship_ended();

/* ---------- called by the app, always as the person signed in ---------- */
-- Sends one title to up to 20 friends, or to nobody if any of them isn't a friend.
-- Someone it was already sent to is skipped, so repeating a lost request is safe.
create function public.stubs_recommend(people uuid[], title jsonb, note text default '') returns integer
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  clean jsonb := public.stubs_shared_title(title);
  words text := btrim(coalesce(note, ''));
  person uuid;
  other uuid;
  sent integer := 0;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if clean ->> 'tmdb' is null or btrim(clean ->> 'title') = '' then raise exception 'stubs_title_invalid' using errcode = '22023'; end if;
  if char_length(words) > 280 then raise exception 'stubs_note_long' using errcode = '22023'; end if;
  if coalesce(cardinality(people), 0) not between 1 and 20 then raise exception 'stubs_action_invalid' using errcode = '22023'; end if;
  -- One at a time for each sender, so the limits can't be passed by sending twice at once.
  perform pg_advisory_xact_lock(hashtextextended('stubs-recommend:' || uid, 0));
  foreach person in array people loop
    select user_id into other from public.stubs_profiles where public_id = person and username is not null;
    if other is null or other = uid or public.stubs_viewer_level(uid, other) <> 2 then raise exception 'stubs_person_missing' using errcode = 'P0002'; end if;
    -- Waits for, and then respects, an unfriend or block happening at the same moment.
    perform 1 from public.stubs_friends where low = least(uid, other) and high = greatest(uid, other) and accepted_at is not null for share;
    if not found then raise exception 'stubs_person_missing' using errcode = 'P0002'; end if;
    continue when exists (select 1 from public.stubs_recommendations r where r.sender = uid and r.receiver = other and r.media = clean ->> 'kind' and r.tmdb = (clean ->> 'tmdb')::bigint);
    perform public.stubs_social_allowance(uid, 'recommend', 86400, 50);
    insert into public.stubs_recommendations (sender, receiver, media, tmdb, title_data, note)
      values (uid, other, clean ->> 'kind', (clean ->> 'tmdb')::bigint, clean, words);
    sent := sent + 1;
  end loop;
  return sent;
end
$$;

-- Friends this title was already sent to, or null when the caller has no friends.
create function public.stubs_recommended_to(media text, title bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(p.public_id) filter (where r.id is not null), '[]')
    from public.stubs_friends f join public.stubs_profiles p on p.user_id = case when f.low = uid then f.high else f.low end
    left join public.stubs_recommendations r on r.sender = uid and r.receiver = p.user_id and r.media = stubs_recommended_to.media and r.tmdb = stubs_recommended_to.title
    where uid in (f.low, f.high) and f.accepted_at is not null and p.username is not null having count(*) > 0);
end
$$;

-- What friends recommended and hasn't been answered, newest first. For the account
-- download, `whole` adds answered ones and what the caller sent.
create function public.stubs_my_recommendations(known jsonb default '{}', whole boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  return jsonb_build_object('received', (
      select coalesce(jsonb_agg(r.title_data || jsonb_build_object('id', r.id, 'note', r.note, 'sent', r.created_at::date, 'person', public.stubs_person(p, known)) order by r.created_at desc, r.id), '[]')
      from public.stubs_recommendations r join public.stubs_profiles p on p.user_id = r.sender
      where r.receiver = uid and (whole or r.answered_at is null) and p.username is not null and public.stubs_viewer_level(uid, r.sender) = 2))
    || case when whole then jsonb_build_object('sent', (
      select coalesce(jsonb_agg(r.title_data || jsonb_build_object('note', r.note, 'sent', r.created_at::date, 'person', public.stubs_person(p, known)) order by r.created_at desc, r.id), '[]')
      from public.stubs_recommendations r join public.stubs_profiles p on p.user_id = r.receiver where r.sender = uid and p.username is not null)) else '{}' end;
end
$$;

-- Added or dismissed: either way it leaves the caller's page.
create function public.stubs_answer_recommendation(recommendation uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  update public.stubs_recommendations set answered_at = now() where id = recommendation and receiver = auth.uid() and answered_at is null;
end
$$;

-- The number on the menu now counts recommendations as well as friend requests.
create or replace function public.stubs_request_count() returns integer
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.stubs_friends f join public.stubs_profiles p on p.user_id = f.asked_by
      where auth.uid() in (f.low, f.high) and f.asked_by <> auth.uid() and f.accepted_at is null and p.username is not null)::integer
    + (select count(*) from public.stubs_recommendations r join public.stubs_profiles p on p.user_id = r.sender
      where r.receiver = auth.uid() and r.answered_at is null and p.username is not null and public.stubs_viewer_level(auth.uid(), r.sender) = 2)::integer
$$;

revoke all on function public.stubs_friendship_ended(), public.stubs_recommend(uuid[], jsonb, text), public.stubs_recommended_to(text, bigint),
  public.stubs_my_recommendations(jsonb, boolean), public.stubs_answer_recommendation(uuid) from public, anon, authenticated;
grant execute on function public.stubs_recommend(uuid[], jsonb, text), public.stubs_recommended_to(text, bigint),
  public.stubs_my_recommendations(jsonb, boolean), public.stubs_answer_recommendation(uuid) to authenticated;

commit;
