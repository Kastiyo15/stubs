-- CLD-2A: make the CLD-1 tables safe for synchronised diaries.
-- Run once, after 202612280001_cld1.sql. Everything happens in one transaction:
-- if any check fails, nothing changes. No diary data is uploaded by this file.
begin;

-- CLD-1 never uploaded diaries, so these tables should be empty. Stop rather
-- than reinterpret rows that someone put there by another route.
do $guard$
declare
  tbl text;
  used boolean;
begin
  foreach tbl in array array['stubs_titles', 'stubs_records', 'stubs_tv_progress', 'stubs_lists',
    'stubs_list_items', 'stubs_preferences', 'stubs_tombstones'] loop
    execute format('select exists (select 1 from public.%I)', tbl) into used;
    if used then raise exception 'CLD-2A stopped: public.% already contains data. Nothing was changed.', tbl; end if;
  end loop;
end
$guard$;

-- One counter per account. Clients can read it but never set it.
create table public.stubs_sync_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  rev bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.stubs_sync_state enable row level security;
revoke all on table public.stubs_sync_state from public, anon, authenticated;
grant select on table public.stubs_sync_state to authenticated;
create policy own_select on public.stubs_sync_state for select to authenticated using ((select auth.uid()) = user_id);

-- A record now holds one complete diary entry. It no longer hangs off a title
-- row, so title changes can neither delete a viewing nor be blocked by one.
-- The searchable columns are always derived from the entry itself.
alter table public.stubs_records
  drop constraint stubs_records_user_id_title_key_fkey,
  drop constraint stubs_records_check,
  drop column title_key,
  add column media_type text check (media_type in ('film', 'tv')),
  add column tmdb_id bigint,
  add column rev bigint not null default 0,
  add column deleted_u bigint,
  add constraint stubs_records_size check (octet_length(record_data::text) <= 1048576);
alter table public.stubs_records alter column kind drop not null;
create index stubs_records_rev_idx on public.stubs_records (user_id, rev);
create index stubs_records_tmdb_idx on public.stubs_records (user_id, media_type, tmdb_id);

-- A list keeps its ordered items inside list_data, exactly as the app saves it.
alter table public.stubs_lists
  add column rev bigint not null default 0,
  add column deleted_u bigint,
  add constraint stubs_lists_size check (octet_length(list_data::text) <= 4194304);
alter table public.stubs_lists alter column kind drop not null;
create index stubs_lists_rev_idx on public.stubs_lists (user_id, rev);

alter table public.stubs_preferences
  add column rev bigint not null default 0,
  add constraint stubs_preferences_size check (octet_length(preference_data::text) <= 1048576);

-- Reserved tables: match the app's own media names.
alter table public.stubs_titles drop constraint stubs_titles_media_type_check;
alter table public.stubs_titles add constraint stubs_titles_media_type_check check (media_type in ('film', 'tv'));

-- The server decides order and time. The counter row stays locked until commit,
-- so a device can never see revision 8 while revision 7 is still being saved.
create function public.stubs_assign_rev() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.stubs_sync_state as s (user_id, rev) values (new.user_id, 1)
    on conflict (user_id) do update set rev = s.rev + 1, updated_at = now()
    returning s.rev into new.rev;
  new.updated_at := now();
  return new;
end
$$;
revoke all on function public.stubs_assign_rev() from public, anon, authenticated;

create function public.stubs_describe_record() returns trigger
language plpgsql set search_path = '' as $$
declare
  d jsonb := new.record_data;
begin
  new.kind := null; new.media_type := null; new.tmdb_id := null; new.watched_on := null;
  if new.deleted_u is not null then new.record_data := '{}'; return new; end if;
  new.kind := case when d -> 'wl' = 'true'::jsonb then 'watchlist' else 'viewing' end;
  new.media_type := case when d ->> 'kind' = 'tv' then 'tv' else 'film' end;
  if d ->> 'tmdb' ~ '^[1-9][0-9]{0,14}$' then new.tmdb_id := (d ->> 'tmdb')::bigint; end if;
  if d ->> 'watched' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    begin new.watched_on := (d ->> 'watched')::date;
    exception when others then null; end;
  end if;
  return new;
