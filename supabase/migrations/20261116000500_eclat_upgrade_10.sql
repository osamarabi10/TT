-- Maison Éclat upgrade 10: Team & Account Management DB Fix
-- Fixes "blocked by db" / RLS errors when adding or removing team members in Settings → Team.
-- Safe to run more than once. Paste ALL of it into Supabase → SQL Editor → New query → Run.

-- 1) Ensure admins.role exists with valid values
alter table public.admins add column if not exists role text not null default 'owner';
alter table public.admins drop constraint if exists admins_role_check;
alter table public.admins add constraint admins_role_check check (role in ('owner','staff'));

-- 2) Ensure helper functions exist
create or replace function public.is_owner() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.admins where lower(email)=lower(coalesce(auth.jwt()->>'email','')) and role='owner');
$$;
create or replace function public.my_role() returns text language sql stable security definer set search_path=public as $$
  select role from public.admins where lower(email)=lower(coalesce(auth.jwt()->>'email','')) limit 1;
$$;
revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated;
revoke all on function public.my_role() from public;
grant execute on function public.my_role() to authenticated;

-- 3) Ensure RLS policies allow owners to read and manage the team
drop policy if exists "admins read self" on public.admins;
drop policy if exists "admins read team" on public.admins;
drop policy if exists "owner manages team" on public.admins;
create policy "admins read team" on public.admins for select to authenticated using (public.is_admin());
create policy "owner manages team" on public.admins for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- 4) Atomic RPC to add/update/remove a team member safely
create or replace function public.manage_team_member(
  p_email text,
  p_role text default 'staff',
  p_action text default 'upsert'
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  v_email text:=lower(trim(coalesce(p_email,'')));
  v_me text:=lower(trim(coalesce(auth.jwt()->>'email','')));
  v_role text:=case when p_role='owner' then 'owner' else 'staff' end;
begin
  if not public.is_owner() then raise exception 'Only owners can manage the team'; end if;
  if v_email='' or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email'; end if;
  if p_action='delete' then
    if v_email=v_me then raise exception 'You cannot remove yourself'; end if;
    delete from public.admins where lower(email)=v_email;
    return jsonb_build_object('ok',true,'action','deleted','email',v_email);
  end if;
  insert into public.admins(email,role) values(v_email,v_role)
    on conflict(email) do update set role=excluded.role;
  return jsonb_build_object('ok',true,'action','upserted','email',v_email,'role',v_role);
end $$;
revoke all on function public.manage_team_member(text,text,text) from public, anon;
grant execute on function public.manage_team_member(text,text,text) to authenticated;

notify pgrst, 'reload schema';
