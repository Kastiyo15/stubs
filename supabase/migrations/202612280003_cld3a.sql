-- CLD-3A: invitation list, a storage limit for each account, and no writing to
-- the tables Stubs doesn't use. Run once, after 202612280002_cld2a.sql. Everything
-- happens in one transaction. No diary row is changed or deleted.
begin;

/* ---------- invitations ---------- */
-- Managed by the project owner in the Table Editor. App users can't see it.
create table public.stubs_invites (
  email text primary key check (email ~ '^[^@[:space:]]+@[^@[:space:]]+$' and char_length(email) <= 320),
  note text check (char_length(note) <= 200),
  invited_at timestamptz not null default now()
);
alter table public.stubs_invites enable row level security;
revoke all on table public.stubs_invites from public, anon, authenticated;

-- Supabase Auth compares lower-case addresses, so store them that way.
create function public.stubs_clean_invite() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.email := lower(regexp_replace(new.email, '^[[:space:]]+|[[:space:]]+$', '', 'g'));
  return new;
end
$$;
revoke all on function public.stubs_clean_invite() from public, anon, authenticated;
create trigger a_clean before insert or update on public.stubs_invites for each row execute function public.stubs_clean_invite();

-- Does nothing until it is chosen as the "Before User Created" hook in the
-- dashboard. Supabase Auth then calls it before it creates an account or sends
-- an email. If it can't read the list, sign-up is refused, never allowed.
create function public.stubs_check_invite(event jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if exists (select 1 from public.stubs_invites where email = lower(event #>> '{user,email}')) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403,
    'message', 'This email address isn''t on the Stubs invitation list.'));
end
$$;
revoke all on function public.stubs_check_invite(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.stubs_check_invite(jsonb) to supabase_auth_admin;
grant select on table public.stubs_invites to supabase_auth_admin;
create policy auth_reads_invites on public.stubs_invites for select to supabase_auth_admin using (true);

/* ---------- account limits ---------- */
-- What each row counts for: its content, its ID and a fair share of overhead.
alter table public.stubs_records add column size integer not null
  generated always as (octet_length(record_data::text) + octet_length(record_id) + 400) stored;
alter table public.stubs_lists add column size integer not null
  generated always as (octet_length(list_data::text) + octet_length(list_id) + 400) stored;

-- Running totals sit beside the revision counter. Accounts can read them only.
alter table public.stubs_sync_state
  add column entries integer not null default 0,
  add column lists integer not null default 0,
  add column bytes bigint not null default 0;
update public.stubs_sync_state s set
  entries = (select count(*) from public.stubs_records r where r.user_id = s.user_id and r.deleted_u is null),
  lists = (select count(*) from public.stubs_lists l where l.user_id = s.user_id and l.deleted_u is null),
  bytes = (select coalesce(sum(r.size), 0) from public.stubs_records r where r.user_id = s.user_id)
        + (select coalesce(sum(l.size), 0) from public.stubs_lists l where l.user_id = s.user_id);

-- Runs once per statement, inside the same transaction, so a refused save leaves
-- nothing behind. Only growth is refused: an account at its limit can still make
-- entries smaller and delete them.
create function public.stubs_count_usage() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  is_list boolean := tg_table_name = 'stubs_lists';
  change record;
  total public.stubs_sync_state%rowtype;
begin
  if tg_op = 'DELETE' then
    update public.stubs_sync_state s set
      entries = s.entries - case when is_list then 0 else d.n end,
      lists = s.lists - case when is_list then d.n else 0 end,
      bytes = s.bytes - d.b
    from (select user_id, count(*) filter (where deleted_u is null) as n, sum(size) as b from old_rows group by user_id) d
    where s.user_id = d.user_id;
    return null;
  end if;
  for change in execute
    'select user_id, sum(n)::integer as n, sum(b)::bigint as b, bool_or(live) as live from (
       select user_id, count(*) filter (where deleted_u is null) as n, sum(size) as b, bool_or(deleted_u is null) as live from new_rows group by user_id'
    || case when tg_op = 'UPDATE' then
      ' union all select user_id, -count(*) filter (where deleted_u is null), -sum(size), false from old_rows group by user_id' else '' end
    || ') c group by user_id'
  loop
    update public.stubs_sync_state s set
      entries = s.entries + case when is_list then 0 else change.n end,
      lists = s.lists + case when is_list then change.n else 0 end,
      bytes = s.bytes + change.b
    where s.user_id = change.user_id returning s.* into total;
    if change.n > 0 and not is_list and total.entries > 20000 then
      raise exception 'stubs_limit_entries' using errcode = '54000'; end if;
    if change.n > 0 and is_list and total.lists > 2000 then
      raise exception 'stubs_limit_lists' using errcode = '54000'; end if;
    -- Recording a deletion takes a little room of its own, so it has some spare.
    if change.b > 0 and total.bytes > (52428800 + case when change.live then 0 else 5242880 end) then
      raise exception 'stubs_limit_size' using errcode = '54000'; end if;
  end loop;
  return null;
end
$$;
revoke all on function public.stubs_count_usage() from public, anon, authenticated;

create trigger c_usage_insert after insert on public.stubs_records referencing new table as new_rows for each statement execute function public.stubs_count_usage();
create trigger c_usage_update after update on public.stubs_records referencing old table as old_rows new table as new_rows for each statement execute function public.stubs_count_usage();
create trigger c_usage_delete after delete on public.stubs_records referencing old table as old_rows for each statement execute function public.stubs_count_usage();
create trigger c_usage_insert after insert on public.stubs_lists referencing new table as new_rows for each statement execute function public.stubs_count_usage();
create trigger c_usage_update after update on public.stubs_lists referencing old table as old_rows new table as new_rows for each statement execute function public.stubs_count_usage();
create trigger c_usage_delete after delete on public.stubs_lists referencing old table as old_rows for each statement execute function public.stubs_count_usage();

/* ---------- tables the app doesn't use ---------- */
-- They had no size limit. Reading stays, so exports remain complete.
revoke insert, update, delete on table public.stubs_profiles, public.stubs_titles, public.stubs_tv_progress,
  public.stubs_list_items, public.stubs_tombstones from authenticated;

commit;