end
$$;
create function public.stubs_describe_list() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.deleted_u is not null then new.list_data := '{}'; new.kind := null;
  else new.kind := case when jsonb_typeof(new.list_data -> 'rule') = 'object' then 'smart' else 'custom' end;
  end if;
  return new;
end
$$;
revoke all on function public.stubs_describe_record() from public, anon, authenticated;
revoke all on function public.stubs_describe_list() from public, anon, authenticated;

create trigger a_describe before insert or update on public.stubs_records for each row execute function public.stubs_describe_record();
create trigger b_rev before insert or update on public.stubs_records for each row execute function public.stubs_assign_rev();
create trigger a_describe before insert or update on public.stubs_lists for each row execute function public.stubs_describe_list();
create trigger b_rev before insert or update on public.stubs_lists for each row execute function public.stubs_assign_rev();
create trigger b_rev before insert or update on public.stubs_preferences for each row execute function public.stubs_assign_rev();

-- Deletions are recorded, never silent: another device must be able to see them.
-- Deleting the account itself still removes every row.
revoke delete on table public.stubs_records, public.stubs_lists, public.stubs_preferences from authenticated;

-- Save a batch. Each change names the revision it was based on; a row that has
-- moved on is reported as a conflict and left alone. Repeating a batch whose
-- reply was lost is recognised and does nothing. Runs with the caller's own
-- permissions, so Row Level Security still applies to every row.
-- change: {"c":"entries"|"lists", "id":text, "base":number, "data":object}
--      or {"c":..., "id":text, "base":number, "deleted":milliseconds}
create function public.stubs_push(changes jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  item jsonb;
  tbl text; key_col text; data_col text;
  want jsonb; gone bigint;
  cur_rev bigint; cur_data jsonb; cur_gone bigint;
  found_row boolean;
  results jsonb := '[]';
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if changes is null or jsonb_typeof(changes) <> 'array' or jsonb_array_length(changes) > 200 then
    raise exception 'Expected up to 200 changes' using errcode = '22023';
  end if;
  -- One batch at a time per account, so two devices cannot both pass the check.
  perform pg_advisory_xact_lock(hashtextextended('stubs:' || uid::text, 0));
  for item in select value from jsonb_array_elements(changes) loop
    case item ->> 'c'
      when 'entries' then tbl := 'stubs_records'; key_col := 'record_id'; data_col := 'record_data';
      when 'lists' then tbl := 'stubs_lists'; key_col := 'list_id'; data_col := 'list_data';
      else raise exception 'Unknown collection' using errcode = '22023';
    end case;
    want := item -> 'data';
    gone := (item ->> 'deleted')::bigint;
    if (gone is null) = (want is null) or
       (want is not null and (jsonb_typeof(want) <> 'object' or want ->> 'id' is distinct from item ->> 'id')) then
      raise exception 'Invalid change' using errcode = '22023';
    end if;
    execute format('select rev, %I, deleted_u from public.%I where user_id = $1 and %I = $2', data_col, tbl, key_col)
      into cur_rev, cur_data, cur_gone using uid, item ->> 'id';
    found_row := cur_rev is not null;
    if found_row and cur_gone is not distinct from gone and (gone is not null or cur_data = want) then
      null; -- already saved
    elsif found_row and cur_rev <> coalesce((item ->> 'base')::bigint, 0) then
      results := results || jsonb_build_object('c', item -> 'c', 'id', item -> 'id', 'ok', false, 'rev', cur_rev);
      continue;
    elsif found_row then
      execute format('update public.%I set %I = $1, deleted_u = $2 where user_id = $3 and %I = $4 returning rev', tbl, data_col, key_col)
        into cur_rev using coalesce(want, '{}'), gone, uid, item ->> 'id';
    else
      execute format('insert into public.%I (user_id, %I, %I, deleted_u) values ($1, $2, $3, $4) returning rev', tbl, key_col, data_col)
        into cur_rev using uid, item ->> 'id', coalesce(want, '{}'), gone;
    end if;
    results := results || jsonb_build_object('c', item -> 'c', 'id', item -> 'id', 'ok', true, 'rev', cur_rev);
  end loop;
  return results;
end
$$;
revoke all on function public.stubs_push(jsonb) from public, anon;
grant execute on function public.stubs_push(jsonb) to authenticated;

commit;
