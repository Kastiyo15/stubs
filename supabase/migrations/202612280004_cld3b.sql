-- CLD-3B: lets people delete their own account. Run once, after
-- 202612280003_cld3a.sql. Installing it deletes nothing.
begin;

do $guard$
begin
  if not has_table_privilege(current_user, 'auth.users', 'DELETE') then
    raise exception 'CLD-3B stopped: % may not delete accounts on this project. Nothing was changed.', current_user;
  end if;
end
$guard$;

-- Takes no account ID, so a caller can only ever delete themselves. Every Stubs
-- row goes with the account. The password must have been entered in the last five
-- minutes, so an unattended or stolen session isn't enough.
create function public.stubs_delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if not exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]')) as m
    where m ->> 'method' = 'password' and (m ->> 'timestamp')::bigint > extract(epoch from now()) - 300
  ) then
    raise exception 'stubs_recent_signin' using errcode = '42501';
  end if;
  -- The invitation holds the person's email address, so it goes too.
  delete from public.stubs_invites where email = (select lower(u.email) from auth.users u where u.id = uid);
  delete from auth.users where id = uid;
end
$$;
revoke all on function public.stubs_delete_account() from public, anon, authenticated;
grant execute on function public.stubs_delete_account() to authenticated;

commit;
