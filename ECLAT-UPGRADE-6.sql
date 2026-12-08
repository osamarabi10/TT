-- Maison Éclat upgrade 6: phone notifications for new online orders (web push).
-- Safe to run more than once. Paste ALL of it into Supabase → SQL Editor → New query → Run.

create extension if not exists pg_net;

-- one row per phone/computer that turned alerts on (admins only)
create table if not exists public.push_subscriptions(
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  email text not null default '',
  created bigint not null default (extract(epoch from now())*1000)::bigint
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "admin push subs" on public.push_subscriptions;
create policy "admin push subs" on public.push_subscriptions for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.push_subscriptions from anon;
grant select, insert, delete on public.push_subscriptions to authenticated;

-- private keys used to sign the alerts: nobody can read this from the website (no policies, no grants)
create table if not exists public.push_keys(
  id int primary key default 1 check (id=1),
  hook_secret text not null default replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),
  vapid_public text,
  vapid_private text
);
alter table public.push_keys enable row level security;
revoke all on public.push_keys from anon, authenticated;
insert into public.push_keys(id) values(1) on conflict do nothing;

-- when a customer places an online order, ask the "push" function to alert every admin phone
create or replace function public.eclat_notify_order() returns trigger language plpgsql security definer set search_path=public as $$
declare s text;
begin
  if new.channel is distinct from 'Online' then return new; end if;
  begin
    select hook_secret into s from public.push_keys where id=1;
    perform net.http_post(
      url:='https://izzohodncgildtvrjanl.supabase.co/functions/v1/push',
      headers:=jsonb_build_object('Content-Type','application/json','x-eclat-secret',s),
      body:=jsonb_build_object('id',new.id,'total',new.total,'zone',new.zone)
    );
  exception when others then null;   -- an alert problem must never block an order
  end;
  return new;
end $$;
revoke all on function public.eclat_notify_order() from public, anon, authenticated;
drop trigger if exists eclat_notify on public.orders;
create trigger eclat_notify after insert on public.orders for each row execute function public.eclat_notify_order();

notify pgrst, 'reload schema';
