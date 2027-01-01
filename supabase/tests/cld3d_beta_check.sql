-- Run in the SQL Editor AFTER all the migrations, before inviting friends. It
-- works with or without CLD-3C (shared film lookups), SOC-1A (profiles),
-- SOC-1B (friends), SOC-1C (activity), SOC-2A (compare), SOC-2B
-- (recommendations), SOC-2C (shared watchlists), SOC-2D (likes and comments) and
-- SOC-2E (challenges) and PRO-1 and PRO-2 (the new profile and Friends pages),
-- and checks those too.
-- Checks that accounts can't read or change each other's data. It creates two
-- made-up accounts, tries every route between them and undoes it all, so your
-- own data is never touched. Success = every row in the result says PASS.
create or replace function pg_temp.stubs_beta_check() returns table (result text, checked text)
language plpgsql as $check$
declare
  a constant text := 'a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1';
  b constant text := 'b2b2b2b2-b2b2-4b2b-82b2-b2b2b2b2b2b2';
  tables text[]; hidden text[]; tbl text; attempt text; n bigint; bad text; before text; after text; reply jsonb; ida uuid; idb uuid; late text; got text; both_ text; pair jsonb; sent text; shared text; grp uuid; talk text; race text; game constant uuid := 'd5d5d5d5-d5d5-4d5d-85d5-d5d5d5d5d5d5'; note1 constant uuid := 'c4c4c4c4-c4c4-4c4c-84c4-c4c4c4c4c4c4';
  nothing text := '[][][]';
  shown integer := 3;
  activity text := 'select (public.stubs_friend_feed() -> ''items'')::text || public.stubs_title_friends(''film'', 949)::text || public.stubs_person_more($1, ''activity'', null)::text';
  done text[] := '{}';
  snapshot constant text := 'select md5(coalesce(string_agg(x, ''|'' order by x), '''')) from (
    select to_jsonb(t)::text x from public.stubs_records t where user_id::text = %1$L union all
    select to_jsonb(t)::text from public.stubs_lists t where user_id::text = %1$L union all
    select to_jsonb(t)::text from public.stubs_preferences t where user_id::text = %1$L union all
    select to_jsonb(t)::text from public.stubs_profiles t where user_id::text = %1$L union all
    select to_jsonb(t)::text from public.stubs_sync_state t where user_id::text = %1$L) s';
begin
  -- With PRO-1, the profile charts and lists have to keep the same promises.
  if to_regprocedure('public.stubs_person_titles(uuid, text, jsonb, integer)') is not null then
    nothing := '[][][][][]'; shown := 5;
    activity := activity || ' || (public.stubs_person_titles($1, ''diary'') -> ''rows'')::text || (public.stubs_person_titles($1, ''titles'') -> ''rows'')::text || coalesce(public.stubs_person_stats($1)::text, '''')';
  end if;
  -- With PRO-2, so does the new Friends page.
  if to_regprocedure('public.stubs_friends_activity(jsonb, jsonb, jsonb)') is not null then
    nothing := nothing || '[]'; shown := shown + 1;
    activity := activity || ' || (public.stubs_friends_activity() -> ''items'')::text';
  end if;
  select array_agg(c.relname::text order by c.relname) into tables from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname like 'stubs\_%' and c.relname not in ('stubs_invites', 'stubs_friends', 'stubs_blocks', 'stubs_social_usage', 'stubs_recommendations', 'stubs_group_lists', 'stubs_group_members', 'stubs_group_items', 'stubs_review_likes', 'stubs_review_comments', 'stubs_review_closed', 'stubs_challenges', 'stubs_challenge_members') and c.relname not like 'stubs\_film\_%';
  -- Nobody using the app may touch these at all, not even their own rows.
  select array_agg(c.relname::text order by c.relname) into hidden from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and (c.relname in ('stubs_invites', 'stubs_friends', 'stubs_blocks', 'stubs_social_usage', 'stubs_recommendations', 'stubs_group_lists', 'stubs_group_members', 'stubs_group_items', 'stubs_review_likes', 'stubs_review_comments', 'stubs_review_closed', 'stubs_challenges', 'stubs_challenge_members') or c.relname like 'stubs\_film\_%');
  if coalesce(array_length(tables, 1), 0) < 9 then raise exception 'Run the four migration files first.'; end if;

  /* ---------- how the tables and functions are set up ---------- */
  select string_agg(c.relname, ', ') into bad from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname like 'stubs\_%' and not c.relrowsecurity;
  done := done || (coalesce('FAIL ' || bad, 'PASS') || '~Every Stubs table has row security on');
  select string_agg(p.tablename || '.' || p.policyname, ', ') into bad from pg_policies p
    where p.schemaname = 'public' and p.tablename like 'stubs\_%' and p.tablename <> 'stubs_invites'
      and (p.roles <> '{authenticated}' or coalesce(p.qual, p.with_check) !~ 'uid\(\).*= user_id' or coalesce(p.with_check, p.qual) !~ 'uid\(\).*= user_id');
  done := done || (coalesce('FAIL ' || bad, 'PASS') || '~Every rule limits people to their own rows');
  select string_agg(p.proname, ', ') into bad from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'stubs\_%'
      and (has_function_privilege('anon', p.oid, 'execute')
        or (has_function_privilege('authenticated', p.oid, 'execute') and p.proname not in ('stubs_push', 'stubs_delete_account', 'stubs_film_ask', 'stubs_save_profile', 'stubs_save_badges', 'stubs_save_level', 'stubs_friends_levels', 'stubs_delete_profile', 'stubs_preview_profile',
          'stubs_find_people', 'stubs_my_people', 'stubs_request_count', 'stubs_view_person', 'stubs_connect',
          'stubs_friend_feed', 'stubs_title_friends', 'stubs_person_more', 'stubs_compare', 'stubs_person_stats', 'stubs_person_insights', 'stubs_person_titles', 'stubs_friends_activity', 'stubs_friends_glance',
          'stubs_recommend', 'stubs_recommended_to', 'stubs_my_recommendations', 'stubs_answer_recommendation',
          'stubs_my_group_lists', 'stubs_group_list', 'stubs_group_save', 'stubs_group_act', 'stubs_group_item',
          'stubs_review_marks', 'stubs_review_thread', 'stubs_review_act', 'stubs_review_comment', 'stubs_review_uncomment', 'stubs_review_news', 'stubs_my_remarks',
          'stubs_my_challenges', 'stubs_challenge', 'stubs_challenge_save', 'stubs_challenge_act'))
        or (p.prosecdef and not coalesce(array_to_string(p.proconfig, ',') like '%search_path=%', false)));
  done := done || (coalesce('FAIL ' || bad, 'PASS') || '~Only saving, film lookups, profiles, friends and account deletion can be called, and only when signed in');

  /* ---------- two made-up accounts, undone at the end ---------- */
  begin
    insert into auth.users (id, email) values (a::uuid, 'check.a@example.com'), (b::uuid, 'check.b@example.com');
    insert into public.stubs_invites (email) values ('check.a@example.com');
    insert into public.stubs_profiles (user_id, display_name) values (a::uuid, 'A');
    insert into public.stubs_titles (user_id, title_key, media_type) values (a::uuid, 'k', 'film');
    insert into public.stubs_tombstones (user_id, domain, entity_id, deleted_at) values (a::uuid, 'record', 'gone', now());
    perform set_config('request.jwt.claim.sub', a, true), set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
    set local role authenticated;
    reply := public.stubs_push('[{"c":"entries","id":"e1","base":0,"data":{"id":"e1","title":"Heat","review":"private"}},{"c":"lists","id":"l1","base":0,"data":{"id":"l1","name":"Private","items":[]}}]');
    insert into public.stubs_preferences (user_id, preference_data) values (a::uuid, '{"version":1}');
    select count(*) into n from public.stubs_records;
    done := done || (case when reply #>> '{0,ok}' = 'true' and reply #>> '{1,ok}' = 'true' and n = 1 then 'PASS' else 'FAIL ' || reply::text end || '~An account can save and read its own library');
    reset role;
    insert into public.stubs_tv_progress (user_id, record_id) values (a::uuid, 'e1');
    insert into public.stubs_list_items (user_id, list_id, item_id, title_key) values (a::uuid, 'l1', 'i1', 'k');
    -- With SOC-1B, a friends-only library opens for a friend and nobody else.
    if to_regprocedure('public.stubs_connect(uuid, text)') is not null then
      bad := null;
      set local role authenticated;
      ida := (public.stubs_save_profile('{"username":"check_a_1a1a","name":"A","sharing":{"activity":"friends","reviews":"friends"}}') ->> 'public_id')::uuid;
      perform set_config('request.jwt.claim.sub', b, true);
      idb := (public.stubs_save_profile('{"username":"check_b_2b2b","name":"B"}') ->> 'public_id')::uuid;
      if public.stubs_view_person(ida) ? 'activity' then bad := 'a stranger saw it'; end if;
      -- With SOC-1C, the same goes for the activity feed and each title's page.
      if to_regprocedure('public.stubs_friend_feed(jsonb, jsonb)') is not null then
        perform set_config('request.jwt.claim.sub', a, true);
        perform public.stubs_push(jsonb_build_array(jsonb_build_object('c', 'entries', 'id', 'e2', 'base', 0, 'data', jsonb_build_object('id', 'e2', 'title', 'Heat', 'kind', 'film', 'tmdb', 949, 'watched', current_date, 'review', 'shown', 'note', 'hush'))));
        perform set_config('request.jwt.claim.sub', b, true);
        execute activity into got using ida;
        if got <> nothing then late := 'a stranger saw it'; end if;
        -- With SOC-2A, comparing shows nothing that the profile wouldn't.
        if to_regprocedure('public.stubs_compare(uuid, integer)') is not null then
          perform public.stubs_push(jsonb_build_array(jsonb_build_object('c', 'entries', 'id', 'e3', 'base', 0, 'data', jsonb_build_object('id', 'e3', 'title', 'Heat', 'kind', 'film', 'tmdb', 949, 'rating', 4))));
          if public.stubs_compare(ida) ? 'seen' then both_ := 'a stranger saw it'; end if;
        end if;
      end if;
      perform public.stubs_connect(ida, 'ask');
      begin
        perform public.stubs_connect(ida, 'accept');
        bad := concat_ws(', ', bad, 'someone accepted their own request');
      exception when no_data_found then null; end;
      -- With SOC-2B, only friends can send each other a title.
      if to_regprocedure('public.stubs_recommend(uuid[], jsonb, text)') is not null then
        begin
          perform public.stubs_recommend(array[ida], '{"title":"Heat","kind":"film","tmdb":949}', 'hush');
          sent := 'a request was enough to send';
        exception when no_data_found then null; end;
      end if;
      -- With SOC-2D, only friends can read, like or comment on a review.
      if to_regprocedure('public.stubs_review_thread(uuid, text, jsonb)') is not null then
        if public.stubs_review_thread(ida, 'e2') is not null or public.stubs_review_marks(jsonb_build_array(jsonb_build_object('person', ida, 'id', 'e2'))) <> '[]' then talk := 'a request was enough to read'; end if;
        begin
          perform public.stubs_review_comment(ida, 'e2', 'hush', note1);
          talk := concat_ws(', ', talk, 'a request was enough to comment');
        exception when no_data_found then null; end;
      end if;
      if public.stubs_view_person(ida) ? 'activity' then bad := concat_ws(', ', bad, 'a request was enough'); end if;
      if to_regprocedure('public.stubs_friend_feed(jsonb, jsonb)') is not null then
        execute activity into got using ida;
        if got <> nothing then late := concat_ws(', ', late, 'a request was enough'); end if;
      end if;
      perform set_config('request.jwt.claim.sub', a, true);
      perform public.stubs_connect(idb, 'accept');
      perform set_config('request.jwt.claim.sub', b, true);
      if not public.stubs_view_person(ida) ? 'activity' then bad := concat_ws(', ', bad, 'a friend saw nothing'); end if;
      if to_regprocedure('public.stubs_friend_feed(jsonb, jsonb)') is not null then
        execute activity into got using ida;
        if (select count(*) from regexp_matches(got, 'shown', 'g')) <> shown then late := concat_ws(', ', late, 'a friend saw nothing'); end if;
        if to_regprocedure('public.stubs_compare(uuid, integer)') is not null then
          pair := public.stubs_compare(ida);
          if pair ->> 'seen' is distinct from '1' then both_ := concat_ws(', ', both_, 'a friend saw nothing'); end if;
          if pair::text like '%hush%' or pair ? 'watchlist' then both_ := concat_ws(', ', both_, 'something private was shared'); end if;
        end if;
        if to_regprocedure('public.stubs_recommend(uuid[], jsonb, text)') is not null then
          perform public.stubs_recommend(array[ida], '{"title":"Heat","kind":"film","tmdb":949}', 'hush');
          if public.stubs_my_recommendations()::text like '%hush%' then sent := concat_ws(', ', sent, 'it reached the wrong person'); end if;
          perform set_config('request.jwt.claim.sub', a, true);
          if public.stubs_my_recommendations()::text not like '%hush%' then sent := concat_ws(', ', sent, 'it never arrived'); end if;
          perform set_config('request.jwt.claim.sub', b, true);
        end if;
        if to_regprocedure('public.stubs_group_item(uuid, jsonb, boolean)') is not null then
          perform set_config('request.jwt.claim.sub', a, true);
          grp := public.stubs_group_save(null, 'Check');
          perform public.stubs_group_item(grp, '{"title":"Heat","kind":"film","tmdb":949}', true);
          perform set_config('request.jwt.claim.sub', b, true);
          if public.stubs_group_list(grp) is not null then shared := 'an uninvited friend saw it'; end if;
          perform set_config('request.jwt.claim.sub', a, true);
          perform public.stubs_group_act(grp, 'invite', idb);
          perform set_config('request.jwt.claim.sub', b, true);
          begin
            perform public.stubs_group_item(grp, '{"title":"Ronin","kind":"film","tmdb":8195}', true);
            shared := concat_ws(', ', shared, 'an invitation was enough to edit');
          exception when no_data_found then null; end;
          perform public.stubs_group_act(grp, 'join');
          perform public.stubs_group_item(grp, '{"title":"Ronin","kind":"film","tmdb":8195}', true);
          if jsonb_array_length(public.stubs_group_list(grp) -> 'items') is distinct from 2 then shared := concat_ws(', ', shared, 'a member could not edit'); end if;
        end if;
        if to_regprocedure('public.stubs_review_thread(uuid, text, jsonb)') is not null then
          perform public.stubs_review_comment(ida, 'e2', 'hush', gen_random_uuid());
          perform public.stubs_review_act(ida, 'e2', 'like');
          begin
            perform public.stubs_review_act(ida, 'e2', 'off');
            talk := concat_ws(', ', talk, 'a friend turned comments off');
          exception when no_data_found then null; end;
          perform set_config('request.jwt.claim.sub', a, true);
          if public.stubs_review_thread(null, 'e2') ->> 'comments' not like '%hush%' or public.stubs_review_news() = '[]' then talk := concat_ws(', ', talk, 'a comment never arrived'); end if;
          perform public.stubs_review_act(null, 'e2', 'off');
          perform set_config('request.jwt.claim.sub', b, true);
          begin
            perform public.stubs_review_comment(ida, 'e2', 'hush', gen_random_uuid());
            talk := concat_ws(', ', talk, 'comments stayed open');
          exception when invalid_parameter_value then null; end;
          perform set_config('request.jwt.claim.sub', a, true);
          perform public.stubs_review_act(null, 'e2', 'on');
          perform set_config('request.jwt.claim.sub', b, true);
        end if;
        -- With SOC-2E, a challenge shows how many titles count, and only to people who joined.
        if to_regprocedure('public.stubs_challenge_act(uuid, text, uuid)') is not null then
          perform set_config('request.jwt.claim.sub', a, true);
          perform public.stubs_challenge_save(game, 'Check', jsonb_build_object('goal', 5, 'first', current_date - 1, 'last', current_date + 1));
          perform set_config('request.jwt.claim.sub', b, true);
          if public.stubs_challenge(game) is not null then race := 'an uninvited friend saw it'; end if;
          perform set_config('request.jwt.claim.sub', a, true);
          perform public.stubs_challenge_act(game, 'invite', idb);
          perform set_config('request.jwt.claim.sub', b, true);
          if public.stubs_challenge(game) is not null then race := concat_ws(', ', race, 'an invitation was enough'); end if;
          perform public.stubs_challenge_act(game, 'join');
          if public.stubs_challenge(game) ->> 'total' is distinct from '1' then race := concat_ws(', ', race, 'the count was wrong'); end if;
          if public.stubs_challenge(game)::text ~ 'Heat|hush|shown' then race := concat_ws(', ', race, 'someone else''s titles were shown'); end if;
        end if;
        if got like '%hush%' then late := concat_ws(', ', late, 'a private note was shared'); end if;
      end if;
      perform set_config('request.jwt.claim.sub', a, true);
      perform public.stubs_connect(idb, 'block');
      perform set_config('request.jwt.claim.sub', b, true);
      if public.stubs_view_person(ida) is not null or public.stubs_find_people('check_a_1a1a') <> '[]' then bad := concat_ws(', ', bad, 'a blocked person saw it'); end if;
      if to_regprocedure('public.stubs_challenge_act(uuid, text, uuid)') is not null then
        if public.stubs_challenge(game) is not null then race := concat_ws(', ', race, 'a blocked person kept it'); end if;
      end if;
      if to_regprocedure('public.stubs_review_thread(uuid, text, jsonb)') is not null then
        if public.stubs_review_thread(ida, 'e2') is not null then talk := concat_ws(', ', talk, 'a blocked person could read'); end if;
        perform set_config('request.jwt.claim.sub', a, true);
        if public.stubs_review_thread(null, 'e2') ->> 'comments' <> '[]' or public.stubs_review_thread(null, 'e2') ->> 'likes' <> '[]' then talk := concat_ws(', ', talk, 'a block left something behind'); end if;
        perform set_config('request.jwt.claim.sub', b, true);
      end if;
      if to_regprocedure('public.stubs_group_item(uuid, jsonb, boolean)') is not null then
        if public.stubs_group_list(grp) is not null then shared := concat_ws(', ', shared, 'a blocked person kept it'); end if;
      end if;
      if to_regprocedure('public.stubs_recommend(uuid[], jsonb, text)') is not null then
        begin
          perform public.stubs_recommend(array[ida], '{"title":"Ronin","kind":"film","tmdb":8195}');
          sent := concat_ws(', ', sent, 'a blocked person could send');
        exception when no_data_found then null; end;
        perform set_config('request.jwt.claim.sub', a, true);
        if public.stubs_my_recommendations()::text like '%hush%' then sent := concat_ws(', ', sent, 'a block kept it'); end if;
        perform set_config('request.jwt.claim.sub', b, true);
      end if;
      if to_regprocedure('public.stubs_friend_feed(jsonb, jsonb)') is not null then
        execute activity into got using ida;
        if got <> nothing then late := concat_ws(', ', late, 'a blocked person saw it'); end if;
        if to_regprocedure('public.stubs_compare(uuid, integer)') is not null then
          if public.stubs_compare(ida) is not null then both_ := concat_ws(', ', both_, 'a blocked person saw it'); end if;
        end if;
      end if;
      perform public.stubs_delete_profile();
      perform set_config('request.jwt.claim.sub', a, true);
      reset role;
      done := done || (coalesce('FAIL ' || bad, 'PASS') || '~Friends-only details open for a friend, and not for a stranger, a request or someone blocked');
      if to_regprocedure('public.stubs_friend_feed(jsonb, jsonb)') is not null then
        delete from public.stubs_records where user_id = a::uuid and record_id = 'e2';
        done := done || (coalesce('FAIL ' || late, 'PASS') || '~Recent activity and reviews reach friends only, without private notes');
        if to_regprocedure('public.stubs_compare(uuid, integer)') is not null then
          delete from public.stubs_records where user_id = b::uuid;
          delete from public.stubs_sync_state where user_id = b::uuid;
          done := done || (coalesce('FAIL ' || both_, 'PASS') || '~Comparing libraries shows a friend only what is shared with them');
        end if;
        if to_regprocedure('public.stubs_recommend(uuid[], jsonb, text)') is not null then
          done := done || (coalesce('FAIL ' || sent, 'PASS') || '~Recommendations pass between friends only, and a block removes them');
        end if;
        if to_regprocedure('public.stubs_group_item(uuid, jsonb, boolean)') is not null then
          delete from public.stubs_group_lists where id = grp;
          done := done || (coalesce('FAIL ' || shared, 'PASS') || '~A shared watchlist opens only for people who joined it, and a block ends that');
        end if;
        if to_regprocedure('public.stubs_review_thread(uuid, text, jsonb)') is not null then
          done := done || (coalesce('FAIL ' || talk, 'PASS') || '~Likes and comments are for friends who can see the review, and a block removes them');
        end if;
        if to_regprocedure('public.stubs_challenge_act(uuid, text, uuid)') is not null then
          delete from public.stubs_challenges where id = game;
          done := done || (coalesce('FAIL ' || race, 'PASS') || '~A challenge shares how many titles count, never which, and only with people who joined');
        end if;
      end if;
    end if;
    -- With SOC-1A, the first account also has a profile that shares everything.
    if to_regprocedure('public.stubs_save_profile(jsonb)') is not null then
      set local role authenticated;
      perform public.stubs_save_profile('{"username":"check_a_1a1a","name":"A","sharing":{"activity":"everyone","reviews":"everyone","watchlist":"everyone","favourites":"everyone"},"lists":{"l1":"everyone"}}');
      reset role;
    end if;
    execute format(snapshot, a) into before;

    perform set_config('request.jwt.claim.sub', b, true), set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
    set local role authenticated;
    bad := null;
    foreach tbl in array tables loop
      execute format('select count(*) from public.%I', tbl) into n;
      if n <> 0 then bad := concat_ws(', ', bad, tbl); end if;
    end loop;
    done := done || (coalesce('FAIL ' || bad, 'PASS') || '~Another account sees none of its rows, in any table');

    -- Each attempt must be refused or change nothing.
    bad := null;
    foreach tbl in array tables loop
      foreach attempt in array array[
        format('update public.%I set user_id = user_id where user_id::text = %L', tbl, a),
        format('delete from public.%I where user_id::text = %L', tbl, a),
        format('insert into public.%I (user_id) values (%L)', tbl, a)] loop
        begin
          execute attempt;
          get diagnostics n = row_count;
          if n <> 0 then bad := concat_ws(', ', bad, split_part(attempt, ' ', 1) || ' ' || tbl); end if;
        exception
          when insufficient_privilege then null;
          -- Any other error means the attempt got past the permission checks.
          when others then bad := concat_ws(', ', bad, split_part(attempt, ' ', 1) || ' ' || tbl);
        end;
      end loop;
    end loop;
    done := done || (coalesce('FAIL ' || bad, 'PASS') || '~Another account can''t change, delete or add to its rows');

    reply := public.stubs_push('[{"c":"entries","id":"e1","base":1,"data":{"id":"e1","title":"Changed"}},{"c":"lists","id":"l1","base":2,"deleted":1}]');
    bad := null;
    begin
      update public.stubs_records set user_id = a::uuid, record_id = 'planted' where user_id::text = b;
      bad := 'a row was handed over';
    exception when insufficient_privilege then null; end;
    begin
      update public.stubs_sync_state set rev = 0, bytes = 0;
      bad := concat_ws(', ', bad, 'the counters were changed');
    exception when insufficient_privilege then null; end;
    begin
      perform public.stubs_delete_account();
      bad := concat_ws(', ', bad, 'an account was deleted without a password');
    exception when insufficient_privilege then null; end;
    foreach tbl in array hidden loop
      foreach attempt in array array[format('select 1 from public.%I', tbl), format('delete from public.%I', tbl), format('insert into public.%I default values', tbl)] loop
        begin
          execute attempt;
          bad := concat_ws(', ', bad, split_part(attempt, ' ', 1) || ' ' || tbl);
        exception
          when insufficient_privilege then null;
          when others then bad := concat_ws(', ', bad, split_part(attempt, ' ', 1) || ' ' || tbl);
        end;
      end loop;
    end loop;
    done := done || (coalesce('FAIL ' || bad, 'PASS') || '~Rows can''t be handed over, limits can''t be reset, invitations, lookup records and friendships stay hidden');

    -- Someone else's profile can't be read, taken over or removed.
    if to_regprocedure('public.stubs_save_profile(jsonb)') is not null then
      bad := null;
      if public.stubs_preview_profile(true) is not null then bad := 'a profile was shown'; end if;
      begin
        perform public.stubs_save_profile('{"username":"check_a_1a1a","name":"B"}');
        bad := concat_ws(', ', bad, 'a username was taken twice');
      exception when unique_violation then null; end;
      perform public.stubs_save_profile('{"username":"check_b_2b2b","name":"B","lists":{"l1":"everyone"}}');
      if public.stubs_preview_profile(true)::text ~ 'Heat|private|check_a' then bad := concat_ws(', ', bad, 'a library was shown'); end if;
      perform public.stubs_delete_profile();
      done := done || (coalesce('FAIL ' || bad, 'PASS') || '~Another account can''t see, copy or remove its profile, even one shared with everyone');
    end if;

    -- Deleting account B, with a fresh password, must not touch account A.
    perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated', 'amr',
      jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint)))::text, true);
    perform public.stubs_delete_account();
    reset role;
    execute format(snapshot, a) into after;
    select count(*) into n from auth.users where id::text in (a, b);
    done := done || (case when before = after and n = 1 then 'PASS' else 'FAIL' end || '~After all that, the first account is exactly as it was');

    perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
    set local role anon;
    bad := null;
    foreach attempt in array (select array_agg(format('select 1 from public.%I', t)) from unnest(tables || hidden) t)
      || array['select public.stubs_push(''[]'')', 'select public.stubs_delete_account()']
      || case when to_regprocedure('public.stubs_film_ask(text)') is null then '{}'::text[] else array['select public.stubs_film_ask(''/movie/1'')'] end
      || case when to_regprocedure('public.stubs_save_profile(jsonb)') is null then '{}'::text[] else array['select public.stubs_save_profile(''{}'')', 'select public.stubs_preview_profile(true)', 'select public.stubs_delete_profile()'] end
      || case when to_regprocedure('public.stubs_connect(uuid, text)') is null then '{}'::text[] else array['select public.stubs_find_people(''check'')', 'select public.stubs_my_people()', 'select public.stubs_request_count()', 'select public.stubs_view_person(null)', 'select public.stubs_connect(null, ''ask'')'] end
      || case when to_regprocedure('public.stubs_person_stats(uuid, boolean)') is null then '{}'::text[] else array['select public.stubs_person_stats(null)', 'select public.stubs_person_titles(null, ''diary'')'] end
      || case when to_regprocedure('public.stubs_friends_glance()') is null then '{}'::text[] else array['select public.stubs_friends_activity()', 'select public.stubs_friends_glance()'] end
      || case when to_regprocedure('public.stubs_friend_feed(jsonb, jsonb)') is null then '{}'::text[] else array['select public.stubs_friend_feed()', 'select public.stubs_title_friends(''film'', 1)', 'select public.stubs_person_more(null, ''activity'', null)'] end
      || case when to_regprocedure('public.stubs_compare(uuid, integer)') is null then '{}'::text[] else array['select public.stubs_compare(null)'] end
      || case when to_regprocedure('public.stubs_recommend(uuid[], jsonb, text)') is null then '{}'::text[] else array['select public.stubs_recommend(null, null)', 'select public.stubs_recommended_to(null, null)', 'select public.stubs_my_recommendations()', 'select public.stubs_answer_recommendation(null)'] end
      || case when to_regprocedure('public.stubs_group_item(uuid, jsonb, boolean)') is null then '{}'::text[] else array['select public.stubs_my_group_lists()', 'select public.stubs_group_list(null)', 'select public.stubs_group_save(null, ''x'')', 'select public.stubs_group_act(null, ''join'')', 'select public.stubs_group_item(null, ''{}'', true)'] end
      || case when to_regprocedure('public.stubs_review_thread(uuid, text, jsonb)') is null then '{}'::text[] else array['select public.stubs_review_marks(''[]'')', 'select public.stubs_review_thread(null, ''x'')', 'select public.stubs_review_act(null, ''x'', ''like'')', 'select public.stubs_review_comment(null, ''x'', ''x'', null)', 'select public.stubs_review_uncomment(null)', 'select public.stubs_review_news()', 'select public.stubs_my_remarks()'] end
      || case when to_regprocedure('public.stubs_challenge_act(uuid, text, uuid)') is null then '{}'::text[] else array['select public.stubs_my_challenges()', 'select public.stubs_challenge(null)', 'select public.stubs_challenge_save(null, ''x'')', 'select public.stubs_challenge_act(null, ''join'')'] end loop
      begin
        execute attempt;
        bad := concat_ws(', ', bad, attempt);
      exception when insufficient_privilege then null; end;
    end loop;
    reset role;
    done := done || (coalesce('FAIL ' || bad, 'PASS') || '~Someone who isn''t signed in can''t read or save anything');
    done := done || (case when public.stubs_check_invite('{"user":{"email":"Check.A@example.com"}}') = '{}'
      and public.stubs_check_invite('{"user":{"email":"check.stranger@example.com"}}') #>> '{error,http_code}' = '403'
      then 'PASS' else 'FAIL' end || '~The invitation check accepts invited addresses only');
    raise exception 'undo' using errcode = 'P0U0U';
  exception when sqlstate 'P0U0U' then null; end;

  select count(*) into n from auth.users where id::text in (a, b);
  done := done || (case when n = 0 then 'PASS' else 'FAIL' end || '~The made-up accounts are gone again');
  return query select split_part(d, '~', 1), split_part(d, '~', 2) from unnest(done) d;
end
$check$;
select * from pg_temp.stubs_beta_check();
