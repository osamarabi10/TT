-- 1. B8 + Performance: Split anon policies from authenticated policies so anon never calls is_admin(),
-- wrap RLS helper calls in (select ...) for initPlan caching, and eliminate duplicate permissive policies.

drop policy if exists "public reads visible products" on public.products;
drop policy if exists "admin manages products" on public.products;
create policy "anon reads visible products" on public.products for select to anon using (not hidden);
create policy "auth reads products" on public.products for select to authenticated using (not hidden or (select public.is_admin()));
create policy "admin inserts products" on public.products for insert to authenticated with check ((select public.is_admin()));
create policy "admin updates products" on public.products for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin deletes products" on public.products for delete to authenticated using ((select public.is_admin()));

drop policy if exists "owner settings" on public.settings;
create policy "owner inserts settings" on public.settings for insert to authenticated with check ((select public.is_owner()));
create policy "owner updates settings" on public.settings for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "owner deletes settings" on public.settings for delete to authenticated using ((select public.is_owner()));

drop policy if exists "anyone can send feedback" on public.feedback;
drop policy if exists "public reads approved feedback" on public.feedback;
drop policy if exists "admin feedback" on public.feedback;
create policy "anon reads approved feedback" on public.feedback for select to anon using (approved = true);
create policy "auth reads feedback" on public.feedback for select to authenticated using (approved = true or (select public.is_admin()));
create policy "anon sends feedback" on public.feedback for insert to anon with check (approved = false);
create policy "auth sends feedback" on public.feedback for insert to authenticated with check (approved = false or (select public.is_admin()));
create policy "admin updates feedback" on public.feedback for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin deletes feedback" on public.feedback for delete to authenticated using ((select public.is_admin()));

drop policy if exists "admins read team" on public.admins;
drop policy if exists "owner manages team" on public.admins;
create policy "admins read team" on public.admins for select to authenticated using ((select public.is_admin()));
create policy "owner inserts team" on public.admins for insert to authenticated with check ((select public.is_owner()));
create policy "owner updates team" on public.admins for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "owner deletes team" on public.admins for delete to authenticated using ((select public.is_owner()));

drop policy if exists "admin reads promos" on public.promos;
drop policy if exists "owner manages promos" on public.promos;
create policy "admin reads promos" on public.promos for select to authenticated using ((select public.is_admin()));
create policy "owner inserts promos" on public.promos for insert to authenticated with check ((select public.is_owner()));
create policy "owner updates promos" on public.promos for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "owner deletes promos" on public.promos for delete to authenticated using ((select public.is_owner()));

drop policy if exists "owner reads audit" on public.audit_log;
create policy "owner reads audit" on public.audit_log for select to authenticated using ((select public.is_owner()));

drop policy if exists customers_admin_rw on public.customers;
drop policy if exists customers_admin_ins on public.customers;
drop policy if exists customers_admin_upd on public.customers;
drop policy if exists customers_owner_del on public.customers;
create policy customers_admin_rw on public.customers for select to authenticated using ((select public.is_admin()));
create policy customers_admin_ins on public.customers for insert to authenticated with check ((select public.is_admin()));
create policy customers_admin_upd on public.customers for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy customers_owner_del on public.customers for delete to authenticated using ((select public.is_owner()));

drop policy if exists "admin gift cards" on public.gift_cards;
create policy "admin gift cards" on public.gift_cards for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists inv_batches_admin_sel on public.inventory_batches;
drop policy if exists inv_batches_admin_ins on public.inventory_batches;
drop policy if exists inv_batches_admin_upd on public.inventory_batches;
drop policy if exists inv_batches_owner_del on public.inventory_batches;
create policy inv_batches_admin_sel on public.inventory_batches for select to authenticated using ((select public.is_admin()));
create policy inv_batches_admin_ins on public.inventory_batches for insert to authenticated with check ((select public.is_admin()));
create policy inv_batches_admin_upd on public.inventory_batches for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy inv_batches_owner_del on public.inventory_batches for delete to authenticated using ((select public.is_owner()));

drop policy if exists "admin messages" on public.messages;
drop policy if exists "admin del messages" on public.messages;
create policy "admin messages" on public.messages for select to authenticated using ((select public.is_admin()));
create policy "admin del messages" on public.messages for delete to authenticated using ((select public.is_admin()));

drop policy if exists orders_admin_rw on public.orders;
drop policy if exists orders_admin_ins on public.orders;
drop policy if exists orders_admin_upd on public.orders;
drop policy if exists orders_owner_del on public.orders;
create policy orders_admin_rw on public.orders for select to authenticated using ((select public.is_admin()));
create policy orders_admin_ins on public.orders for insert to authenticated with check ((select public.is_admin()));
create policy orders_admin_upd on public.orders for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy orders_owner_del on public.orders for delete to authenticated using ((select public.is_owner()));

drop policy if exists "admin push subs" on public.push_subscriptions;
create policy "admin push subs" on public.push_subscriptions for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "admin subscribers" on public.subscribers;
drop policy if exists "admin del subscribers" on public.subscribers;
create policy "admin subscribers" on public.subscribers for select to authenticated using ((select public.is_admin()));
create policy "admin del subscribers" on public.subscribers for delete to authenticated using ((select public.is_admin()));

-- 2. Primary key on rpc_rate_limits
alter table public.rpc_rate_limits add column if not exists id bigint generated always as identity primary key;

-- 3. Pass shop currency (₪) in eclat_notify_order push payload
create or replace function public.eclat_notify_order()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  s text;
  cur text;
begin
  if new.channel is distinct from 'Online' then return new; end if;
  begin
    select hook_secret into s from public.push_keys where id = 1;
    select coalesce(nullif(data->>'currency', ''), '₪') into cur from public.settings where id = 1;
    perform net.http_post(
      url := 'https://izzohodncgildtvrjanl.supabase.co/functions/v1/push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-eclat-secret', s),
      body := jsonb_build_object('id', new.id, 'total', new.total, 'zone', new.zone, 'currency', coalesce(cur, '₪'))
    );
  exception when others then
    begin
      insert into public.audit_log(at, actor, tbl, row_id, action, changes)
      values ((extract(epoch from now())*1000)::bigint, 'system', 'orders', new.id::text, 'push_failed',
              jsonb_build_object('error', sqlerrm, 'sqlstate', sqlstate));
    exception when others then null;
    end;
  end;
  return new;
end $$;
revoke all on function public.eclat_notify_order() from public, anon, authenticated;

-- 4. Update place_order manual prepaid whitelist to support Israeli payment apps (Bit, PayBox)
do $$
declare
  d text;
begin
  select pg_get_functiondef('public.place_order(jsonb,jsonb,text,text,jsonb)'::regprocedure) into d;
  if strpos(d, '''Whish'',''OMT'',''Bank transfer'',''Card'',''Cash''') > 0 then
    execute replace(d, '''Whish'',''OMT'',''Bank transfer'',''Card'',''Cash''', '''Bit'',''PayBox'',''Bank transfer'',''Card'',''Cash'',''Whish'',''OMT''');
  end if;
end $$;
alter function public.place_order(jsonb,jsonb,text,text,jsonb) set timezone='Asia/Jerusalem';
revoke all on function public.place_order(jsonb,jsonb,text,text,jsonb) from public;
grant execute on function public.place_order(jsonb,jsonb,text,text,jsonb) to anon, authenticated;

-- 5. Revoke EXECUTE on admin helper functions from PUBLIC and anon
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated, service_role;
revoke all on function public.my_role() from public, anon;
grant execute on function public.my_role() to authenticated, service_role;

notify pgrst, 'reload schema';
