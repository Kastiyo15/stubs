-- Run in the SQL Editor AFTER all four migrations. Creates two made-up accounts
-- inside a transaction, deletes one the way the app does, and rolls everything
-- back. Success = "Success. No rows returned" with no error.
begin;
insert into auth.users (id, email) values
  ('a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1', 'isolation.a@example.com'),
  ('b2b2b2b2-b2b2-4b2b-82b2-b2b2b2b2b2b2', 'isolation.b@example.com');
insert into public.stubs_invites (email) values ('isolation.a@example.com'), ('isolation.b@example.com');
insert into public.stubs_records (user_id, record_id, record_data) values
  ('a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1', 'e1', '{"id":"e1","title":"A"}'),
  ('b2b2b2b2-b2b2-4b2b-82b2-b2b2b2b2b2b2', 'e1', '{"id":"e1","title":"B"}');
do $test$
declare
  uid text := 'a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1';
  moment bigint := extract(epoch from now())::bigint;
  attempt jsonb;
begin
  perform set_config('request.jwt.claim.sub', uid, true);
  -- Refused: no password sign-in, an old one, and another kind of sign-in.
  foreach attempt in array array[
    jsonb_build_object('sub', uid),
    jsonb_build_object('sub', uid, 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', moment - 3600))),
    jsonb_build_object('sub', uid, 'amr', jsonb_build_array(jsonb_build_object('method', 'recovery', 'timestamp', moment)))
  ] loop
    perform set_config('request.jwt.claims', (attempt || '{"role":"authenticated"}')::text, true);
    set local role authenticated;
    begin
      perform public.stubs_delete_account();
      raise exception 'deleted without a recent password';
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated',
    'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', moment)))::text, true);
  set local role authenticated;
  perform public.stubs_delete_account();
  reset role;
  if exists (select 1 from auth.users where id::text = uid) or exists (select 1 from public.stubs_records where user_id::text = uid)
    or exists (select 1 from public.stubs_sync_state where user_id::text = uid) or exists (select 1 from public.stubs_invites where email = 'isolation.a@example.com') then
    raise exception 'deletion left something behind'; end if;
  if (select count(*) from public.stubs_records where user_id = 'b2b2b2b2-b2b2-4b2b-82b2-b2b2b2b2b2b2') <> 1
    or not exists (select 1 from public.stubs_invites where email = 'isolation.b@example.com') then
    raise exception 'another account was affected'; end if;
end
$test$;
set local role anon;
do $test$ begin
  perform public.stubs_delete_account();
  raise exception 'anonymous call succeeded';
exception when insufficient_privilege then null; end $test$;
rollback;
