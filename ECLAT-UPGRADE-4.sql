-- Maison Éclat upgrade 4: spam / abuse protection, input length limits, Beirut time for dates.
-- Safe to run more than once.

-- 1) Length limits on everything customers can type (cut, not rejected)
create or replace function public.eclat_trim_customer() returns trigger language plpgsql as $$
begin
  new.name:=left(coalesce(new.name,''),100); new.email:=left(coalesce(new.email,''),200);
  new.phone:=left(coalesce(new.phone,''),30); new.city:=left(coalesce(new.city,''),100);
  new.notes:=left(coalesce(new.notes,''),2000);
  return new;
end $$;
drop trigger if exists eclat_trim_customer on public.customers;
create trigger eclat_trim_customer before insert or update on public.customers for each row execute function public.eclat_trim_customer();

-- 2) Orders: length limits + rate limits for website orders
create or replace function public.eclat_check_order() returns trigger language plpgsql as $$
declare recent int; flood int; cutoff bigint;
begin
  new.address:=left(coalesce(new.address,''),300); new.note:=left(coalesce(new.note,''),500);
  new.courier:=left(coalesce(new.courier,''),100); new.tracking:=left(coalesce(new.tracking,''),100);
  if tg_op='INSERT' and new.channel='Online' then
    cutoff:=(extract(epoch from now())*1000)::bigint;
    -- same customer (matched by phone/email): max 3 website orders per hour
    if new."customerId" is not null then
      select count(*) into recent from public.orders where "customerId"=new."customerId" and channel='Online' and created>cutoff-3600000;
      if recent>=3 then raise exception 'Too many orders in a short time. Please contact us on WhatsApp to order more.'; end if;
    end if;
    -- whole shop: max 40 website orders per 10 minutes (stops scripted floods)
    select count(*) into flood from public.orders where channel='Online' and created>cutoff-600000;
    if flood>=40 then raise exception 'The shop is very busy right now, please try again in a few minutes.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists eclat_check_order on public.orders;
create trigger eclat_check_order before insert or update on public.orders for each row execute function public.eclat_check_order();

-- 3) Contact form + newsletter: max 20 per 10 minutes for the whole shop, no duplicate subscribers
create or replace function public.eclat_flood_guard() returns trigger language plpgsql security definer set search_path=public as $$
declare n int; cutoff bigint:=(extract(epoch from now())*1000)::bigint-600000;
begin
  if tg_table_name='messages' then select count(*) into n from public.messages where created>cutoff;
  else
    new.email:=lower(trim(new.email));
    if new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please enter a valid email'; end if;
    if exists(select 1 from public.subscribers where lower(email)=new.email) then return null; end if; -- already subscribed: silently skip
    select count(*) into n from public.subscribers where created>cutoff;
  end if;
  if n>=20 then raise exception 'Too many requests, please try again later.'; end if;
  return new;
end $$;
drop trigger if exists eclat_flood_guard on public.messages;
create trigger eclat_flood_guard before insert on public.messages for each row execute function public.eclat_flood_guard();
drop trigger if exists eclat_flood_guard on public.subscribers;
create trigger eclat_flood_guard before insert on public.subscribers for each row execute function public.eclat_flood_guard();
revoke all on function public.eclat_flood_guard() from public, anon, authenticated;
revoke all on function public.eclat_check_order() from public, anon, authenticated;
revoke all on function public.eclat_trim_customer() from public, anon, authenticated;

-- 4) Dates (sale / promo end dates) use Lebanon time, not UTC
alter function public.place_order(jsonb,jsonb,text,text,jsonb) set timezone='Asia/Jerusalem';
alter function public.check_promo(text) set timezone='Asia/Jerusalem';

-- 5) Faster lookups as orders grow
create index if not exists orders_created_idx on public.orders(created desc);
create index if not exists orders_customer_idx on public.orders("customerId", created desc);
create index if not exists customers_email_idx on public.customers(lower(email));
create index if not exists customers_phone_idx on public.customers(phone);

notify pgrst, 'reload schema';
