-- CLD-1: private, account-scoped foundation. No migration/upload of local diaries.
-- Run once on your own Supabase project; the transaction fails closed on conflicts.
begin;

create table public.stubs_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 100),
  updated_at timestamptz not null default now()
);

-- Title metadata is initially private per account (including unlinked titles).
-- Stable text keys/record IDs support existing Stubs IDs and non-TMDB entries.
create table public.stubs_titles (
  user_id uuid not null references auth.users(id) on delete cascade,
  title_key text not null check (char_length(title_key) between 1 and 512),
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id bigint check (tmdb_id > 0),
  title_data jsonb not null default '{}' check (jsonb_typeof(title_data) = 'object'),
  personal_data jsonb not null default '{}' check (jsonb_typeof(personal_data) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, title_key)
);

-- Viewings (including undated watched history) and watchlist entries stay distinct.
-- Record data retains the fields needed to round-trip older diary versions.
create table public.stubs_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  record_id text not null check (char_length(record_id) between 1 and 512),
  title_key text not null,
  kind text not null check (kind in ('viewing', 'watchlist')),
  watched_on date,
  record_data jsonb not null default '{}' check (jsonb_typeof(record_data) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, record_id),
  foreign key (user_id, title_key) references public.stubs_titles (user_id, title_key) on delete cascade,
  check (kind <> 'watchlist' or watched_on is null)
);
create index stubs_records_title_idx on public.stubs_records(user_id, title_key);
create index stubs_records_date_idx on public.stubs_records(user_id, watched_on);

create table public.stubs_tv_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  record_id text not null,
  progress_data jsonb not null default '{}' check (jsonb_typeof(progress_data) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, record_id),
  foreign key (user_id, record_id) references public.stubs_records (user_id, record_id) on delete cascade
);

create table public.stubs_lists (
  user_id uuid not null references auth.users(id) on delete cascade,
  list_id text not null check (char_length(list_id) between 1 and 512),
  kind text not null check (kind in ('custom', 'smart')),
  list_data jsonb not null default '{}' check (jsonb_typeof(list_data) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, list_id)
);

create table public.stubs_list_items (
  user_id uuid not null references auth.users(id) on delete cascade,
  list_id text not null,
  item_id text not null check (char_length(item_id) between 1 and 512),
  title_key text not null,
  position integer not null default 0 check (position >= 0),
  item_data jsonb not null default '{}' check (jsonb_typeof(item_data) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, list_id, item_id),
  foreign key (user_id, list_id) references public.stubs_lists (user_id, list_id) on delete cascade,
  foreign key (user_id, title_key) references public.stubs_titles (user_id, title_key) on delete cascade
);
create index stubs_list_items_title_idx on public.stubs_list_items(user_id, title_key);

-- Only the allowlisted portable preference profile will be eligible for CLD-2.
-- No API keys, GitHub credentials, session tokens or drafts belong here.
create table public.stubs_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  preference_data jsonb not null default '{}' check (jsonb_typeof(preference_data) = 'object'),
  updated_at timestamptz not null default now()
);

create table public.stubs_tombstones (
  user_id uuid not null references auth.users(id) on delete cascade,
  domain text not null check (domain in ('title', 'record', 'list', 'list_item')),
  entity_id text not null check (char_length(entity_id) between 1 and 1024),
  deleted_at timestamptz not null,
  primary key (user_id, domain, entity_id)
);

-- Explicit grants and separate policies on each table. No public social access.
-- Composite foreign keys above prevent referencing a title/list in another account.
do $policies$
declare
  tbl text;
begin
  foreach tbl in array array[
    'stubs_profiles', 'stubs_titles', 'stubs_records', 'stubs_tv_progress',
    'stubs_lists', 'stubs_list_items', 'stubs_preferences', 'stubs_tombstones'
  ] loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('revoke all on table public.%I from public, anon, authenticated', tbl);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', tbl);
    execute format('create policy own_select on public.%I for select to authenticated using ((select auth.uid()) = user_id)', tbl);
    execute format('create policy own_insert on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', tbl);
    execute format('create policy own_update on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', tbl);
    execute format('create policy own_delete on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', tbl);
  end loop;
end
$policies$;

commit;
