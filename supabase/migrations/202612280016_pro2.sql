-- PRO-2: what the new Friends page shows. Run once, after 202612280015_pro1.sql.
-- It adds no tables and changes no saved data. Everything in it follows each
-- friend's sharing settings, and viewings marked private stay out of all of it.
-- Friends who can see your activity now also see which seasons a viewing covers.
begin;

-- Friends' viewings from the last year, newest first and 30 at a time.
-- pick: kind ("film" or "tv"), reviews (true) and person (one friend).
create function public.stubs_friends_activity(after jsonb default null, pick jsonb default '{}', known jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  -- A date in the future is a slip, and would sit at the top for good.
  from_day date := least((after ->> 'watched')::date, current_date + 2);
  from_person uuid := (after ->> 'person')::uuid;
  only_kind text := case when pick ->> 'kind' in ('film', 'tv') then pick ->> 'kind' end;
  only_reviews boolean := coalesce(pick -> 'reviews' = 'true'::jsonb, false);
  only_person uuid := (pick ->> 'person')::uuid;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  return (
    with rows as (
      select p, v.record_id, v.watched_on, public.stubs_viewing_json(v.record_id, v.watched_on, v.d, v.rating, v.review) as j
      from public.stubs_friends f join public.stubs_profiles p on p.user_id = case when f.low = uid then f.high else f.low end
      -- This only narrows down which entries to ask for. What may be seen of them is
      -- still decided below, in the same place as everywhere else.
      cross join lateral (select case when only_kind is null and not only_reviews then null else array(select x.record_id from public.stubs_records x
        where x.user_id = p.user_id and x.kind = 'viewing' and x.deleted_u is null and x.watched_on > current_date - 366
          and (only_kind is null or x.media_type = only_kind) and (not only_reviews or btrim(coalesce(x.record_data ->> 'review', '')) <> '')) end as ids) n
      cross join lateral public.stubs_shared_viewings(p.user_id, 2, below => coalesce(from_day, current_date + 2),
        tie => case when p.public_id > from_person then '' when p.public_id = from_person then after ->> 'id' end, most => 30, entries => n.ids) v
      where uid in (f.low, f.high) and f.accepted_at is not null and public.stubs_viewer_level(uid, p.user_id) = 2
        and v.watched_on > current_date - 366 and (only_person is null or p.public_id = only_person) and (not only_reviews or v.review is not null)
      order by v.watched_on desc, p.public_id, v.record_id limit 30
    )
    select jsonb_build_object(
      'items', coalesce(jsonb_agg(r.j || jsonb_build_object('person', (r.p).public_id)
          || case when r.j ->> 'kind' = 'tv' and x.record_data ->> 'seasons' ~ '^S[0-9]' then jsonb_build_object('seasons', left(x.record_data ->> 'seasons', 60)) else '{}' end
        order by r.watched_on desc, (r.p).public_id, r.record_id), '[]'),
      'people', (select coalesce(jsonb_agg(public.stubs_person(o.p, known)), '[]') from (select distinct on ((x.p).public_id) x.p from rows x) o))
    from rows r left join public.stubs_records x on x.user_id = (r.p).user_id and x.record_id = r.record_id);
end
$$;

-- The small parts beside it, in one call:
-- friends: for each, the last title they watched and what a taste match needs.
-- both:    titles you and a friend have both rated, newest first.
-- loved:   titles friends gave 4.5 or more that you haven't watched.
-- events:  likes and comments on your reviews from the last 60 days.
create function public.stubs_friends_glance() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  return (
    with pals as materialized (
      select p.user_id, p.public_id from public.stubs_friends f join public.stubs_profiles p on p.user_id = case when f.low = uid then f.high else f.low end
      where uid in (f.low, f.high) and f.accepted_at is not null and public.stubs_viewer_level(uid, p.user_id) = 2
    ), logs as materialized (
      select p.public_id as pal, v.record_id, v.watched_on, v.d, v.rating, public.stubs_title_mark(v.d) as mark
      from pals p cross join lateral public.stubs_shared_viewings(p.user_id, 2) v
    ), theirs as materialized (
      -- One row for each title: the newest viewing that has a rating, or the newest.
      select distinct on (l.pal, l.mark) l.* from logs l order by l.pal, l.mark, l.rating is null, l.watched_on desc nulls last, l.record_id
    ), entries as (
      select x.record_id, x.watched_on, public.stubs_title_mark(public.stubs_shared_title(x.record_data)) as mark, x.tmdb_id is not null as linked,
        case when x.record_data ->> 'rating' ~ '^[0-5](\.[0-9]{1,2})?$' then nullif((x.record_data ->> 'rating')::numeric, 0) end as rating
      from public.stubs_records x where x.user_id = uid and x.kind = 'viewing' and x.deleted_u is null
    ), mine as materialized (
      select distinct on (e.mark) e.* from entries e order by e.mark, e.rating is null, e.watched_on desc nulls last, e.record_id
    ), shared as materialized (
      -- Linked titles only, so the match is the same number as on "You and" a friend.
      select t.*, m.rating as mine from theirs t join mine m on m.mark = t.mark where m.linked and m.rating is not null and t.rating is not null
    )
    select jsonb_build_object(
      'friends', (select coalesce(jsonb_agg(jsonb_build_object('id', p.public_id, 'last', n.d, 'rated', coalesce(s.rated, 0), 'gap', s.gap)), '[]') from pals p
        left join lateral (select l.d from logs l where l.pal = p.public_id and l.watched_on < current_date + 2 order by l.watched_on desc, l.record_id limit 1) n on true
        left join lateral (select count(*) as rated, round(avg(abs(x.mine - x.rating)), 2) as gap from shared x where x.pal = p.public_id) s on true),
      'both', (select coalesce(jsonb_agg(b.d || jsonb_build_object('person', b.pal, 'theirs', b.rating, 'mine', b.mine) order by b.watched_on desc, b.mark), '[]')
        from (select * from (select distinct on (x.mark) x.* from shared x where x.watched_on < current_date + 2 order by x.mark, x.watched_on desc, x.pal) y
          order by y.watched_on desc, y.mark limit 5) b),
      'loved', (select coalesce(jsonb_agg(b.d || jsonb_build_object('person', b.pal, 'rating', b.rating) order by b.rating desc, b.watched_on desc nulls last, b.mark), '[]')
        from (select * from (select distinct on (t.mark) t.* from theirs t where t.rating >= 4.5 and t.d ->> 'tmdb' is not null and not exists (select 1 from mine m where m.mark = t.mark)
            order by t.mark, t.rating desc, t.watched_on desc nulls last, t.pal) y
          order by y.rating desc, y.watched_on desc nulls last, y.mark limit 8) b),
      'events', (select coalesce(jsonb_agg(e.j order by e.at desc), '[]') from (
        with acts as materialized (
          select l.record_id, l.person, null::text as said, l.created_at, l.seen from public.stubs_review_likes l where l.owner = uid and l.created_at > now() - interval '60 days'
          union all
          select c.record_id, c.person, c.body, c.created_at, c.seen from public.stubs_review_comments c where c.owner = uid and c.person <> uid and c.created_at > now() - interval '60 days'
            and not exists (select 1 from public.stubs_review_closed o where o.owner = uid and o.record_id = c.record_id)
        )
        -- One for each person on each review, with the newest thing they said.
        select max(a.created_at) as at, v.d || jsonb_build_object('id', a.record_id, 'person', p.public_id, 'name', p.display_name, 'at', max(a.created_at),
          'liked', bool_or(a.said is null), 'said', left((array_agg(a.said order by a.created_at desc) filter (where a.said is not null))[1], 300), 'fresh', bool_or(not a.seen)) as j
        from acts a join public.stubs_profiles p on p.user_id = a.person
          join public.stubs_shared_viewings(uid, 2, entries => array(select distinct y.record_id from acts y)) v on v.record_id = a.record_id and v.review is not null
        where public.stubs_review_shows(uid, a.person)
        group by a.record_id, a.person, p.public_id, p.display_name, v.d
        order by 1 desc limit 30) e)));
end
$$;
revoke all on function public.stubs_friends_activity(jsonb, jsonb, jsonb), public.stubs_friends_glance() from public, anon, authenticated;
grant execute on function public.stubs_friends_activity(jsonb, jsonb, jsonb), public.stubs_friends_glance() to authenticated;

commit;
