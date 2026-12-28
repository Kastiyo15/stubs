-- CLD-1 layout only. After running the CLD-2A migration, use cld2a_isolation.sql instead.
-- Run in SQL Editor as project administrator AFTER migration; rolls back all
-- synthetic rows, roles and claim settings. Never substitutes real account IDs.
begin;
insert into auth.users (id) values
  ('a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1'),
  ('b2b2b2b2-b2b2-4b2b-82b2-b2b2b2b2b2b2');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1', true);
select set_config('request.jwt.claims', '{"sub":"a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1","role":"authenticated"}', true);
insert into public.stubs_profiles (user_id,display_name) values (auth.uid(),'Account A');
insert into public.stubs_titles (user_id,title_key,media_type) values (auth.uid(),'only-A','tv');
insert into public.stubs_records (user_id,record_id,title_key,kind) values (auth.uid(),'record','only-A','viewing');
insert into public.stubs_tv_progress (user_id,record_id) values (auth.uid(),'record');
insert into public.stubs_lists (user_id,list_id,kind) values (auth.uid(),'list','custom');
insert into public.stubs_list_items (user_id,list_id,item_id,title_key) values (auth.uid(),'list','item','only-A');
insert into public.stubs_preferences (user_id) values (auth.uid());
insert into public.stubs_tombstones (user_id,domain,entity_id,deleted_at) values (auth.uid(),'record','removed',now());
update public.stubs_profiles set display_name = 'Updated A';
do $$ begin
  if not exists (select 1 from public.stubs_profiles where display_name='Updated A') then raise exception 'own update failed'; end if;
end $$;

-- B must not see, change, delete, insert as or link to A.
select set_config('request.jwt.claim.sub', 'b2b2b2b2-b2b2-4b2b-82b2-b2b2b2b2b2b2', true);
select set_config('request.jwt.claims', '{"sub":"b2b2b2b2-b2b2-4b2b-82b2-b2b2b2b2b2b2","role":"authenticated"}', true);
do $test$
declare tbl text; n int;
begin
  foreach tbl in array array['stubs_profiles','stubs_titles','stubs_records','stubs_tv_progress','stubs_lists','stubs_list_items','stubs_preferences','stubs_tombstones'] loop
    execute format('select count(*) from public.%I where user_id = %L',tbl,'a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1') into n;
    if n <> 0 then raise exception 'cross-account read: %',tbl; end if;
    execute format('update public.%I set user_id = user_id where user_id = %L',tbl,'a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1');
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'cross-account update: %',tbl; end if;
    execute format('delete from public.%I where user_id = %L',tbl,'a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1');
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'cross-account delete: %',tbl; end if;
  end loop;
  begin
    insert into public.stubs_titles (user_id,title_key,media_type) values ('a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1','spoof','movie');
    raise exception 'cross-account insert succeeded';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.stubs_records (user_id,record_id,title_key,kind) values (auth.uid(),'foreign','only-A','viewing');
    raise exception 'cross-account foreign key succeeded';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.stubs_list_items (user_id,list_id,item_id,title_key) values (auth.uid(),'list','foreign','only-A');
    raise exception 'cross-account list foreign key succeeded';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.stubs_tv_progress (user_id,record_id) values (auth.uid(),'record');
    raise exception 'cross-account progress foreign key succeeded';
  exception when foreign_key_violation then null; end;
end
$test$;
insert into public.stubs_profiles(user_id,display_name) values (auth.uid(),'Account B');
insert into public.stubs_titles(user_id,title_key,media_type) values (auth.uid(),'only-B','movie');
do $$ begin
  begin
    update public.stubs_titles set user_id='a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1' where title_key='only-B';
    raise exception 'ownership transfer succeeded';
  exception when insufficient_privilege then null; end;
end $$;
delete from public.stubs_titles where title_key='only-B';
do $$ begin
  if exists (select 1 from public.stubs_titles where title_key='only-B') then raise exception 'own delete failed'; end if;
end $$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $test$
declare tbl text;
begin
  foreach tbl in array array['stubs_profiles','stubs_titles','stubs_records','stubs_tv_progress','stubs_lists','stubs_list_items','stubs_preferences','stubs_tombstones'] loop
    begin
      execute format('select 1 from public.%I limit 1',tbl);
      raise exception 'anonymous read succeeded: %',tbl;
    exception when insufficient_privilege then null; end;
  end loop;
end
$test$;
reset role;
-- Account deletion must remove all dependent data.
delete from auth.users where id='a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1';
do $test$
declare tbl text; n int;
begin
  foreach tbl in array array['stubs_profiles','stubs_titles','stubs_records','stubs_tv_progress','stubs_lists','stubs_list_items','stubs_preferences','stubs_tombstones'] loop
    execute format('select count(*) from public.%I where user_id = %L',tbl,'a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1') into n;
    if n <> 0 then raise exception 'account deletion left rows: %',tbl; end if;
  end loop;
end
$test$;
rollback;
