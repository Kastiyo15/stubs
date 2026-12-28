-- Run in the SQL Editor AFTER all three migrations. Uses two made-up accounts inside
-- a transaction and rolls everything back. Replaces cld2a_isolation.sql, which only
-- fits the CLD-2A layout. Success = "Success. No rows returned" with no error.
begin;
insert into auth.users (id) values
  ('a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1'),
  ('b2b2b2b2-b2b2-4b2b-82b2-b2b2b2b2b2b2');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1', true);
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1","role":"authenticated"}', true);
do $test$
declare r jsonb;
begin
  r := public.stubs_push('[{"c":"entries","id":"e1","base":0,"data":{"id":"e1","title":"Heat","kind":"film","tmdb":949,"watched":"2024-01-01","review":"mine"}},
    {"c":"lists","id":"l1","base":0,"data":{"id":"l1","name":"Crime","items":[]}}]');
  if r #>> '{0,ok}' <> 'true' or r #>> '{1,ok}' <> 'true' then raise exception 'own save failed: %', r; end if;
  if not exists (select 1 from public.stubs_records where record_id='e1' and media_type='film' and tmdb_id=949 and watched_on='2024-01-01') then
    raise exception 'record description failed'; end if;
  r := public.stubs_push('[{"c":"entries","id":"e1","base":0,"data":{"id":"e1","title":"Stale","kind":"film"}}]');
  if r #>> '{0,ok}' <> 'false' then raise exception 'stale edit was accepted'; end if;
  begin
    delete from public.stubs_records;
    raise exception 'silent delete succeeded';
  exception when insufficient_privilege then null; end;
  begin
    update public.stubs_sync_state set rev = 0;
    raise exception 'counter was writable';
  exception when insufficient_privilege then null; end;
end
$test$;
insert into public.stubs_preferences (user_id) values (auth.uid());
do $test$
declare tbl text;
begin
  -- Tables the app doesn't use can be read by their owner but not written.
  foreach tbl in array array['stubs_profiles','stubs_titles','stubs_tv_progress','stubs_list_items','stubs_tombstones'] loop
    begin
      execute format('insert into public.%I (user_id) values (auth.uid())', tbl);
      raise exception 'unused table was writable: %', tbl;
    exception when insufficient_privilege then null; end;
  end loop;
  begin
    perform 1 from public.stubs_invites;
    raise exception 'the invitation list was readable';
  exception when insufficient_privilege then null; end;
  begin
    perform public.stubs_check_invite('{"user":{"email":"a@example.com"}}');
    raise exception 'the invitation check was callable';
  exception when insufficient_privilege then null; end;
  if (select (entries, lists) from public.stubs_sync_state) is distinct from (1, 1) then
    raise exception 'usage was not counted'; end if;
  begin
    insert into public.stubs_lists (user_id, list_id) select auth.uid(), 'x' || g from generate_series(1, 2001) g;
    raise exception 'the list limit was not enforced';
  exception when program_limit_exceeded then null; end;
end
$test$;
reset role;
insert into public.stubs_profiles (user_id, display_name) values ('a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1', 'Account A');
insert into public.stubs_titles (user_id, title_key, media_type) values ('a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1', 'only-A', 'film');
insert into public.stubs_tv_progress (user_id, record_id) values ('a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1', 'e1');
insert into public.stubs_list_items (user_id, list_id, item_id, title_key) values ('a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1', 'l1', 'i1', 'only-A');
insert into public.stubs_tombstones (user_id, domain, entity_id, deleted_at) values ('a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1', 'record', 'gone', now());
insert into public.stubs_invites (email) values ('  Isolation.Test@Example.com ');
do $test$ begin
  if public.stubs_check_invite('{"user":{"email":"isolation.test@example.com"}}') <> '{}' then raise exception 'an invited address was refused'; end if;
  if public.stubs_check_invite('{"user":{"email":"isolation.stranger@example.com"}}') #>> '{error,http_code}' is distinct from '403' then raise exception 'an uninvited address was allowed'; end if;
  if public.stubs_check_invite('{}') #>> '{error,http_code}' is distinct from '403' then raise exception 'a missing address was allowed'; end if;
end $test$;
set local role authenticated;

select set_config('request.jwt.claim.sub', 'b2b2b2b2-b2b2-4b2b-82b2-b2b2b2b2b2b2', true);
select set_config('request.jwt.claims', '{"sub":"b2b2b2b2-b2b2-4b2b-82b2-b2b2b2b2b2b2","role":"authenticated"}', true);
do $test$
declare tbl text; n int; r jsonb; before bigint;
begin
  foreach tbl in array array['stubs_profiles','stubs_titles','stubs_records','stubs_tv_progress','stubs_lists','stubs_list_items','stubs_preferences','stubs_tombstones','stubs_sync_state'] loop
    execute format('select count(*) from public.%I', tbl) into n;
    if n <> 0 then raise exception 'cross-account read: %', tbl; end if;
  end loop;
  foreach tbl in array array['stubs_records','stubs_lists','stubs_preferences'] loop
    execute format('update public.%I set user_id = user_id', tbl);
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'cross-account update: %', tbl; end if;
  end loop;
  begin
    insert into public.stubs_records (user_id, record_id, record_data) values ('a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1', 'spoof', '{"id":"spoof"}');
    raise exception 'cross-account insert succeeded';
  exception when insufficient_privilege then null; end;
  -- The same entry ID in another account is a separate row, not a conflict.
  r := public.stubs_push('[{"c":"entries","id":"e1","base":0,"data":{"id":"e1","title":"B copy","kind":"tv"}}]');
  if r #>> '{0,ok}' <> 'true' then raise exception 'IDs collide between accounts'; end if;
end
$test$;
reset role;
do $test$ begin
  if (select record_data ->> 'review' from public.stubs_records where user_id='a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1' and record_id='e1') <> 'mine' then
    raise exception 'account A was changed'; end if;
end $test$;

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $test$
declare tbl text;
begin
  foreach tbl in array array['stubs_profiles','stubs_titles','stubs_records','stubs_tv_progress','stubs_lists','stubs_list_items','stubs_preferences','stubs_tombstones','stubs_sync_state','stubs_invites'] loop
    begin
      execute format('select 1 from public.%I limit 1', tbl);
      raise exception 'anonymous read succeeded: %', tbl;
    exception when insufficient_privilege then null; end;
  end loop;
  begin
    perform public.stubs_push('[]');
    raise exception 'anonymous save succeeded';
  exception when insufficient_privilege then null; end;
end
$test$;
reset role;
delete from auth.users where id = 'a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1';
do $test$
declare tbl text; n int;
begin
  foreach tbl in array array['stubs_profiles','stubs_titles','stubs_records','stubs_tv_progress','stubs_lists','stubs_list_items','stubs_preferences','stubs_tombstones','stubs_sync_state'] loop
    execute format('select count(*) from public.%I where user_id = %L', tbl, 'a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1') into n;
    if n <> 0 then raise exception 'account deletion left rows: %', tbl; end if;
  end loop;
end
$test$;
rollback;
