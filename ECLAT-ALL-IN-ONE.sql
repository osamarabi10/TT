-- Maison Éclat: complete database setup. Paste all of this into Supabase SQL Editor and click Run once.

-- ===================== ECLAT-SETUP.sql =====================
-- Maison Éclat: tables, security rules, order function, photo storage, sample data (USD)

create table public.admins(email text primary key);
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.admins where lower(email)=lower(coalesce(auth.jwt()->>'email','')));
$$;

create table public.products(id text primary key, name text not null, category text not null, price numeric not null check(price>=0),
 "salePrice" numeric, stock int not null default 0 check(stock>=0), "isNew" boolean default false, best boolean default false, hidden boolean default false,
 images jsonb not null default '[]', description text default '', created bigint not null default (extract(epoch from now())*1000)::bigint);
create table public.customers(id text primary key, name text, email text default '', phone text default '', city text default '', notes text default '',
 created bigint not null default (extract(epoch from now())*1000)::bigint);
create table public.orders(id text primary key, "customerId" text references public.customers(id) on delete set null, items jsonb not null,
 subtotal numeric, discount numeric default 0, shipping numeric default 0, "codFee" numeric default 0, total numeric, status text default 'Pending',
 channel text default 'Online', payment text default 'Cash on delivery', address text, note text default '', code text default '',
 created bigint not null default (extract(epoch from now())*1000)::bigint);
create table public.promos(id text primary key, code text unique not null, type text not null check(type in('percent','fixed')), value numeric not null,
 active boolean default true, uses int default 0, ends text default '');
create table public.gift_cards(code text primary key, amount numeric, balance numeric, "to" text, "from" text, email text, message text, "orderId" text,
 created bigint not null default (extract(epoch from now())*1000)::bigint);
create table public.subscribers(id bigint generated always as identity primary key, email text not null check(length(email)<200),
 created bigint not null default (extract(epoch from now())*1000)::bigint);
create table public.messages(id bigint generated always as identity primary key, name text check(length(name)<200), email text check(length(email)<200),
 "order" text check(length("order")<50), message text check(length(message)<5000), created bigint not null default (extract(epoch from now())*1000)::bigint);
create table public.settings(id int primary key check(id=1), data jsonb not null);
create sequence public.order_seq start 1001;

alter table public.admins enable row level security;
alter table public.products enable row level security;
alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.promos enable row level security;
alter table public.gift_cards enable row level security;
alter table public.subscribers enable row level security;
alter table public.messages enable row level security;
alter table public.settings enable row level security;

create policy "admins read self" on public.admins for select to authenticated using (public.is_admin());
create policy "public reads visible products" on public.products for select to anon, authenticated using (not hidden or public.is_admin());
create policy "admin manages products" on public.products for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin customers" on public.customers for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin orders" on public.orders for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin promos" on public.promos for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin gift cards" on public.gift_cards for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "anyone subscribes" on public.subscribers for insert to anon, authenticated with check (true);
create policy "admin subscribers" on public.subscribers for select to authenticated using (public.is_admin());
create policy "admin del subscribers" on public.subscribers for delete to authenticated using (public.is_admin());
create policy "anyone messages" on public.messages for insert to anon, authenticated with check (true);
create policy "admin messages" on public.messages for select to authenticated using (public.is_admin());
create policy "admin del messages" on public.messages for delete to authenticated using (public.is_admin());
create policy "public reads settings" on public.settings for select to anon, authenticated using (true);
create policy "admin settings" on public.settings for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.check_promo(p_code text) returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('code',code,'type',type,'value',value) from public.promos
  where upper(code)=upper(trim(p_code)) and active and (ends='' or ends is null or ends::date>=current_date) limit 1;
$$;

-- Website orders (anyone) and POS / manual orders (admins only). Prices and stock always come from the database.
create or replace function public.place_order(p_items jsonb, p_customer jsonb, p_code text default null, p_mode text default 'online', p_extra jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  s jsonb; it jsonb; p public.products; lines jsonb:='[]'; sub numeric:=0; disc numeric:=0; ship numeric:=0; cod numeric:=0;
  pr public.promos; cid text; oid text; n int; amt numeric; gifts jsonb:='[]'; v_email text; v_phone text;
begin
  if p_mode not in('online','store','manual') then raise exception 'bad mode'; end if;
  if p_mode<>'online' and not public.is_admin() then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>50 then raise exception 'empty order'; end if;
  select data into s from public.settings where id=1;
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce((it->>'gift')::boolean,false) then
      if p_mode<>'online' then raise exception 'gift cards online only'; end if;
      amt:=(it->>'amount')::numeric;
      if amt not in(25,50,75,100,150,200) then raise exception 'bad gift amount'; end if;
      sub:=sub+amt; lines:=lines||jsonb_build_object('productId',null,'name','Maison Éclat Gift Card','price',amt,'qty',1);
      gifts:=gifts||it;
    else
      n:=(it->>'qty')::int;
      if n is null or n<1 or n>100 then raise exception 'bad quantity'; end if;
      select * into p from public.products where id=it->>'productId' for update;
      if not found or (p.hidden and p_mode='online') then raise exception 'Product not available'; end if;
      if p.stock<n then raise exception '%: only % left', p.name, p.stock; end if;
      update public.products set stock=stock-n where id=p.id;
      amt:=case when p."salePrice" is not null and p."salePrice"<p.price then p."salePrice" else p.price end;
      sub:=sub+amt*n; lines:=lines||jsonb_build_object('productId',p.id,'name',p.name,'price',amt,'qty',n);
    end if;
  end loop;
  if p_mode='online' and p_code is not null and trim(p_code)<>'' then
    select * into pr from public.promos where upper(code)=upper(trim(p_code)) and active and (ends='' or ends is null or ends::date>=current_date);
    if found then
      disc:=round(case when pr.type='percent' then sub*pr.value/100 else least(pr.value,sub) end,2);
      update public.promos set uses=uses+1 where id=pr.id;
    end if;
  elsif p_mode<>'online' then disc:=least(greatest(coalesce((p_extra->>'discount')::numeric,0),0),sub);
  end if;
  if p_mode<>'store' then
    ship:=case when sub-disc>=coalesce((s->>'freeShipping')::numeric,0) then 0 else coalesce((s->>'shipping')::numeric,0) end;
    cod:=coalesce((s->>'codFee')::numeric,0);
  end if;
  v_email:=lower(trim(coalesce(p_customer->>'email',''))); v_phone:=trim(coalesce(p_customer->>'phone',''));
  if p_mode='online' and (v_email='' or v_phone='' or coalesce(p_customer->>'name','')='' or coalesce(p_customer->>'address','')='') then raise exception 'missing details'; end if;
  if coalesce(p_customer->>'name','')<>'' or v_phone<>'' then
    select id into cid from public.customers where (v_email<>'' and lower(email)=v_email) or (v_phone<>'' and phone=v_phone) limit 1;
    if cid is null then
      cid:='c'||substr(md5(random()::text),1,10);
      insert into public.customers(id,name,email,phone,city) values(cid,coalesce(nullif(p_customer->>'name',''),'Walk-in'),v_email,v_phone,coalesce(p_customer->>'city',''));
    else
      update public.customers set name=coalesce(nullif(p_customer->>'name',''),name), phone=coalesce(nullif(v_phone,''),phone), city=coalesce(nullif(p_customer->>'city',''),city) where id=cid;
    end if;
  end if;
  oid:='ME'||nextval('public.order_seq');
  insert into public.orders(id,"customerId",items,subtotal,discount,shipping,"codFee",total,status,channel,payment,address,note,code)
  values(oid,cid,lines,sub,disc,ship,cod,sub-disc+ship+cod,
    case when p_mode='store' then 'Delivered' else 'Pending' end,
    case p_mode when 'online' then 'Online' when 'store' then 'In-store' else 'Manual · '||coalesce(p_extra->>'source','Other') end,
    case when p_mode='store' then coalesce(p_extra->>'payment','Cash') else 'Cash on delivery' end,
    case when p_mode='store' then 'In store' else concat_ws(', ',nullif(p_customer->>'address',''),nullif(p_customer->>'city',''),nullif(p_customer->>'zip','')) end,
    left(coalesce(p_extra->>'note',''),500), case when pr.id is not null then pr.code else '' end);
  for it in select * from jsonb_array_elements(gifts) loop
    insert into public.gift_cards(code,amount,balance,"to","from",email,message,"orderId")
    values('GC-'||upper(substr(md5(random()::text),1,8)),(it->>'amount')::numeric,(it->>'amount')::numeric,left(it->>'to',100),left(it->>'from',100),left(it->>'toEmail',200),left(it->>'message',500),oid);
  end loop;
  return jsonb_build_object('id',oid,'total',sub-disc+ship+cod);
end $$;
revoke all on function public.place_order from public;
grant execute on function public.place_order to anon, authenticated;
grant execute on function public.check_promo to anon, authenticated;

-- Product photos
insert into storage.buckets(id,name,public) values('product-images','product-images',true) on conflict (id) do nothing;
create policy "admin uploads photos" on storage.objects for insert to authenticated with check (bucket_id='product-images' and public.is_admin());
create policy "admin deletes photos" on storage.objects for delete to authenticated using (bucket_id='product-images' and public.is_admin());

-- Starting data
insert into public.settings values(1,'{"currency":"₪","freeShipping":500,"shipping":30,"codFee":0,"announcement":"Luxury moissanite jewelry · Exceptional brilliance · Lasting value","whatsapp":"","zones":[],"content":{},"categories":null}');
insert into public.promos values('pr1','WELCOME10','percent',10,true,0,'');
-- Open the Maison Éclat tables to the website API. Row-level security policies still decide who can see or change what.
grant usage on schema public to anon, authenticated;
grant select on public.products, public.settings to anon;
grant insert on public.subscribers, public.messages to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb, text, text, jsonb) to anon, authenticated;
grant execute on function public.check_promo(text) to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
notify pgrst, 'reload schema';

-- Check: this should list products, orders, settings and the other Maison Éclat tables
select table_name from information_schema.tables where table_schema='public' order by 1;

-- ===================== ECLAT-UPGRADE.sql =====================
-- Maison Éclat upgrade 2: product options (sizes/colors), cost price, delivery areas,
-- courier + tracking, staff accounts. Safe to run more than once. Paste into Supabase → SQL Editor → Run.

alter table public.products add column if not exists cost numeric, add column if not exists options jsonb not null default '[]', add column if not exists "optionLabel" text default '';
alter table public.orders add column if not exists courier text default '', add column if not exists tracking text default '', add column if not exists zone text default '';
alter table public.admins add column if not exists role text not null default 'owner';
alter table public.admins drop constraint if exists admins_role_check;
alter table public.admins add constraint admins_role_check check (role in ('owner','staff'));

-- Cost prices stay private: website visitors can read every product column except "cost".
revoke select on public.products from anon;
grant select (id,name,category,price,"salePrice",stock,"isNew",best,hidden,images,description,created,options,"optionLabel") on public.products to anon;

create or replace function public.is_owner() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.admins where lower(email)=lower(coalesce(auth.jwt()->>'email','')) and role='owner');
$$;
create or replace function public.my_role() returns text language sql stable security definer set search_path=public as $$
  select role from public.admins where lower(email)=lower(coalesce(auth.jwt()->>'email','')) limit 1;
$$;
revoke all on function public.is_owner() from public, anon; grant execute on function public.is_owner() to authenticated;
revoke all on function public.my_role() from public, anon; grant execute on function public.my_role() to authenticated;

-- Owner-only: settings (storefront content, delivery areas), promotions, team
drop policy if exists "admin settings" on public.settings;
drop policy if exists "owner settings" on public.settings;
create policy "owner settings" on public.settings for all to authenticated using (public.is_owner()) with check (public.is_owner());
drop policy if exists "admin promos" on public.promos;
drop policy if exists "admin reads promos" on public.promos;
drop policy if exists "owner manages promos" on public.promos;
create policy "admin reads promos" on public.promos for select to authenticated using (public.is_admin());
create policy "owner manages promos" on public.promos for all to authenticated using (public.is_owner()) with check (public.is_owner());
drop policy if exists "admins read self" on public.admins;
drop policy if exists "admins read team" on public.admins;
drop policy if exists "owner manages team" on public.admins;
create policy "admins read team" on public.admins for select to authenticated using (public.is_admin());
create policy "owner manages team" on public.admins for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- Storefront images (hero etc.) go in the same public bucket; admins upload.
create or replace function public.place_order(p_items jsonb, p_customer jsonb, p_code text default null, p_mode text default 'online', p_extra jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  s jsonb; it jsonb; p public.products; lines jsonb:='[]'; sub numeric:=0; disc numeric:=0; ship numeric:=0; cod numeric:=0;
  pr public.promos; cid text; oid text; n int; amt numeric; gifts jsonb:='[]'; v_email text; v_phone text;
  opt text; idx int; ostock int; z jsonb; zname text:=''; zfee numeric;
begin
  if p_mode not in('online','store','manual') then raise exception 'bad mode'; end if;
  if p_mode<>'online' and not public.is_admin() then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>50 then raise exception 'empty order'; end if;
  select data into s from public.settings where id=1;
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce((it->>'gift')::boolean,false) then
      if p_mode<>'online' then raise exception 'gift cards online only'; end if;
      amt:=(it->>'amount')::numeric;
      if amt not in(25,50,75,100,150,200) then raise exception 'bad gift amount'; end if;
      sub:=sub+amt; lines:=lines||jsonb_build_object('productId',null,'name','Maison Éclat Gift Card','price',amt,'qty',1);
      gifts:=gifts||it;
    else
      n:=(it->>'qty')::int;
      if n is null or n<1 or n>100 then raise exception 'bad quantity'; end if;
      select * into p from public.products where id=it->>'productId' for update;
      if not found or (p.hidden and p_mode='online') then raise exception 'Product not available'; end if;
      opt:=nullif(trim(coalesce(it->>'option','')),'');
      idx:=null;
      if jsonb_array_length(coalesce(p.options,'[]'))>0 then
        if opt is null then raise exception '%: please choose an option', p.name; end if;
        select (o.ord-1)::int, coalesce((o.v->>'stock')::int,0) into idx, ostock
          from jsonb_array_elements(p.options) with ordinality o(v,ord) where o.v->>'name'=opt limit 1;
        if idx is null then raise exception '%: option not available', p.name; end if;
        if ostock<n then raise exception '% (%): only % left', p.name, opt, ostock; end if;
        update public.products set options=jsonb_set(options,array[idx::text,'stock'],to_jsonb(ostock-n)), stock=greatest(stock-n,0) where id=p.id;
      else
        opt:=null;
        if p.stock<n then raise exception '%: only % left', p.name, p.stock; end if;
        update public.products set stock=stock-n where id=p.id;
      end if;
      amt:=case when p."salePrice" is not null and p."salePrice"<p.price then p."salePrice" else p.price end;
      sub:=sub+amt*n;
      lines:=lines||jsonb_build_object('productId',p.id,'name',p.name||coalesce(' — '||opt,''),'option',opt,'price',amt,'qty',n,'cost',p.cost);
    end if;
  end loop;
  if p_mode='online' and p_code is not null and trim(p_code)<>'' then
    select * into pr from public.promos where upper(code)=upper(trim(p_code)) and active and (ends='' or ends is null or ends::date>=current_date);
    if found then
      disc:=round(case when pr.type='percent' then sub*pr.value/100 else least(pr.value,sub) end,2);
      update public.promos set uses=uses+1 where id=pr.id;
    end if;
  elsif p_mode<>'online' then disc:=least(greatest(coalesce((p_extra->>'discount')::numeric,0),0),sub);
  end if;
  if p_mode<>'store' then
    zfee:=coalesce((s->>'shipping')::numeric,0);
    if jsonb_array_length(coalesce(s->'zones','[]'))>0 then
      select v into z from jsonb_array_elements(s->'zones') v where v->>'name'=coalesce(p_customer->>'zone','') limit 1;
      if z is null then raise exception 'Please choose a delivery area'; end if;
      zname:=z->>'name'; zfee:=coalesce((z->>'fee')::numeric,0);
    end if;
    ship:=case when sub-disc>=coalesce((s->>'freeShipping')::numeric,0) then 0 else zfee end;
    cod:=coalesce((s->>'codFee')::numeric,0);
  end if;
  v_email:=lower(trim(coalesce(p_customer->>'email',''))); v_phone:=trim(coalesce(p_customer->>'phone',''));
  if p_mode='online' and (v_email='' or v_phone='' or coalesce(p_customer->>'name','')='' or coalesce(p_customer->>'address','')='') then raise exception 'missing details'; end if;
  if coalesce(p_customer->>'name','')<>'' or v_phone<>'' then
    select id into cid from public.customers where (v_email<>'' and lower(email)=v_email) or (v_phone<>'' and phone=v_phone) limit 1;
    if cid is null then
      cid:='c'||substr(md5(random()::text),1,10);
      insert into public.customers(id,name,email,phone,city) values(cid,coalesce(nullif(p_customer->>'name',''),'Walk-in'),v_email,v_phone,coalesce(p_customer->>'city',''));
    else
      update public.customers set name=coalesce(nullif(p_customer->>'name',''),name), phone=coalesce(nullif(v_phone,''),phone), city=coalesce(nullif(p_customer->>'city',''),city) where id=cid;
    end if;
  end if;
  oid:='ME'||nextval('public.order_seq');
  insert into public.orders(id,"customerId",items,subtotal,discount,shipping,"codFee",total,status,channel,payment,address,note,code,zone)
  values(oid,cid,lines,sub,disc,ship,cod,sub-disc+ship+cod,
    case when p_mode='store' then 'Delivered' else 'Pending' end,
    case p_mode when 'online' then 'Online' when 'store' then 'In-store' else 'Manual · '||coalesce(p_extra->>'source','Other') end,
    case when p_mode='store' then coalesce(p_extra->>'payment','Cash') else 'Cash on delivery' end,
    case when p_mode='store' then 'In store' else concat_ws(', ',nullif(p_customer->>'address',''),nullif(zname,''),nullif(p_customer->>'city',''),nullif(p_customer->>'zip','')) end,
    left(coalesce(p_extra->>'note',''),500), case when pr.id is not null then pr.code else '' end, zname);
  for it in select * from jsonb_array_elements(gifts) loop
    insert into public.gift_cards(code,amount,balance,"to","from",email,message,"orderId")
    values('GC-'||upper(substr(md5(random()::text),1,8)),(it->>'amount')::numeric,(it->>'amount')::numeric,left(it->>'to',100),left(it->>'from',100),left(it->>'toEmail',200),left(it->>'message',500),oid);
  end loop;
  return jsonb_build_object('id',oid,'total',sub-disc+ship+cod,'shipping',ship,'zone',zname);
end $$;
revoke all on function public.place_order(jsonb,jsonb,text,text,jsonb) from public;
grant execute on function public.place_order(jsonb,jsonb,text,text,jsonb) to anon, authenticated;
notify pgrst, 'reload schema';

-- ===================== ECLAT-UPGRADE-3.sql =====================
-- Maison Éclat upgrade 3: real-till POS (split payments, change, receipts, staff on each sale),
-- returns & refunds, gift card redemption, barcodes/SKU, promo rules (minimum order,
-- usage limit, once per customer, start date), sale end dates.
-- Safe to run more than once. Paste ALL of it into Supabase → SQL Editor → Run.

alter table public.products add column if not exists sku text default '', add column if not exists "saleEnds" text default '';
alter table public.orders
  add column if not exists payments jsonb not null default '[]',
  add column if not exists received numeric,
  add column if not exists "giftCode" text default '',
  add column if not exists "giftUsed" numeric default 0,
  add column if not exists staff text default '',
  add column if not exists returns jsonb not null default '[]',
  add column if not exists refunded numeric default 0;
alter table public.promos
  add column if not exists starts text default '',
  add column if not exists "minOrder" numeric,
  add column if not exists "maxUses" int,
  add column if not exists "oncePerCustomer" boolean default false;

-- visitors may read sale end dates (not cost or sku)
grant select (id,name,category,price,"salePrice",stock,"isNew",best,hidden,images,description,created,options,"optionLabel","saleEnds") on public.products to anon;

create or replace function public.check_promo(p_code text) returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('code',code,'type',type,'value',value,'minOrder',"minOrder") from public.promos
  where upper(code)=upper(trim(p_code)) and active
    and (ends='' or ends is null or ends::date>=current_date)
    and (starts='' or starts is null or starts::date<=current_date)
    and ("maxUses" is null or uses<"maxUses") limit 1;
$$;

create or replace function public.check_gift(p_code text) returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('code',code,'balance',balance) from public.gift_cards where upper(code)=upper(trim(p_code)) limit 1;
$$;
revoke all on function public.check_gift(text) from public;
grant execute on function public.check_gift(text) to anon, authenticated;

create or replace function public.place_order(p_items jsonb, p_customer jsonb, p_code text default null, p_mode text default 'online', p_extra jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  s jsonb; it jsonb; p public.products; lines jsonb:='[]'; sub numeric:=0; disc numeric:=0; ldisc numeric:=0; ld numeric; ship numeric:=0; cod numeric:=0;
  pr public.promos; cid text; oid text; n int; amt numeric; gifts jsonb:='[]'; v_email text; v_phone text;
  opt text; idx int; ostock int; z jsonb; zname text:=''; zfee numeric;
  v_gift text; g public.gift_cards; gused numeric:=0; total numeric; due numeric; pays jsonb:='[]'; paid numeric; pay_txt text;
begin
  if p_mode not in('online','store','manual') then raise exception 'bad mode'; end if;
  if p_mode<>'online' and not public.is_admin() then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>50 then raise exception 'empty order'; end if;
  select data into s from public.settings where id=1;
  v_email:=lower(trim(coalesce(p_customer->>'email',''))); v_phone:=trim(coalesce(p_customer->>'phone',''));
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce((it->>'gift')::boolean,false) then
      if p_mode<>'online' then raise exception 'gift cards online only'; end if;
      amt:=(it->>'amount')::numeric;
      if amt not in(25,50,75,100,150,200) then raise exception 'bad gift amount'; end if;
      sub:=sub+amt; lines:=lines||jsonb_build_object('productId',null,'name','Maison Éclat Gift Card','price',amt,'qty',1);
      gifts:=gifts||it;
    else
      n:=(it->>'qty')::int;
      if n is null or n<1 or n>100 then raise exception 'bad quantity'; end if;
      select * into p from public.products where id=it->>'productId' for update;
      if not found or (p.hidden and p_mode='online') then raise exception 'Product not available'; end if;
      opt:=nullif(trim(coalesce(it->>'option','')),'');
      idx:=null;
      if jsonb_array_length(coalesce(p.options,'[]'))>0 then
        if opt is null then raise exception '%: please choose an option', p.name; end if;
        select (o.ord-1)::int, coalesce((o.v->>'stock')::int,0) into idx, ostock
          from jsonb_array_elements(p.options) with ordinality o(v,ord) where o.v->>'name'=opt limit 1;
        if idx is null then raise exception '%: option not available', p.name; end if;
        if ostock<n then raise exception '% (%): only % left', p.name, opt, ostock; end if;
        update public.products set options=jsonb_set(options,array[idx::text,'stock'],to_jsonb(ostock-n)), stock=greatest(stock-n,0) where id=p.id;
      else
        opt:=null;
        if p.stock<n then raise exception '%: only % left', p.name, p.stock; end if;
        update public.products set stock=stock-n where id=p.id;
      end if;
      amt:=case when p."salePrice" is not null and p."salePrice"<p.price and (coalesce(p."saleEnds",'')='' or p."saleEnds"::date>=current_date) then p."salePrice" else p.price end;
      ld:=0;
      if p_mode<>'online' then ld:=round(least(greatest(coalesce((it->>'disc')::numeric,0),0),amt*n),2); end if;
      ldisc:=ldisc+ld; sub:=sub+amt*n;
      lines:=lines||jsonb_build_object('productId',p.id,'name',p.name||coalesce(' — '||opt,''),'option',opt,'price',amt,'qty',n,'cost',p.cost,'disc',ld,'sku',coalesce(p.sku,''));
    end if;
  end loop;
  if p_mode='online' and p_code is not null and trim(p_code)<>'' then
    select * into pr from public.promos where upper(code)=upper(trim(p_code)) and active
      and (ends='' or ends is null or ends::date>=current_date) and (starts='' or starts is null or starts::date<=current_date) for update;
    if not found then raise exception 'This discount code is not valid'; end if;
    if pr."maxUses" is not null and pr.uses>=pr."maxUses" then raise exception 'This discount code has been fully used'; end if;
    if pr."minOrder" is not null and sub<pr."minOrder" then raise exception 'This code needs an order of at least %', pr."minOrder"; end if;
    if coalesce(pr."oncePerCustomer",false) and exists(select 1 from public.orders o join public.customers c on c.id=o."customerId"
         where upper(o.code)=upper(pr.code) and ((v_email<>'' and lower(c.email)=v_email) or (v_phone<>'' and c.phone=v_phone))) then
      raise exception 'You have already used this discount code'; end if;
    disc:=round(case when pr.type='percent' then sub*pr.value/100 else least(pr.value,sub) end,2);
    update public.promos set uses=uses+1 where id=pr.id;
  elsif p_mode<>'online' then disc:=least(greatest(coalesce((p_extra->>'discount')::numeric,0),0)+ldisc,sub);
  end if;
  if p_mode<>'store' then
    zfee:=coalesce((s->>'shipping')::numeric,0);
    if jsonb_array_length(coalesce(s->'zones','[]'))>0 then
      select v into z from jsonb_array_elements(s->'zones') v where v->>'name'=coalesce(p_customer->>'zone','') limit 1;
      if z is null then raise exception 'Please choose a delivery area'; end if;
      zname:=z->>'name'; zfee:=coalesce((z->>'fee')::numeric,0);
    end if;
    ship:=case when sub-disc>=coalesce((s->>'freeShipping')::numeric,0) then 0 else zfee end;
    cod:=coalesce((s->>'codFee')::numeric,0);
  end if;
  total:=sub-disc+ship+cod;
  -- gift card redemption
  v_gift:=nullif(trim(coalesce(p_extra->>'giftCode','')),'');
  if v_gift is not null then
    select * into g from public.gift_cards where upper(code)=upper(v_gift) for update;
    if not found then raise exception 'Gift card not found'; end if;
    if coalesce(g.balance,0)<=0 then raise exception 'This gift card has no balance left'; end if;
    gused:=least(g.balance,total);
    update public.gift_cards set balance=balance-gused where code=g.code;
  end if;
  due:=total-gused;
  -- payments (in-store): [{method, amount}], cash can be more than due (change given)
  if p_mode='store' then
    if jsonb_typeof(p_extra->'payments')='array' and jsonb_array_length(p_extra->'payments')>0 then pays:=p_extra->'payments';
    else pays:=jsonb_build_array(jsonb_build_object('method',coalesce(p_extra->>'payment','Cash'),'amount',due)); end if;
    select coalesce(sum((x->>'amount')::numeric),0) into paid from jsonb_array_elements(pays) x;
    if due>0 and paid<due then raise exception 'Payment is short by %', due-paid; end if;
    select string_agg(distinct x->>'method',' + ') into pay_txt from jsonb_array_elements(pays) x;
  else
    pay_txt:='Cash on delivery';
  end if;
  if gused>0 then pay_txt:=case when due>0 then pay_txt||' + Gift card' else 'Gift card' end; end if;
  if p_mode='online' and (v_email='' or v_phone='' or coalesce(p_customer->>'name','')='' or coalesce(p_customer->>'address','')='') then raise exception 'missing details'; end if;
  if coalesce(p_customer->>'name','')<>'' or v_phone<>'' then
    select id into cid from public.customers where (v_email<>'' and lower(email)=v_email) or (v_phone<>'' and phone=v_phone) limit 1;
    if cid is null then
      cid:='c'||substr(md5(random()::text),1,10);
      insert into public.customers(id,name,email,phone,city) values(cid,coalesce(nullif(p_customer->>'name',''),'Walk-in'),v_email,v_phone,coalesce(p_customer->>'city',''));
    else
      update public.customers set name=coalesce(nullif(p_customer->>'name',''),name), phone=coalesce(nullif(v_phone,''),phone), city=coalesce(nullif(p_customer->>'city',''),city) where id=cid;
    end if;
  end if;
  oid:='ME'||nextval('public.order_seq');
  insert into public.orders(id,"customerId",items,subtotal,discount,shipping,"codFee",total,status,channel,payment,address,note,code,zone,payments,received,"giftCode","giftUsed",staff)
  values(oid,cid,lines,sub,disc,ship,cod,total,
    case when p_mode='store' then 'Delivered' else 'Pending' end,
    case p_mode when 'online' then 'Online' when 'store' then 'In-store' else 'Manual · '||coalesce(p_extra->>'source','Other') end,
    pay_txt,
    case when p_mode='store' then 'In store' else concat_ws(', ',nullif(p_customer->>'address',''),nullif(zname,''),nullif(p_customer->>'city',''),nullif(p_customer->>'zip','')) end,
    left(coalesce(p_extra->>'note',''),500), case when pr.id is not null then pr.code else '' end, zname,
    pays, nullif(p_extra->>'received','')::numeric, coalesce(g.code,''), gused,
    case when p_mode<>'online' then coalesce(auth.jwt()->>'email','') else '' end);
  for it in select * from jsonb_array_elements(gifts) loop
    insert into public.gift_cards(code,amount,balance,"to","from",email,message,"orderId")
    values('GC-'||upper(substr(md5(random()::text),1,8)),(it->>'amount')::numeric,(it->>'amount')::numeric,left(it->>'to',100),left(it->>'from',100),left(it->>'toEmail',200),left(it->>'message',500),oid);
  end loop;
  return jsonb_build_object('id',oid,'total',total,'due',due,'giftUsed',gused,'giftBalance',case when g.code is null then null else g.balance-gused end,'shipping',ship,'zone',zname);
end $$;
revoke all on function public.place_order(jsonb,jsonb,text,text,jsonb) from public;
grant execute on function public.place_order(jsonb,jsonb,text,text,jsonb) to anon, authenticated;

-- Returns / refunds (admins only). p_items = [{"idx": line number from 0, "qty": n}]
create or replace function public.process_return(p_order text, p_items jsonb, p_method text default 'Cash', p_note text default '')
returns jsonb language plpgsql security definer set search_path=public as $$
declare o public.orders; it jsonb; ln jsonb; i int; q int; done int; amt numeric:=0; one numeric; rec jsonb:='[]'; allback boolean:=true; k int;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into o from public.orders where id=p_order for update;
  if not found then raise exception 'Order not found'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    i:=(it->>'idx')::int; q:=(it->>'qty')::int;
    if q is null or q<1 then continue; end if;
    ln:=o.items->i; if ln is null then raise exception 'bad line'; end if;
    select coalesce(sum((r->>'qty')::int),0) into done from jsonb_array_elements(o.returns) ret, jsonb_array_elements(ret->'items') r where (r->>'idx')::int=i;
    if q>(ln->>'qty')::int-done then raise exception '%: only % can be returned', ln->>'name', (ln->>'qty')::int-done; end if;
    one:=(ln->>'price')::numeric-coalesce((ln->>'disc')::numeric,0)/(ln->>'qty')::numeric;
    amt:=amt+round(one*q,2);
    rec:=rec||jsonb_build_object('idx',i,'qty',q,'name',ln->>'name');
    if ln->>'productId' is not null then
      if coalesce(ln->>'option','')<>'' then
        update public.products set options=(select coalesce(jsonb_agg(case when e->>'name'=ln->>'option' then jsonb_set(e,'{stock}',to_jsonb(coalesce((e->>'stock')::int,0)+q)) else e end order by ord),'[]')
          from jsonb_array_elements(options) with ordinality t(e,ord)), stock=stock+q where id=ln->>'productId';
      else
        update public.products set stock=stock+q where id=ln->>'productId';
      end if;
    end if;
  end loop;
  if jsonb_array_length(rec)=0 then raise exception 'Nothing to return'; end if;
  -- order-level discount is shared out proportionally
  if o.subtotal>0 and o.discount>0 then
    amt:=round(amt*(1-greatest(o.discount-(select coalesce(sum(coalesce((x->>'disc')::numeric,0)),0) from jsonb_array_elements(o.items) x),0)/o.subtotal),2);
  end if;
  amt:=least(amt,o.total-coalesce(o.refunded,0));
  update public.orders set returns=returns||jsonb_build_object('date',(extract(epoch from now())*1000)::bigint,'items',rec,'amount',amt,'method',p_method,'note',left(coalesce(p_note,''),300),'by',coalesce(auth.jwt()->>'email','')),
    refunded=coalesce(refunded,0)+amt where id=o.id returning * into o;
  for k in 0..jsonb_array_length(o.items)-1 loop
    select coalesce(sum((r->>'qty')::int),0) into done from jsonb_array_elements(o.returns) ret, jsonb_array_elements(ret->'items') r where (r->>'idx')::int=k;
    if done<(o.items->k->>'qty')::int then allback:=false; end if;
  end loop;
  if allback then update public.orders set status='Returned' where id=o.id; end if;
  return jsonb_build_object('amount',amt,'allReturned',allback);
end $$;
revoke all on function public.process_return(text,jsonb,text,text) from public, anon;
grant execute on function public.process_return(text,jsonb,text,text) to authenticated;

notify pgrst, 'reload schema';

-- ===================== ECLAT-UPGRADE-4.sql =====================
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

-- ===================== ECLAT-UPGRADE-5.sql =====================
-- Maison Éclat upgrade 5: audit log (who changed what, when) + shop WhatsApp number.
-- Safe to run more than once. Paste ALL of it into Supabase → SQL Editor → New query → Run.

create table if not exists public.audit_log(
  id bigint generated always as identity primary key,
  at bigint not null default (extract(epoch from now())*1000)::bigint,
  actor text not null default '',          -- admin email, or 'website' for customer orders
  tbl text not null, row_id text, action text not null,  -- INSERT / UPDATE / DELETE
  changes jsonb not null default '{}'      -- {field: [old, new]} for updates, whole row for insert/delete
);
alter table public.audit_log enable row level security;
drop policy if exists "owner reads audit" on public.audit_log;
create policy "owner reads audit" on public.audit_log for select to authenticated using (public.is_owner());
revoke insert, update, delete on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;
create index if not exists audit_log_at_idx on public.audit_log(at desc);

create or replace function public.eclat_audit() returns trigger language plpgsql security definer set search_path=public as $$
declare o jsonb; n jsonb; d jsonb:='{}'; k text; who text; rid text;
begin
  who:=coalesce(nullif(auth.jwt()->>'email',''),'website');
  if tg_op in('UPDATE','DELETE') then o:=to_jsonb(old); end if;
  if tg_op in('UPDATE','INSERT') then n:=to_jsonb(new); end if;
  rid:=coalesce(n->>'id',o->>'id',n->>'code',o->>'code',n->>'email',o->>'email');
  if tg_op='UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if (o->k) is distinct from (n->k) then d:=d||jsonb_build_object(k,jsonb_build_array(o->k,n->k)); end if;
    end loop;
    if d='{}'::jsonb then return null; end if;
  else
    d:=coalesce(n,o);
    -- customer orders/customers created by the website are already in Orders; don't duplicate them
    if tg_op='INSERT' and who='website' and tg_table_name in('orders','customers','gift_cards') then return null; end if;
  end if;
  insert into public.audit_log(actor,tbl,row_id,action,changes) values(who,tg_table_name,rid,tg_op,d);
  return null;
end $$;
revoke all on function public.eclat_audit() from public, anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['products','orders','customers','promos','gift_cards','settings','admins'] loop
    execute format('drop trigger if exists eclat_audit on public.%I', t);
    execute format('create trigger eclat_audit after insert or update or delete on public.%I for each row execute function public.eclat_audit()', t);
  end loop;
end $$;

-- Shop WhatsApp number (orders are sent here from checkout)

notify pgrst, 'reload schema';

-- ===================== ECLAT-UPGRADE-6.sql =====================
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

-- ===================== ECLAT-UPGRADE-7.sql =====================
-- Maison Éclat upgrade 7:
-- 1) Order idempotency (prevents duplicate orders on flaky networks)
-- 2) Gift card 1-year expiration column, backfill, trigger & validation
-- 3) Atomic order cancellation / reopening RPC (fixes stock race condition & staff promo RLS crash)
-- 4) Storage bucket size (5 MB) & image MIME restrictions
-- 5) Per-sender contact message rate limiting
-- 6) Category preservation on order lines & health check endpoint
-- Safe to run more than once. Paste ALL of it into Supabase → SQL Editor → New query → Run.

-- 1) Idempotency key on orders: prevents double-submitting the same order when connection drops
alter table public.orders add column if not exists idempotency_key text;
create unique index if not exists orders_idempotency_idx
  on public.orders(idempotency_key)
  where idempotency_key is not null and idempotency_key <> '';

-- 2) Gift cards: add "expires" column (1 year from creation in Beirut time) and backfill existing cards
alter table public.gift_cards add column if not exists expires text default '';
update public.gift_cards
set expires = to_char((to_timestamp(created / 1000.0) at time zone 'Asia/Jerusalem')::date + interval '1 year', 'YYYY-MM-DD')
where coalesce(expires, '') = '';

create or replace function public.eclat_gift_card_defaults() returns trigger language plpgsql as $$
begin
  if coalesce(new.expires, '') = '' then
    new.expires := to_char((now() at time zone 'Asia/Jerusalem')::date + interval '1 year', 'YYYY-MM-DD');
  end if;
  return new;
end $$;
drop trigger if exists eclat_gift_card_defaults on public.gift_cards;
create trigger eclat_gift_card_defaults before insert on public.gift_cards for each row execute function public.eclat_gift_card_defaults();
revoke all on function public.eclat_gift_card_defaults() from public, anon, authenticated;

create or replace function public.check_gift(p_code text) returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('code',code,'balance',balance,'expires',coalesce(expires,''))
  from public.gift_cards
  where upper(code)=upper(trim(p_code)) limit 1;
$$;
alter function public.check_gift(text) set timezone='Asia/Jerusalem';
revoke all on function public.check_gift(text) from public;
grant execute on function public.check_gift(text) to anon, authenticated;

-- 3) File upload security on storage bucket: max 5 MB, image MIME types only
update storage.buckets
set file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
where id = 'product-images';

-- 4) Per-sender rate limit on contact messages (max 3 per 10 min per email) + global flood guard
create or replace function public.eclat_flood_guard() returns trigger language plpgsql security definer set search_path=public as $$
declare n int; sender_n int; cutoff bigint:=(extract(epoch from now())*1000)::bigint-600000;
begin
  if tg_table_name='messages' then
    new.name:=left(trim(coalesce(new.name,'')),200);
    new.email:=lower(left(trim(coalesce(new.email,'')),200));
    new."order":=left(trim(coalesce(new."order",'')),50);
    new.message:=left(trim(coalesce(new.message,'')),5000);
    if new.email <> '' then
      select count(*) into sender_n from public.messages where created>cutoff and lower(email)=new.email;
      if sender_n>=3 then raise exception 'You have already sent several messages recently. Please wait a few minutes.'; end if;
    end if;
    select count(*) into n from public.messages where created>cutoff;
  else
    new.email:=lower(trim(new.email));
    if new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please enter a valid email'; end if;
    if exists(select 1 from public.subscribers where lower(email)=new.email) then return null; end if;
    select count(*) into n from public.subscribers where created>cutoff;
  end if;
  if n>=20 then raise exception 'Too many requests, please try again later.'; end if;
  return new;
end $$;
revoke all on function public.eclat_flood_guard() from public, anon, authenticated;

-- 5) Updated place_order with idempotency_key, gift card expiry check, and category snapshot on order lines
create or replace function public.place_order(p_items jsonb, p_customer jsonb, p_code text default null, p_mode text default 'online', p_extra jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  s jsonb; it jsonb; p public.products; lines jsonb:='[]'; sub numeric:=0; disc numeric:=0; ldisc numeric:=0; ld numeric; ship numeric:=0; cod numeric:=0;
  pr public.promos; cid text; oid text; n int; amt numeric; gifts jsonb:='[]'; v_email text; v_phone text;
  opt text; idx int; ostock int; z jsonb; zname text:=''; zfee numeric;
  v_gift text; g public.gift_cards; gused numeric:=0; total numeric; due numeric; pays jsonb:='[]'; paid numeric; pay_txt text;
  v_idem text; ex_o public.orders; v_exp text;
begin
  if p_mode not in('online','store','manual') then raise exception 'bad mode'; end if;
  if p_mode<>'online' and not public.is_admin() then raise exception 'not allowed'; end if;

  -- Idempotency check: if this exact checkout attempt already succeeded, return the existing order
  v_idem:=left(nullif(trim(coalesce(p_extra->>'idempotencyKey','')),''),120);
  if v_idem is not null then
    select * into ex_o from public.orders where idempotency_key=v_idem limit 1;
    if found then
      return jsonb_build_object(
        'id',ex_o.id,
        'total',ex_o.total,
        'due',ex_o.total-coalesce(ex_o."giftUsed",0),
        'giftUsed',ex_o."giftUsed",
        'giftBalance',null,
        'shipping',ex_o.shipping,
        'zone',ex_o.zone,
        'idempotent',true
      );
    end if;
  end if;

  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>50 then raise exception 'empty order'; end if;
  select data into s from public.settings where id=1;
  v_email:=lower(trim(coalesce(p_customer->>'email',''))); v_phone:=trim(coalesce(p_customer->>'phone',''));
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce((it->>'gift')::boolean,false) then
      if p_mode<>'online' then raise exception 'gift cards online only'; end if;
      amt:=(it->>'amount')::numeric;
      if amt not in(25,50,75,100,150,200) then raise exception 'bad gift amount'; end if;
      sub:=sub+amt; lines:=lines||jsonb_build_object('productId',null,'name','Maison Éclat Gift Card','price',amt,'qty',1,'category','gift-cards');
      gifts:=gifts||it;
    else
      n:=(it->>'qty')::int;
      if n is null or n<1 or n>100 then raise exception 'bad quantity'; end if;
      select * into p from public.products where id=it->>'productId' for update;
      if not found or (p.hidden and p_mode='online') then raise exception 'Product not available'; end if;
      opt:=nullif(trim(coalesce(it->>'option','')),'');
      idx:=null;
      if jsonb_array_length(coalesce(p.options,'[]'))>0 then
        if opt is null then raise exception '%: please choose an option', p.name; end if;
        select (o.ord-1)::int, coalesce((o.v->>'stock')::int,0) into idx, ostock
          from jsonb_array_elements(p.options) with ordinality o(v,ord) where o.v->>'name'=opt limit 1;
        if idx is null then raise exception '%: option not available', p.name; end if;
        if ostock<n then raise exception '% (%): only % left', p.name, opt, ostock; end if;
        update public.products set options=jsonb_set(options,array[idx::text,'stock'],to_jsonb(ostock-n)), stock=greatest(stock-n,0) where id=p.id;
      else
        opt:=null;
        if p.stock<n then raise exception '%: only % left', p.name, p.stock; end if;
        update public.products set stock=stock-n where id=p.id;
      end if;
      amt:=case when p."salePrice" is not null and p."salePrice"<p.price and (coalesce(p."saleEnds",'')='' or p."saleEnds"::date>=current_date) then p."salePrice" else p.price end;
      ld:=0;
      if p_mode<>'online' then ld:=round(least(greatest(coalesce((it->>'disc')::numeric,0),0),amt*n),2); end if;
      ldisc:=ldisc+ld; sub:=sub+amt*n;
      lines:=lines||jsonb_build_object('productId',p.id,'name',p.name||coalesce(' — '||opt,''),'option',opt,'price',amt,'qty',n,'cost',p.cost,'disc',ld,'sku',coalesce(p.sku,''),'category',p.category);
    end if;
  end loop;
  if p_mode='online' and p_code is not null and trim(p_code)<>'' then
    select * into pr from public.promos where upper(code)=upper(trim(p_code)) and active
      and (ends='' or ends is null or ends::date>=current_date) and (starts='' or starts is null or starts::date<=current_date) for update;
    if not found then raise exception 'This discount code is not valid'; end if;
    if pr."maxUses" is not null and pr.uses>=pr."maxUses" then raise exception 'This discount code has been fully used'; end if;
    if pr."minOrder" is not null and sub<pr."minOrder" then raise exception 'This code needs an order of at least %', pr."minOrder"; end if;
    if coalesce(pr."oncePerCustomer",false) and exists(select 1 from public.orders o join public.customers c on c.id=o."customerId"
         where upper(o.code)=upper(pr.code) and ((v_email<>'' and lower(c.email)=v_email) or (v_phone<>'' and c.phone=v_phone))) then
      raise exception 'You have already used this discount code'; end if;
    disc:=round(case when pr.type='percent' then sub*pr.value/100 else least(pr.value,sub) end,2);
    update public.promos set uses=uses+1 where id=pr.id;
  elsif p_mode<>'online' then disc:=least(greatest(coalesce((p_extra->>'discount')::numeric,0),0)+ldisc,sub);
  end if;
  if p_mode<>'store' then
    zfee:=coalesce((s->>'shipping')::numeric,0);
    if jsonb_array_length(coalesce(s->'zones','[]'))>0 then
      select v into z from jsonb_array_elements(s->'zones') v where v->>'name'=coalesce(p_customer->>'zone','') limit 1;
      if z is null then raise exception 'Please choose a delivery area'; end if;
      zname:=z->>'name'; zfee:=coalesce((z->>'fee')::numeric,0);
    end if;
    ship:=case when sub-disc>=coalesce((s->>'freeShipping')::numeric,0) then 0 else zfee end;
    cod:=coalesce((s->>'codFee')::numeric,0);
  end if;
  total:=sub-disc+ship+cod;
  -- gift card redemption
  v_gift:=nullif(trim(coalesce(p_extra->>'giftCode','')),'');
  if v_gift is not null then
    select * into g from public.gift_cards where upper(code)=upper(v_gift) for update;
    if not found then raise exception 'Gift card not found'; end if;
    if coalesce(g.expires,'')<>'' and g.expires::date<current_date then raise exception 'This gift card has expired'; end if;
    if coalesce(g.balance,0)<=0 then raise exception 'This gift card has no balance left'; end if;
    gused:=least(g.balance,total);
    update public.gift_cards set balance=balance-gused where code=g.code;
  end if;
  due:=total-gused;
  if p_mode='store' then
    if jsonb_typeof(p_extra->'payments')='array' and jsonb_array_length(p_extra->'payments')>0 then pays:=p_extra->'payments';
    else pays:=jsonb_build_array(jsonb_build_object('method',coalesce(p_extra->>'payment','Cash'),'amount',due)); end if;
    select coalesce(sum((x->>'amount')::numeric),0) into paid from jsonb_array_elements(pays) x;
    if due>0 and paid<due then raise exception 'Payment is short by %', due-paid; end if;
    select string_agg(distinct x->>'method',' + ') into pay_txt from jsonb_array_elements(pays) x;
  else
    pay_txt:='Cash on delivery';
  end if;
  if gused>0 then pay_txt:=case when due>0 then pay_txt||' + Gift card' else 'Gift card' end; end if;
  if p_mode='online' and (v_email='' or v_phone='' or coalesce(p_customer->>'name','')='' or coalesce(p_customer->>'address','')='') then raise exception 'missing details'; end if;
  if coalesce(p_customer->>'name','')<>'' or v_phone<>'' then
    select id into cid from public.customers where (v_email<>'' and lower(email)=v_email) or (v_phone<>'' and phone=v_phone) limit 1;
    if cid is null then
      cid:='c'||substr(md5(random()::text),1,10);
      insert into public.customers(id,name,email,phone,city) values(cid,coalesce(nullif(p_customer->>'name',''),'Walk-in'),v_email,v_phone,coalesce(p_customer->>'city',''));
    else
      update public.customers set name=coalesce(nullif(p_customer->>'name',''),name), phone=coalesce(nullif(v_phone,''),phone), city=coalesce(nullif(p_customer->>'city',''),city) where id=cid;
    end if;
  end if;
  oid:='ME'||nextval('public.order_seq');
  insert into public.orders(id,"customerId",items,subtotal,discount,shipping,"codFee",total,status,channel,payment,address,note,code,zone,payments,received,"giftCode","giftUsed",staff,idempotency_key)
  values(oid,cid,lines,sub,disc,ship,cod,total,
    case when p_mode='store' then 'Delivered' else 'Pending' end,
    case p_mode when 'online' then 'Online' when 'store' then 'In-store' else 'Manual · '||coalesce(p_extra->>'source','Other') end,
    pay_txt,
    case when p_mode='store' then 'In store' else concat_ws(', ',nullif(p_customer->>'address',''),nullif(zname,''),nullif(p_customer->>'city',''),nullif(p_customer->>'zip','')) end,
    left(coalesce(p_extra->>'note',''),500), case when pr.id is not null then pr.code else '' end, zname,
    pays, nullif(p_extra->>'received','')::numeric, coalesce(g.code,''), gused,
    case when p_mode<>'online' then coalesce(auth.jwt()->>'email','') else '' end,
    v_idem);
  v_exp:=to_char(current_date + interval '1 year', 'YYYY-MM-DD');
  for it in select * from jsonb_array_elements(gifts) loop
    insert into public.gift_cards(code,amount,balance,"to","from",email,message,"orderId",expires)
    values('GC-'||upper(substr(md5(random()::text),1,8)),(it->>'amount')::numeric,(it->>'amount')::numeric,left(it->>'to',100),left(it->>'from',100),left(it->>'toEmail',200),left(it->>'message',500),oid,v_exp);
  end loop;
  return jsonb_build_object('id',oid,'total',total,'due',due,'giftUsed',gused,'giftBalance',case when g.code is null then null else g.balance-gused end,'shipping',ship,'zone',zname);
end $$;
alter function public.place_order(jsonb,jsonb,text,text,jsonb) set timezone='Asia/Jerusalem';
revoke all on function public.place_order(jsonb,jsonb,text,text,jsonb) from public;
grant execute on function public.place_order(jsonb,jsonb,text,text,jsonb) to anon, authenticated;

-- 6) Atomic order status & cancellation handler: prevents stock race conditions, overselling on reopen, and staff promo RLS crash
create or replace function public.toggle_cancel_order(p_order text, p_status text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  o public.orders; it jsonb; p public.products; g public.gift_cards; sign int:=0; q int; opt text; ostock int;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_status not in ('Pending','Paid','Shipped','Delivered','Returned','Cancelled') then
    raise exception 'Invalid status';
  end if;
  select * into o from public.orders where id=p_order for update;
  if not found then raise exception 'Order not found'; end if;
  if o.status=p_status then return jsonb_build_object('id',o.id,'status',o.status); end if;
  if jsonb_array_length(coalesce(o.returns,'[]'))>0 and (p_status='Cancelled' or o.status='Cancelled') then
    raise exception 'This order has returns — use Return / refund instead of cancelling';
  end if;

  if p_status='Cancelled' and o.status<>'Cancelled' then sign:=1;
  elsif o.status='Cancelled' and p_status<>'Cancelled' then sign:=-1;
  end if;

  if sign<>0 then
    -- Check sold gift cards before cancelling
    if sign=1 and exists(select 1 from public.gift_cards where "orderId"=o.id and coalesce("from",'')<>'Maison Éclat store credit' and coalesce(balance,0)<coalesce(amount,0)) then
      raise exception 'A gift card sold in this order has already been used and cannot be cancelled';
    end if;

    for it in select * from jsonb_array_elements(o.items) loop
      if it->>'productId' is not null then
        q:=coalesce((it->>'qty')::int,0);
        opt:=nullif(trim(coalesce(it->>'option','')),'');
        select * into p from public.products where id=it->>'productId' for update;
        if found then
          if opt is not null and jsonb_array_length(coalesce(p.options,'[]'))>0 then
            select coalesce((e->>'stock')::int,0) into ostock
              from jsonb_array_elements(p.options) e where e->>'name'=opt limit 1;
            if sign=-1 and coalesce(ostock,0)<q then
              raise exception '% (%): only % left in stock — cannot reopen this cancelled order', p.name, opt, coalesce(ostock,0);
            end if;
            update public.products set
              options=(
                select coalesce(jsonb_agg(
                  case when e->>'name'=opt
                    then jsonb_set(e,'{stock}',to_jsonb(greatest(coalesce((e->>'stock')::int,0)+sign*q,0)))
                    else e
                  end order by ord
                ),'[]')
                from jsonb_array_elements(options) with ordinality t(e,ord)
              ),
              stock=greatest(stock+sign*q,0)
            where id=p.id;
          else
            if sign=-1 and p.stock<q then
              raise exception '%: only % left in stock — cannot reopen this cancelled order', p.name, p.stock;
            end if;
            update public.products set stock=greatest(stock+sign*q,0) where id=p.id;
          end if;
        end if;
      end if;
    end loop;

    if coalesce(o.code,'')<>'' then
      update public.promos set uses=greatest(coalesce(uses,0)-sign,0) where upper(code)=upper(o.code);
    end if;

    update public.gift_cards
    set balance=case when sign=1 then 0 else coalesce(amount,0) end
    where "orderId"=o.id and coalesce("from",'')<>'Maison Éclat store credit';

    if coalesce(o."giftCode",'')<>'' and coalesce(o."giftUsed",0)>0 then
      select * into g from public.gift_cards where upper(code)=upper(o."giftCode") for update;
      if found then
        if sign=-1 and coalesce(g.balance,0)<coalesce(o."giftUsed",0) then
          raise exception 'Gift card % only has % left — cannot reopen this cancelled order', g.code, g.balance;
        end if;
        update public.gift_cards
        set balance=least(coalesce(amount,balance+sign*coalesce(o."giftUsed",0)), greatest(coalesce(balance,0)+sign*coalesce(o."giftUsed",0),0))
        where code=g.code;
      end if;
    end if;
  end if;

  update public.orders set status=p_status where id=o.id;
  return jsonb_build_object('id',o.id,'status',p_status);
end $$;
revoke all on function public.toggle_cancel_order(text,text) from public, anon;
grant execute on function public.toggle_cancel_order(text,text) to authenticated;

-- 7) Atomic process_return with built-in Store Credit gift card creation (prevents lost store credit on flaky networks)
create or replace function public.process_return(p_order text, p_items jsonb, p_method text default 'Cash', p_note text default '')
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  o public.orders; c public.customers; it jsonb; ln jsonb; i int; q int; done int; amt numeric:=0; one numeric;
  rec jsonb:='[]'; allback boolean:=true; k int; gcode text:=null; v_exp text;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into o from public.orders where id=p_order for update;
  if not found then raise exception 'Order not found'; end if;
  if o.status='Cancelled' then raise exception 'Cancelled orders cannot be returned'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    i:=(it->>'idx')::int; q:=(it->>'qty')::int;
    if q is null or q<1 then continue; end if;
    ln:=o.items->i; if ln is null then raise exception 'bad line'; end if;
    select coalesce(sum((r->>'qty')::int),0) into done from jsonb_array_elements(o.returns) ret, jsonb_array_elements(ret->'items') r where (r->>'idx')::int=i;
    if q>(ln->>'qty')::int-done then raise exception '%: only % can be returned', ln->>'name', (ln->>'qty')::int-done; end if;
    one:=(ln->>'price')::numeric-coalesce((ln->>'disc')::numeric,0)/(ln->>'qty')::numeric;
    amt:=amt+round(one*q,2);
    rec:=rec||jsonb_build_object('idx',i,'qty',q,'name',ln->>'name');
    if ln->>'productId' is not null then
      if coalesce(ln->>'option','')<>'' then
        update public.products set options=(select coalesce(jsonb_agg(case when e->>'name'=ln->>'option' then jsonb_set(e,'{stock}',to_jsonb(coalesce((e->>'stock')::int,0)+q)) else e end order by ord),'[]')
          from jsonb_array_elements(options) with ordinality t(e,ord)), stock=stock+q where id=ln->>'productId';
      else
        update public.products set stock=stock+q where id=ln->>'productId';
      end if;
    end if;
  end loop;
  if jsonb_array_length(rec)=0 then raise exception 'Nothing to return'; end if;
  if o.subtotal>0 and o.discount>0 then
    amt:=round(amt*(1-greatest(o.discount-(select coalesce(sum(coalesce((x->>'disc')::numeric,0)),0) from jsonb_array_elements(o.items) x),0)/o.subtotal),2);
  end if;
  amt:=least(amt,o.total-coalesce(o.refunded,0));
  if p_method='Store credit' and amt>0 then
    gcode:='GC-'||upper(substr(md5(random()::text||clock_timestamp()::text),1,8));
    v_exp:=to_char((now() at time zone 'Asia/Jerusalem')::date + interval '1 year', 'YYYY-MM-DD');
    if o."customerId" is not null then select * into c from public.customers where id=o."customerId"; end if;
    insert into public.gift_cards(code,amount,balance,"to","from",email,message,"orderId",expires)
    values(gcode,amt,amt,coalesce(c.name,''),'Maison Éclat store credit',coalesce(c.email,''),'Store credit for return on '||o.id,o.id,v_exp);
  end if;
  update public.orders set returns=returns||jsonb_build_object('date',(extract(epoch from now())*1000)::bigint,'items',rec,'amount',amt,'method',p_method,'note',left(coalesce(p_note,''),300),'by',coalesce(auth.jwt()->>'email',''),'giftCode',coalesce(gcode,'')),
    refunded=coalesce(refunded,0)+amt where id=o.id returning * into o;
  for k in 0..jsonb_array_length(o.items)-1 loop
    select coalesce(sum((r->>'qty')::int),0) into done from jsonb_array_elements(o.returns) ret, jsonb_array_elements(ret->'items') r where (r->>'idx')::int=k;
    if done<(o.items->k->>'qty')::int then allback:=false; end if;
  end loop;
  if allback then update public.orders set status='Returned' where id=o.id; end if;
  return jsonb_build_object('amount',amt,'allReturned',allback,'giftCode',gcode);
end $$;
alter function public.process_return(text,jsonb,text,text) set timezone='Asia/Jerusalem';
revoke all on function public.process_return(text,jsonb,text,text) from public, anon;
grant execute on function public.process_return(text,jsonb,text,text) to authenticated;

-- 8) Health check function for uptime monitoring
create or replace function public.health_check() returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('status','ok','timestamp',(extract(epoch from now())*1000)::bigint);
$$;
revoke all on function public.health_check() from public;
grant execute on function public.health_check() to anon, authenticated;

notify pgrst, 'reload schema';

-- ===================== ECLAT-UPGRADE-8.sql =====================
-- Maison Éclat upgrade 8:
-- 1) Gift cards bought in an order can only be used once that order is paid / delivered
--    (not while it is still unpaid cash-on-delivery, and never if it was cancelled)
-- 2) Manual orders (Instagram / WhatsApp / phone) can be prepaid (Whish / OMT / Bank transfer / Card / Cash):
--    no COD fee, saved as "Paid", nothing for the courier to collect
-- Requires ECLAT-UPGRADE-7.sql first. Safe to run more than once.
-- Paste ALL of it into Supabase → SQL Editor → New query → Run.

-- 1) Is this gift card still waiting for its purchase order to be paid?
create or replace function public.eclat_gift_waiting(p_order text, p_from text) returns boolean
language sql stable security definer set search_path=public as $$
  select coalesce(p_order,'')<>'' and coalesce(p_from,'')<>'Maison Éclat store credit' and exists(
    select 1 from public.orders o where o.id=p_order and (
      o.status='Cancelled'
      or (o.status in ('Pending','Shipped') and coalesce(o.payment,'Cash on delivery') like '%Cash on delivery%')
    ));
$$;
revoke all on function public.eclat_gift_waiting(text,text) from public, anon, authenticated;

create or replace function public.check_gift(p_code text) returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('code',code,'balance',balance,'expires',coalesce(expires,''),
    'waiting',public.eclat_gift_waiting("orderId","from"))
  from public.gift_cards
  where upper(code)=upper(trim(p_code)) limit 1;
$$;
alter function public.check_gift(text) set timezone='Asia/Jerusalem';
revoke all on function public.check_gift(text) from public;
grant execute on function public.check_gift(text) to anon, authenticated;

-- 2) place_order: blocks waiting gift cards + supports prepaid manual orders
create or replace function public.place_order(p_items jsonb, p_customer jsonb, p_code text default null, p_mode text default 'online', p_extra jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  s jsonb; it jsonb; p public.products; lines jsonb:='[]'; sub numeric:=0; disc numeric:=0; ldisc numeric:=0; ld numeric; ship numeric:=0; cod numeric:=0;
  pr public.promos; cid text; oid text; n int; amt numeric; gifts jsonb:='[]'; v_email text; v_phone text;
  opt text; idx int; ostock int; z jsonb; zname text:=''; zfee numeric;
  v_gift text; g public.gift_cards; gused numeric:=0; total numeric; due numeric; pays jsonb:='[]'; paid numeric; pay_txt text;
  v_idem text; ex_o public.orders; v_exp text; v_prepaid text;
begin
  if p_mode not in('online','store','manual') then raise exception 'bad mode'; end if;
  if p_mode<>'online' and not public.is_admin() then raise exception 'not allowed'; end if;

  v_idem:=left(nullif(trim(coalesce(p_extra->>'idempotencyKey','')),''),120);
  if v_idem is not null then
    select * into ex_o from public.orders where idempotency_key=v_idem limit 1;
    if found then
      return jsonb_build_object('id',ex_o.id,'total',ex_o.total,'due',ex_o.total-coalesce(ex_o."giftUsed",0),
        'giftUsed',ex_o."giftUsed",'giftBalance',null,'shipping',ex_o.shipping,'zone',ex_o.zone,'idempotent',true);
    end if;
  end if;

  -- prepaid manual order (customer already paid by Whish / OMT / transfer / card / cash)
  if p_mode='manual' then
    v_prepaid:=nullif(trim(coalesce(p_extra->>'payment','')),'');
    if v_prepaid='Cash on delivery' then v_prepaid:=null; end if;
    if v_prepaid is not null and v_prepaid not in ('Whish','OMT','Bank transfer','Card','Cash') then raise exception 'Unknown payment method'; end if;
  end if;

  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>50 then raise exception 'empty order'; end if;
  select data into s from public.settings where id=1;
  v_email:=lower(trim(coalesce(p_customer->>'email',''))); v_phone:=trim(coalesce(p_customer->>'phone',''));
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce((it->>'gift')::boolean,false) then
      if p_mode<>'online' then raise exception 'gift cards online only'; end if;
      amt:=(it->>'amount')::numeric;
      if amt not in(25,50,75,100,150,200) then raise exception 'bad gift amount'; end if;
      sub:=sub+amt; lines:=lines||jsonb_build_object('productId',null,'name','Maison Éclat Gift Card','price',amt,'qty',1,'category','gift-cards');
      gifts:=gifts||it;
    else
      n:=(it->>'qty')::int;
      if n is null or n<1 or n>100 then raise exception 'bad quantity'; end if;
      select * into p from public.products where id=it->>'productId' for update;
      if not found or (p.hidden and p_mode='online') then raise exception 'Product not available'; end if;
      opt:=nullif(trim(coalesce(it->>'option','')),'');
      idx:=null;
      if jsonb_array_length(coalesce(p.options,'[]'))>0 then
        if opt is null then raise exception '%: please choose an option', p.name; end if;
        select (o.ord-1)::int, coalesce((o.v->>'stock')::int,0) into idx, ostock
          from jsonb_array_elements(p.options) with ordinality o(v,ord) where o.v->>'name'=opt limit 1;
        if idx is null then raise exception '%: option not available', p.name; end if;
        if ostock<n then raise exception '% (%): only % left', p.name, opt, ostock; end if;
        update public.products set options=jsonb_set(options,array[idx::text,'stock'],to_jsonb(ostock-n)), stock=greatest(stock-n,0) where id=p.id;
      else
        opt:=null;
        if p.stock<n then raise exception '%: only % left', p.name, p.stock; end if;
        update public.products set stock=stock-n where id=p.id;
      end if;
      amt:=case when p."salePrice" is not null and p."salePrice"<p.price and (coalesce(p."saleEnds",'')='' or p."saleEnds"::date>=current_date) then p."salePrice" else p.price end;
      ld:=0;
      if p_mode<>'online' then ld:=round(least(greatest(coalesce((it->>'disc')::numeric,0),0),amt*n),2); end if;
      ldisc:=ldisc+ld; sub:=sub+amt*n;
      lines:=lines||jsonb_build_object('productId',p.id,'name',p.name||coalesce(' — '||opt,''),'option',opt,'price',amt,'qty',n,'cost',p.cost,'disc',ld,'sku',coalesce(p.sku,''),'category',p.category);
    end if;
  end loop;
  if p_mode='online' and p_code is not null and trim(p_code)<>'' then
    select * into pr from public.promos where upper(code)=upper(trim(p_code)) and active
      and (ends='' or ends is null or ends::date>=current_date) and (starts='' or starts is null or starts::date<=current_date) for update;
    if not found then raise exception 'This discount code is not valid'; end if;
    if pr."maxUses" is not null and pr.uses>=pr."maxUses" then raise exception 'This discount code has been fully used'; end if;
    if pr."minOrder" is not null and sub<pr."minOrder" then raise exception 'This code needs an order of at least %', pr."minOrder"; end if;
    if coalesce(pr."oncePerCustomer",false) and exists(select 1 from public.orders o join public.customers c on c.id=o."customerId"
         where upper(o.code)=upper(pr.code) and ((v_email<>'' and lower(c.email)=v_email) or (v_phone<>'' and c.phone=v_phone))) then
      raise exception 'You have already used this discount code'; end if;
    disc:=round(case when pr.type='percent' then sub*pr.value/100 else least(pr.value,sub) end,2);
    update public.promos set uses=uses+1 where id=pr.id;
  elsif p_mode<>'online' then disc:=least(greatest(coalesce((p_extra->>'discount')::numeric,0),0)+ldisc,sub);
  end if;
  if p_mode<>'store' then
    zfee:=coalesce((s->>'shipping')::numeric,0);
    if jsonb_array_length(coalesce(s->'zones','[]'))>0 then
      select v into z from jsonb_array_elements(s->'zones') v where v->>'name'=coalesce(p_customer->>'zone','') limit 1;
      if z is null then raise exception 'Please choose a delivery area'; end if;
      zname:=z->>'name'; zfee:=coalesce((z->>'fee')::numeric,0);
    end if;
    ship:=case when sub-disc>=coalesce((s->>'freeShipping')::numeric,0) then 0 else zfee end;
    cod:=case when v_prepaid is not null then 0 else coalesce((s->>'codFee')::numeric,0) end;
  end if;
  total:=sub-disc+ship+cod;
  v_gift:=nullif(trim(coalesce(p_extra->>'giftCode','')),'');
  if v_gift is not null then
    select * into g from public.gift_cards where upper(code)=upper(v_gift) for update;
    if not found then raise exception 'Gift card not found'; end if;
    if coalesce(g.expires,'')<>'' and g.expires::date<current_date then raise exception 'This gift card has expired'; end if;
    if public.eclat_gift_waiting(g."orderId",g."from") then
      raise exception 'This gift card will work once order % is paid', g."orderId"; end if;
    if coalesce(g.balance,0)<=0 then raise exception 'This gift card has no balance left'; end if;
    gused:=least(g.balance,total);
    update public.gift_cards set balance=balance-gused where code=g.code;
  end if;
  due:=total-gused;
  if p_mode='store' then
    if jsonb_typeof(p_extra->'payments')='array' and jsonb_array_length(p_extra->'payments')>0 then pays:=p_extra->'payments';
    else pays:=jsonb_build_array(jsonb_build_object('method',coalesce(p_extra->>'payment','Cash'),'amount',due)); end if;
    select coalesce(sum((x->>'amount')::numeric),0) into paid from jsonb_array_elements(pays) x;
    if due>0 and paid<due then raise exception 'Payment is short by %', due-paid; end if;
    select string_agg(distinct x->>'method',' + ') into pay_txt from jsonb_array_elements(pays) x;
  elsif v_prepaid is not null then
    pay_txt:=v_prepaid;
    if due>0 then pays:=jsonb_build_array(jsonb_build_object('method',v_prepaid,'amount',due)); end if;
  else
    pay_txt:='Cash on delivery';
  end if;
  if gused>0 then pay_txt:=case when due>0 then pay_txt||' + Gift card' else 'Gift card' end; end if;
  if p_mode='online' and (v_email='' or v_phone='' or coalesce(p_customer->>'name','')='' or coalesce(p_customer->>'address','')='') then raise exception 'missing details'; end if;
  if coalesce(p_customer->>'name','')<>'' or v_phone<>'' then
    select id into cid from public.customers where (v_email<>'' and lower(email)=v_email) or (v_phone<>'' and phone=v_phone) limit 1;
    if cid is null then
      cid:='c'||substr(md5(random()::text),1,10);
      insert into public.customers(id,name,email,phone,city) values(cid,coalesce(nullif(p_customer->>'name',''),'Walk-in'),v_email,v_phone,coalesce(p_customer->>'city',''));
    else
      update public.customers set name=coalesce(nullif(p_customer->>'name',''),name), phone=coalesce(nullif(v_phone,''),phone), city=coalesce(nullif(p_customer->>'city',''),city) where id=cid;
    end if;
  end if;
  oid:='ME'||nextval('public.order_seq');
  insert into public.orders(id,"customerId",items,subtotal,discount,shipping,"codFee",total,status,channel,payment,address,note,code,zone,payments,received,"giftCode","giftUsed",staff,idempotency_key)
  values(oid,cid,lines,sub,disc,ship,cod,total,
    case when p_mode='store' then 'Delivered' when v_prepaid is not null or (p_mode='manual' and due<=0) then 'Paid' else 'Pending' end,
    case p_mode when 'online' then 'Online' when 'store' then 'In-store' else 'Manual · '||coalesce(p_extra->>'source','Other') end,
    pay_txt,
    case when p_mode='store' then 'In store' else concat_ws(', ',nullif(p_customer->>'address',''),nullif(zname,''),nullif(p_customer->>'city',''),nullif(p_customer->>'zip','')) end,
    left(coalesce(p_extra->>'note',''),500), case when pr.id is not null then pr.code else '' end, zname,
    pays, nullif(p_extra->>'received','')::numeric, coalesce(g.code,''), gused,
    case when p_mode<>'online' then coalesce(auth.jwt()->>'email','') else '' end,
    v_idem);
  v_exp:=to_char(current_date + interval '1 year', 'YYYY-MM-DD');
  for it in select * from jsonb_array_elements(gifts) loop
    insert into public.gift_cards(code,amount,balance,"to","from",email,message,"orderId",expires)
    values('GC-'||upper(substr(md5(random()::text),1,8)),(it->>'amount')::numeric,(it->>'amount')::numeric,left(it->>'to',100),left(it->>'from',100),left(it->>'toEmail',200),left(it->>'message',500),oid,v_exp);
  end loop;
  return jsonb_build_object('id',oid,'total',total,'due',due,'giftUsed',gused,'giftBalance',case when g.code is null then null else g.balance-gused end,'shipping',ship,'zone',zname);
end $$;
alter function public.place_order(jsonb,jsonb,text,text,jsonb) set timezone='Asia/Jerusalem';
revoke all on function public.place_order(jsonb,jsonb,text,text,jsonb) from public;
grant execute on function public.place_order(jsonb,jsonb,text,text,jsonb) to anon, authenticated;

-- ===================== ECLAT-UPGRADE-9.sql =====================
-- Maison Éclat upgrade 9: FIFO Inventory Batches & Exact Batch Costing
-- 1) inventory_batches table (with RLS) + opening-stock backfill for existing products
-- 2) receive_batch() RPC to add a new stock batch with cost and supplier/note
-- 3) place_order() consumes oldest batches first (FIFO) and records exact cost & batch IDs on each order line
-- 4) toggle_cancel_order() and process_return() restore/deduct those exact batches atomically
-- Requires ECLAT-UPGRADE-8.sql first. Safe to run more than once.
-- Paste ALL of it into Supabase → SQL Editor → New query → Run.

-- 1) FIFO batches table
create table if not exists public.inventory_batches (
  id text primary key,
  product_id text not null references public.products(id) on delete cascade,
  option_name text default '',
  qty_in int not null check (qty_in > 0),
  qty_left int not null check (qty_left >= 0),
  unit_cost numeric not null check (unit_cost >= 0),
  note text default '',
  received_at bigint not null default (extract(epoch from now())*1000)::bigint
);
create index if not exists inv_batches_fifo_idx
  on public.inventory_batches(product_id, option_name, received_at, id);

alter table public.inventory_batches enable row level security;
drop policy if exists inv_batches_admin_all on public.inventory_batches;
create policy inv_batches_admin_all on public.inventory_batches
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Backfill opening batches for existing stock (only if product has no batches yet)
do $$
declare
  p public.products;
  op jsonb;
  oq int;
begin
  for p in select * from public.products loop
    if exists(select 1 from public.inventory_batches where product_id=p.id) then continue; end if;
    if jsonb_array_length(coalesce(p.options,'[]'))>0 then
      for op in select * from jsonb_array_elements(p.options) loop
        oq:=coalesce((op->>'stock')::int,0);
        if oq>0 then
          insert into public.inventory_batches(id,product_id,option_name,qty_in,qty_left,unit_cost,note,received_at)
          values('b'||substr(md5(p.id||':'||coalesce(op->>'name','')||':'||clock_timestamp()::text),1,12),
            p.id, coalesce(op->>'name',''), oq, oq, coalesce(p.cost,0), 'Opening stock', coalesce(p.created,(extract(epoch from now())*1000)::bigint));
        end if;
      end loop;
    elsif coalesce(p.stock,0)>0 then
      insert into public.inventory_batches(id,product_id,option_name,qty_in,qty_left,unit_cost,note,received_at)
      values('b'||substr(md5(p.id||':'||clock_timestamp()::text),1,12),
        p.id, '', p.stock, p.stock, coalesce(p.cost,0), 'Opening stock', coalesce(p.created,(extract(epoch from now())*1000)::bigint));
    end if;
  end loop;
end $$;

-- 2) Receive a new inventory batch atomically
create or replace function public.receive_batch(
  p_product text,
  p_option text default '',
  p_qty int default 1,
  p_cost numeric default 0,
  p_note text default ''
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  p public.products;
  opt text:=coalesce(trim(p_option),'');
  bid text;
  idx int;
  ostock int;
  now_ms bigint:=(extract(epoch from now())*1000)::bigint;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_qty is null or p_qty<1 or p_qty>100000 then raise exception 'Quantity must be at least 1'; end if;
  if p_cost is null or p_cost<0 then raise exception 'Cost cannot be negative'; end if;

  select * into p from public.products where id=p_product for update;
  if not found then raise exception 'Product not found'; end if;

  if jsonb_array_length(coalesce(p.options,'[]'))>0 then
    if opt='' then raise exception 'Please choose an option'; end if;
    select (o.ord-1)::int, coalesce((o.v->>'stock')::int,0) into idx, ostock
      from jsonb_array_elements(p.options) with ordinality o(v,ord) where o.v->>'name'=opt limit 1;
    if idx is null then raise exception 'Option not available'; end if;
    update public.products
      set options=jsonb_set(options,array[idx::text,'stock'],to_jsonb(ostock+p_qty)),
          stock=coalesce(stock,0)+p_qty,
          cost=p_cost
      where id=p.id;
  else
    opt:='';
    update public.products
      set stock=coalesce(stock,0)+p_qty,
          cost=p_cost
      where id=p.id;
  end if;

  bid:='b'||substr(md5(p.id||':'||opt||':'||clock_timestamp()::text||random()::text),1,12);
  insert into public.inventory_batches(id,product_id,option_name,qty_in,qty_left,unit_cost,note,received_at)
  values(bid,p.id,opt,p_qty,p_qty,p_cost,left(trim(coalesce(p_note,'')),200),now_ms);

  return jsonb_build_object('id',bid,'productId',p.id,'option',opt,'qty',p_qty,'unitCost',p_cost,'receivedAt',now_ms);
end $$;
revoke all on function public.receive_batch(text,text,int,numeric,text) from public, anon;
grant execute on function public.receive_batch(text,text,int,numeric,text) to authenticated;

-- 3) place_order with FIFO batch consumption & exact unit cost snapshot
create or replace function public.place_order(p_items jsonb, p_customer jsonb, p_code text default null, p_mode text default 'online', p_extra jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  s jsonb; it jsonb; p public.products; lines jsonb:='[]'; sub numeric:=0; disc numeric:=0; ldisc numeric:=0; ld numeric; ship numeric:=0; cod numeric:=0;
  pr public.promos; cid text; oid text; n int; amt numeric; gifts jsonb:='[]'; v_email text; v_phone text;
  opt text; idx int; ostock int; z jsonb; zname text:=''; zfee numeric;
  v_gift text; g public.gift_cards; gused numeric:=0; total numeric; due numeric; pays jsonb:='[]'; paid numeric; pay_txt text;
  v_idem text; ex_o public.orders; v_exp text; v_prepaid text;
  b public.inventory_batches; rem int; take int; fifo_cost numeric; line_cost numeric; batch_allocs jsonb;
begin
  if p_mode not in('online','store','manual') then raise exception 'bad mode'; end if;
  if p_mode<>'online' and not public.is_admin() then raise exception 'not allowed'; end if;

  v_idem:=left(nullif(trim(coalesce(p_extra->>'idempotencyKey','')),''),120);
  if v_idem is not null then
    select * into ex_o from public.orders where idempotency_key=v_idem limit 1;
    if found then
      return jsonb_build_object('id',ex_o.id,'total',ex_o.total,'due',ex_o.total-coalesce(ex_o."giftUsed",0),
        'giftUsed',ex_o."giftUsed",'giftBalance',null,'shipping',ex_o.shipping,'zone',ex_o.zone,'idempotent',true);
    end if;
  end if;

  if p_mode='manual' then
    v_prepaid:=nullif(trim(coalesce(p_extra->>'payment','')),'');
    if v_prepaid='Cash on delivery' then v_prepaid:=null; end if;
    if v_prepaid is not null and v_prepaid not in ('Whish','OMT','Bank transfer','Card','Cash') then raise exception 'Unknown payment method'; end if;
  end if;

  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>50 then raise exception 'empty order'; end if;
  select data into s from public.settings where id=1;
  v_email:=lower(trim(coalesce(p_customer->>'email',''))); v_phone:=trim(coalesce(p_customer->>'phone',''));
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce((it->>'gift')::boolean,false) then
      if p_mode<>'online' then raise exception 'gift cards online only'; end if;
      amt:=(it->>'amount')::numeric;
      if amt not in(25,50,75,100,150,200) then raise exception 'bad gift amount'; end if;
      sub:=sub+amt; lines:=lines||jsonb_build_object('productId',null,'name','Maison Éclat Gift Card','price',amt,'qty',1,'category','gift-cards');
      gifts:=gifts||it;
    else
      n:=(it->>'qty')::int;
      if n is null or n<1 or n>100 then raise exception 'bad quantity'; end if;
      select * into p from public.products where id=it->>'productId' for update;
      if not found or (p.hidden and p_mode='online') then raise exception 'Product not available'; end if;
      opt:=nullif(trim(coalesce(it->>'option','')),'');
      idx:=null;
      if jsonb_array_length(coalesce(p.options,'[]'))>0 then
        if opt is null then raise exception '%: please choose an option', p.name; end if;
        select (o.ord-1)::int, coalesce((o.v->>'stock')::int,0) into idx, ostock
          from jsonb_array_elements(p.options) with ordinality o(v,ord) where o.v->>'name'=opt limit 1;
        if idx is null then raise exception '%: option not available', p.name; end if;
        if ostock<n then raise exception '% (%): only % left', p.name, opt, ostock; end if;
        update public.products set options=jsonb_set(options,array[idx::text,'stock'],to_jsonb(ostock-n)), stock=greatest(stock-n,0) where id=p.id;
      else
        opt:=null;
        if p.stock<n then raise exception '%: only % left', p.name, p.stock; end if;
        update public.products set stock=stock-n where id=p.id;
      end if;

      -- FIFO batch deduction
      rem:=n; fifo_cost:=0; batch_allocs:='[]';
      for b in select * from public.inventory_batches
        where product_id=p.id and coalesce(option_name,'')=coalesce(opt,'') and qty_left>0
        order by received_at asc, id asc for update
      loop
        exit when rem<=0;
        take:=least(b.qty_left,rem);
        update public.inventory_batches set qty_left=qty_left-take where id=b.id;
        fifo_cost:=fifo_cost + take * coalesce(b.unit_cost,0);
        batch_allocs:=batch_allocs || jsonb_build_object('batchId',b.id,'qty',take,'cost',b.unit_cost);
        rem:=rem-take;
      end loop;
      if rem>0 and p.cost is not null then
        fifo_cost:=fifo_cost + rem * p.cost;
      end if;
      if jsonb_array_length(batch_allocs)>0 or p.cost is not null then
        line_cost:=round(fifo_cost / n, 4);
      else
        line_cost:=null;
      end if;

      amt:=case when p."salePrice" is not null and p."salePrice"<p.price and (coalesce(p."saleEnds",'')='' or p."saleEnds"::date>=current_date) then p."salePrice" else p.price end;
      ld:=0;
      if p_mode<>'online' then ld:=round(least(greatest(coalesce((it->>'disc')::numeric,0),0),amt*n),2); end if;
      ldisc:=ldisc+ld; sub:=sub+amt*n;
      lines:=lines||jsonb_build_object('productId',p.id,'name',p.name||coalesce(' — '||opt,''),'option',opt,'price',amt,'qty',n,'cost',line_cost,'batches',batch_allocs,'disc',ld,'sku',coalesce(p.sku,''),'category',p.category);
    end if;
  end loop;
  if p_mode='online' and p_code is not null and trim(p_code)<>'' then
    select * into pr from public.promos where upper(code)=upper(trim(p_code)) and active
      and (ends='' or ends is null or ends::date>=current_date) and (starts='' or starts is null or starts::date<=current_date) for update;
    if not found then raise exception 'This discount code is not valid'; end if;
    if pr."maxUses" is not null and pr.uses>=pr."maxUses" then raise exception 'This discount code has been fully used'; end if;
    if pr."minOrder" is not null and sub<pr."minOrder" then raise exception 'This code needs an order of at least %', pr."minOrder"; end if;
    if coalesce(pr."oncePerCustomer",false) and exists(select 1 from public.orders o join public.customers c on c.id=o."customerId"
         where upper(o.code)=upper(pr.code) and ((v_email<>'' and lower(c.email)=v_email) or (v_phone<>'' and c.phone=v_phone))) then
      raise exception 'You have already used this discount code'; end if;
    disc:=round(case when pr.type='percent' then sub*pr.value/100 else least(pr.value,sub) end,2);
    update public.promos set uses=uses+1 where id=pr.id;
  elsif p_mode<>'online' then disc:=least(greatest(coalesce((p_extra->>'discount')::numeric,0),0)+ldisc,sub);
  end if;
  if p_mode<>'store' then
    zfee:=coalesce((s->>'shipping')::numeric,0);
    if jsonb_array_length(coalesce(s->'zones','[]'))>0 then
      select v into z from jsonb_array_elements(s->'zones') v where v->>'name'=coalesce(p_customer->>'zone','') limit 1;
      if z is null then raise exception 'Please choose a delivery area'; end if;
      zname:=z->>'name'; zfee:=coalesce((z->>'fee')::numeric,0);
    end if;
    ship:=case when sub-disc>=coalesce((s->>'freeShipping')::numeric,0) then 0 else zfee end;
    cod:=case when v_prepaid is not null then 0 else coalesce((s->>'codFee')::numeric,0) end;
  end if;
  total:=sub-disc+ship+cod;
  v_gift:=nullif(trim(coalesce(p_extra->>'giftCode','')),'');
  if v_gift is not null then
    select * into g from public.gift_cards where upper(code)=upper(v_gift) for update;
    if not found then raise exception 'Gift card not found'; end if;
    if coalesce(g.expires,'')<>'' and g.expires::date<current_date then raise exception 'This gift card has expired'; end if;
    if public.eclat_gift_waiting(g."orderId",g."from") then
      raise exception 'This gift card will work once order % is paid', g."orderId"; end if;
    if coalesce(g.balance,0)<=0 then raise exception 'This gift card has no balance left'; end if;
    gused:=least(g.balance,total);
    update public.gift_cards set balance=balance-gused where code=g.code;
  end if;
  due:=total-gused;
  if p_mode='store' then
    if jsonb_typeof(p_extra->'payments')='array' and jsonb_array_length(p_extra->'payments')>0 then pays:=p_extra->'payments';
    else pays:=jsonb_build_array(jsonb_build_object('method',coalesce(p_extra->>'payment','Cash'),'amount',due)); end if;
    select coalesce(sum((x->>'amount')::numeric),0) into paid from jsonb_array_elements(pays) x;
    if due>0 and paid<due then raise exception 'Payment is short by %', due-paid; end if;
    select string_agg(distinct x->>'method',' + ') into pay_txt from jsonb_array_elements(pays) x;
  elsif v_prepaid is not null then
    pay_txt:=v_prepaid;
    if due>0 then pays:=jsonb_build_array(jsonb_build_object('method',v_prepaid,'amount',due)); end if;
  else
    pay_txt:='Cash on delivery';
  end if;
  if gused>0 then pay_txt:=case when due>0 then pay_txt||' + Gift card' else 'Gift card' end; end if;
  if p_mode='online' and (v_email='' or v_phone='' or coalesce(p_customer->>'name','')='' or coalesce(p_customer->>'address','')='') then raise exception 'missing details'; end if;
  if coalesce(p_customer->>'name','')<>'' or v_phone<>'' then
    select id into cid from public.customers where (v_email<>'' and lower(email)=v_email) or (v_phone<>'' and phone=v_phone) limit 1;
    if cid is null then
      cid:='c'||substr(md5(random()::text),1,10);
      insert into public.customers(id,name,email,phone,city) values(cid,coalesce(nullif(p_customer->>'name',''),'Walk-in'),v_email,v_phone,coalesce(p_customer->>'city',''));
    else
      update public.customers set name=coalesce(nullif(p_customer->>'name',''),name), phone=coalesce(nullif(v_phone,''),phone), city=coalesce(nullif(p_customer->>'city',''),city) where id=cid;
    end if;
  end if;
  oid:='ME'||nextval('public.order_seq');
  insert into public.orders(id,"customerId",items,subtotal,discount,shipping,"codFee",total,status,channel,payment,address,note,code,zone,payments,received,"giftCode","giftUsed",staff,idempotency_key)
  values(oid,cid,lines,sub,disc,ship,cod,total,
    case when p_mode='store' then 'Delivered' when v_prepaid is not null or (p_mode='manual' and due<=0) then 'Paid' else 'Pending' end,
    case p_mode when 'online' then 'Online' when 'store' then 'In-store' else 'Manual · '||coalesce(p_extra->>'source','Other') end,
    pay_txt,
    case when p_mode='store' then 'In store' else concat_ws(', ',nullif(p_customer->>'address',''),nullif(zname,''),nullif(p_customer->>'city',''),nullif(p_customer->>'zip','')) end,
    left(coalesce(p_extra->>'note',''),500), case when pr.id is not null then pr.code else '' end, zname,
    pays, nullif(p_extra->>'received','')::numeric, coalesce(g.code,''), gused,
    case when p_mode<>'online' then coalesce(auth.jwt()->>'email','') else '' end,
    v_idem);
  v_exp:=to_char(current_date + interval '1 year', 'YYYY-MM-DD');
  for it in select * from jsonb_array_elements(gifts) loop
    insert into public.gift_cards(code,amount,balance,"to","from",email,message,"orderId",expires)
    values('GC-'||upper(substr(md5(random()::text),1,8)),(it->>'amount')::numeric,(it->>'amount')::numeric,left(it->>'to',100),left(it->>'from',100),left(it->>'toEmail',200),left(it->>'message',500),oid,v_exp);
  end loop;
  return jsonb_build_object('id',oid,'total',total,'due',due,'giftUsed',gused,'giftBalance',case when g.code is null then null else g.balance-gused end,'shipping',ship,'zone',zname);
end $$;
alter function public.place_order(jsonb,jsonb,text,text,jsonb) set timezone='Asia/Jerusalem';
revoke all on function public.place_order(jsonb,jsonb,text,text,jsonb) from public;
grant execute on function public.place_order(jsonb,jsonb,text,text,jsonb) to anon, authenticated;

-- 4) toggle_cancel_order: restore / re-deduct FIFO batches when cancelling / reopening
create or replace function public.toggle_cancel_order(p_order text, p_status text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  o public.orders; it jsonb; ba jsonb; p public.products; g public.gift_cards; sign int:=0; q int; opt text; ostock int;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_status not in ('Pending','Paid','Shipped','Delivered','Returned','Cancelled') then
    raise exception 'Invalid status';
  end if;
  select * into o from public.orders where id=p_order for update;
  if not found then raise exception 'Order not found'; end if;
  if o.status=p_status then return jsonb_build_object('id',o.id,'status',o.status); end if;
  if jsonb_array_length(coalesce(o.returns,'[]'))>0 and (p_status='Cancelled' or o.status='Cancelled') then
    raise exception 'This order has returns — use Return / refund instead of cancelling';
  end if;

  if p_status='Cancelled' and o.status<>'Cancelled' then sign:=1;
  elsif o.status='Cancelled' and p_status<>'Cancelled' then sign:=-1;
  end if;

  if sign<>0 then
    if sign=1 and exists(select 1 from public.gift_cards where "orderId"=o.id and coalesce("from",'')<>'Maison Éclat store credit' and coalesce(balance,0)<coalesce(amount,0)) then
      raise exception 'A gift card sold in this order has already been used and cannot be cancelled';
    end if;

    for it in select * from jsonb_array_elements(o.items) loop
      if it->>'productId' is not null then
        q:=coalesce((it->>'qty')::int,0);
        opt:=nullif(trim(coalesce(it->>'option','')),'');
        select * into p from public.products where id=it->>'productId' for update;
        if found then
          if opt is not null and jsonb_array_length(coalesce(p.options,'[]'))>0 then
            select coalesce((e->>'stock')::int,0) into ostock
              from jsonb_array_elements(p.options) e where e->>'name'=opt limit 1;
            if sign=-1 and coalesce(ostock,0)<q then
              raise exception '% (%): only % left in stock — cannot reopen this cancelled order', p.name, opt, coalesce(ostock,0);
            end if;
            update public.products set
              options=(
                select coalesce(jsonb_agg(
                  case when e->>'name'=opt
                    then jsonb_set(e,'{stock}',to_jsonb(greatest(coalesce((e->>'stock')::int,0)+sign*q,0)))
                    else e
                  end order by ord
                ),'[]')
                from jsonb_array_elements(options) with ordinality t(e,ord)
              ),
              stock=greatest(stock+sign*q,0)
            where id=p.id;
          else
            if sign=-1 and p.stock<q then
              raise exception '%: only % left in stock — cannot reopen this cancelled order', p.name, p.stock;
            end if;
            update public.products set stock=greatest(stock+sign*q,0) where id=p.id;
          end if;
          for ba in select * from jsonb_array_elements(coalesce(it->'batches','[]')) loop
            update public.inventory_batches
              set qty_left=least(qty_in, greatest(qty_left + sign * coalesce((ba->>'qty')::int,0), 0))
              where id=ba->>'batchId';
          end loop;
        end if;
      end if;
    end loop;

    if coalesce(o.code,'')<>'' then
      update public.promos set uses=greatest(coalesce(uses,0)-sign,0) where upper(code)=upper(o.code);
    end if;

    update public.gift_cards
    set balance=case when sign=1 then 0 else coalesce(amount,0) end
    where "orderId"=o.id and coalesce("from",'')<>'Maison Éclat store credit';

    if coalesce(o."giftCode",'')<>'' and coalesce(o."giftUsed",0)>0 then
      select * into g from public.gift_cards where upper(code)=upper(o."giftCode") for update;
      if found then
        if sign=-1 and coalesce(g.balance,0)<coalesce(o."giftUsed",0) then
          raise exception 'Gift card % only has % left — cannot reopen this cancelled order', g.code, g.balance;
        end if;
        update public.gift_cards
        set balance=least(coalesce(amount,balance+sign*coalesce(o."giftUsed",0)), greatest(coalesce(balance,0)+sign*coalesce(o."giftUsed",0),0))
        where code=g.code;
      end if;
    end if;
  end if;

  update public.orders set status=p_status where id=o.id;
  return jsonb_build_object('id',o.id,'status',p_status);
end $$;
revoke all on function public.toggle_cancel_order(text,text) from public, anon;
grant execute on function public.toggle_cancel_order(text,text) to authenticated;

-- 5) process_return: restore returned units to their original FIFO batches
create or replace function public.process_return(p_order text, p_items jsonb, p_method text default 'Cash', p_note text default '')
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  o public.orders; c public.customers; it jsonb; ln jsonb; ba jsonb; i int; q int; done int; amt numeric:=0; one numeric;
  rec jsonb:='[]'; allback boolean:=true; k int; gcode text:=null; v_exp text; rem int; put_back int;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into o from public.orders where id=p_order for update;
  if not found then raise exception 'Order not found'; end if;
  if o.status='Cancelled' then raise exception 'Cancelled orders cannot be returned'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    i:=(it->>'idx')::int; q:=(it->>'qty')::int;
    if q is null or q<1 then continue; end if;
    ln:=o.items->i; if ln is null then raise exception 'bad line'; end if;
    select coalesce(sum((r->>'qty')::int),0) into done from jsonb_array_elements(o.returns) ret, jsonb_array_elements(ret->'items') r where (r->>'idx')::int=i;
    if q>(ln->>'qty')::int-done then raise exception '%: only % can be returned', ln->>'name', (ln->>'qty')::int-done; end if;
    one:=(ln->>'price')::numeric-coalesce((ln->>'disc')::numeric,0)/(ln->>'qty')::numeric;
    amt:=amt+round(one*q,2);
    rec:=rec||jsonb_build_object('idx',i,'qty',q,'name',ln->>'name');
    if ln->>'productId' is not null then
      if coalesce(ln->>'option','')<>'' then
        update public.products set options=(select coalesce(jsonb_agg(case when e->>'name'=ln->>'option' then jsonb_set(e,'{stock}',to_jsonb(coalesce((e->>'stock')::int,0)+q)) else e end order by ord),'[]')
          from jsonb_array_elements(options) with ordinality t(e,ord)), stock=stock+q where id=ln->>'productId';
      else
        update public.products set stock=stock+q where id=ln->>'productId';
      end if;
      rem:=q;
      for ba in select * from jsonb_array_elements(coalesce(ln->'batches','[]')) loop
        exit when rem<=0;
        put_back:=least(rem, coalesce((ba->>'qty')::int,0));
        if put_back>0 then
          update public.inventory_batches
            set qty_left=least(qty_in, qty_left + put_back)
            where id=ba->>'batchId';
          rem:=rem-put_back;
        end if;
      end loop;
    end if;
  end loop;
  if jsonb_array_length(rec)=0 then raise exception 'Nothing to return'; end if;
  if o.subtotal>0 and o.discount>0 then
    amt:=round(amt*(1-greatest(o.discount-(select coalesce(sum(coalesce((x->>'disc')::numeric,0)),0) from jsonb_array_elements(o.items) x),0)/o.subtotal),2);
  end if;
  amt:=least(amt,o.total-coalesce(o.refunded,0));
  if p_method='Store credit' and amt>0 then
    gcode:='GC-'||upper(substr(md5(random()::text||clock_timestamp()::text),1,8));
    v_exp:=to_char((now() at time zone 'Asia/Jerusalem')::date + interval '1 year', 'YYYY-MM-DD');
    if o."customerId" is not null then select * into c from public.customers where id=o."customerId"; end if;
    insert into public.gift_cards(code,amount,balance,"to","from",email,message,"orderId",expires)
    values(gcode,amt,amt,coalesce(c.name,''),'Maison Éclat store credit',coalesce(c.email,''),'Store credit for return on '||o.id,o.id,v_exp);
  end if;
  update public.orders set returns=returns||jsonb_build_object('date',(extract(epoch from now())*1000)::bigint,'items',rec,'amount',amt,'method',p_method,'note',left(coalesce(p_note,''),300),'by',coalesce(auth.jwt()->>'email',''),'giftCode',coalesce(gcode,'')),
    refunded=coalesce(refunded,0)+amt where id=o.id returning * into o;
  for k in 0..jsonb_array_length(o.items)-1 loop
    select coalesce(sum((r->>'qty')::int),0) into done from jsonb_array_elements(o.returns) ret, jsonb_array_elements(ret->'items') r where (r->>'idx')::int=k;
    if done<(o.items->k->>'qty')::int then allback:=false; end if;
  end loop;
  if allback then update public.orders set status='Returned' where id=o.id; end if;
  return jsonb_build_object('amount',amt,'allReturned',allback,'giftCode',gcode);
end $$;
alter function public.process_return(text,jsonb,text,text) set timezone='Asia/Jerusalem';
revoke all on function public.process_return(text,jsonb,text,text) from public, anon;
grant execute on function public.process_return(text,jsonb,text,text) to authenticated;

notify pgrst, 'reload schema';

-- ===================== ECLAT-UPGRADE-10.sql =====================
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

-- ===================== ECLAT-UPGRADE-11.sql =====================
-- Maison Éclat upgrade 11: Security & Defense Hardening
-- 1) Column-level least privilege on products (hide cost & sku from anonymous storefront API)
-- 2) Rate limiting / brute-force protection on check_promo & check_gift
-- 3) Performance & DoS-resilience indexes on orders, audit_log, inventory_batches
-- Safe to run more than once. Paste ALL of it into Supabase -> SQL Editor -> New query -> Run.

-- 1) Hide wholesale cost & internal barcode (sku) from anonymous storefront reads
revoke select on public.products from anon;
grant select (
  id, name, category, price, "salePrice", "saleEnds",
  stock, options, "optionLabel", "isNew", best, hidden,
  images, description, created
) on public.products to anon;

-- 2) Brute-force / enumeration rate limit for public promo & gift card lookups
create table if not exists public.rpc_rate_limits (
  key text not null,
  at bigint not null
);
alter table public.rpc_rate_limits enable row level security;
revoke all on public.rpc_rate_limits from public, anon, authenticated;
create index if not exists rpc_rate_limits_key_at_idx on public.rpc_rate_limits(key, at);

create or replace function public.eclat_check_rate(p_key text, p_limit int default 20, p_window_ms bigint default 60000)
returns void language plpgsql security definer set search_path=public as $$
declare
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
  cnt int;
begin
  delete from public.rpc_rate_limits where at < now_ms - p_window_ms;
  select count(*) into cnt from public.rpc_rate_limits where key = p_key and at >= now_ms - p_window_ms;
  if cnt >= p_limit then
    raise exception 'Too many attempts, please wait a minute.';
  end if;
  insert into public.rpc_rate_limits(key, at) values (p_key, now_ms);
end $$;
revoke all on function public.eclat_check_rate(text, int, bigint) from public, anon, authenticated;

create or replace function public.check_promo(p_code text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  r record;
begin
  if length(v_code) < 2 or length(v_code) > 40 then return null; end if;
  perform public.eclat_check_rate('promo', 25, 60000);
  select code, type, value, "minOrder", "maxUses", uses, ends as expires, active
  into r
  from public.promos
  where upper(code) = v_code and active = true
  limit 1;
  if not found then return null; end if;
  return jsonb_build_object(
    'code', r.code, 'type', r.type, 'value', r.value,
    'minOrder', r."minOrder", 'maxUses', r."maxUses",
    'uses', r.uses, 'expires', r.expires, 'active', r.active
  );
end $$;
revoke all on function public.check_promo(text) from public;
grant execute on function public.check_promo(text) to anon, authenticated;

create or replace function public.check_gift(p_code text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  g record;
  o_status text;
  o_payment text;
  waiting boolean := false;
begin
  if length(v_code) < 4 or length(v_code) > 40 then return null; end if;
  perform public.eclat_check_rate('gift', 20, 60000);
  select code, balance, coalesce(expires, '') as expires, "orderId", coalesce("from", '') as src
  into g
  from public.gift_cards
  where upper(code) = v_code
  limit 1;
  if not found then return null; end if;
  if coalesce(g."orderId", '') <> '' and g.src <> 'Maison Éclat store credit' then
    select status, coalesce(payment, '') into o_status, o_payment
    from public.orders where id::text = g."orderId"::text limit 1;
    if found and (o_status = 'Cancelled' or (o_payment ilike '%Cash on delivery%' and o_status not in ('Paid', 'Delivered'))) then
      waiting := true;
    end if;
  end if;
  return jsonb_build_object('code', g.code, 'balance', g.balance, 'expires', g.expires, 'waiting', waiting);
end $$;
alter function public.check_gift(text) set timezone='Asia/Jerusalem';
revoke all on function public.check_gift(text) from public;
grant execute on function public.check_gift(text) to anon, authenticated;

-- 3) Performance & DoS-resilience indexes
create index if not exists orders_created_idx on public.orders(created desc);
create index if not exists orders_status_idx on public.orders(status);
do $$ begin
  execute 'create index if not exists audit_log_at_idx on public.audit_log(at desc)';
exception when undefined_table then null; end $$;
do $$ begin
  execute 'create index if not exists inventory_batches_prod_idx on public.inventory_batches(product_id, received_at)';
exception when undefined_table then null; end $$;

-- 4) Hardened place_order: dynamic gift card amounts (no 150/200) & no unauthenticated customer PII overwrite
create or replace function public.place_order(p_items jsonb, p_customer jsonb, p_code text default null, p_mode text default 'online', p_extra jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  s jsonb; it jsonb; p public.products; lines jsonb:='[]'; sub numeric:=0; disc numeric:=0; ldisc numeric:=0; ld numeric; ship numeric:=0; cod numeric:=0;
  pr public.promos; cid text; oid text; n int; amt numeric; gifts jsonb:='[]'; v_email text; v_phone text;
  opt text; idx int; ostock int; z jsonb; zname text:=''; zfee numeric;
  v_gift text; g public.gift_cards; gused numeric:=0; total numeric; due numeric; pays jsonb:='[]'; paid numeric; pay_txt text;
  v_idem text; ex_o public.orders; v_exp text; v_prepaid text;
  b public.inventory_batches; rem int; take int; fifo_cost numeric; line_cost numeric; batch_allocs jsonb;
  v_gift_amts text;
begin
  if p_mode not in('online','store','manual') then raise exception 'bad mode'; end if;
  if p_mode<>'online' and not public.is_admin() then raise exception 'not allowed'; end if;

  v_idem:=left(nullif(trim(coalesce(p_extra->>'idempotencyKey','')),''),120);
  if v_idem is not null then
    select * into ex_o from public.orders where idempotency_key=v_idem limit 1;
    if found then
      return jsonb_build_object('id',ex_o.id,'total',ex_o.total,'due',ex_o.total-coalesce(ex_o."giftUsed",0),
        'giftUsed',ex_o."giftUsed",'giftBalance',null,'shipping',ex_o.shipping,'zone',ex_o.zone,'idempotent',true);
    end if;
  end if;

  if p_mode='manual' then
    v_prepaid:=nullif(trim(coalesce(p_extra->>'payment','')),'');
    if v_prepaid='Cash on delivery' then v_prepaid:=null; end if;
    if v_prepaid is not null and v_prepaid not in ('Whish','OMT','Bank transfer','Card','Cash') then raise exception 'Unknown payment method'; end if;
  end if;

  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>50 then raise exception 'empty order'; end if;
  select data into s from public.settings where id=1;
  v_gift_amts:=coalesce(nullif(trim(s->'content'->>'giftAmounts'),''),'25,50,75,100');
  v_email:=lower(trim(coalesce(p_customer->>'email',''))); v_phone:=trim(coalesce(p_customer->>'phone',''));
  if p_mode='online' then
    perform public.eclat_check_rate('order_online', 30, 600000);
    if v_phone<>'' then perform public.eclat_check_rate('order_ph:'||regexp_replace(v_phone,'\D','','g'), 5, 600000); end if;
    if v_email<>'' then perform public.eclat_check_rate('order_em:'||v_email, 5, 600000); end if;
  end if;
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce((it->>'gift')::boolean,false) then
      if p_mode<>'online' then raise exception 'gift cards online only'; end if;
      amt:=(it->>'amount')::numeric;
      if amt is null or amt<=0 or not exists(
        select 1 from unnest(string_to_array(v_gift_amts,',')) x where trim(x) ~ '^[0-9]+(\.[0-9]+)?$' and trim(x)::numeric = amt
      ) then raise exception 'bad gift amount'; end if;
      sub:=sub+amt; lines:=lines||jsonb_build_object('productId',null,'name','Maison Éclat Gift Card','price',amt,'qty',1,'category','gift-cards');
      gifts:=gifts||it;
    else
      n:=(it->>'qty')::int;
      if n is null or n<1 or n>100 then raise exception 'bad quantity'; end if;
      select * into p from public.products where id=it->>'productId' for update;
      if not found or (p.hidden and p_mode='online') then raise exception 'Product not available'; end if;
      opt:=nullif(trim(coalesce(it->>'option','')),'');
      idx:=null;
      if jsonb_array_length(coalesce(p.options,'[]'))>0 then
        if opt is null then raise exception '%: please choose an option', p.name; end if;
        select (o.ord-1)::int, coalesce((o.v->>'stock')::int,0) into idx, ostock
          from jsonb_array_elements(p.options) with ordinality o(v,ord) where o.v->>'name'=opt limit 1;
        if idx is null then raise exception '%: option not available', p.name; end if;
        if ostock<n then raise exception '% (%): only % left', p.name, opt, ostock; end if;
        update public.products set options=jsonb_set(options,array[idx::text,'stock'],to_jsonb(ostock-n)), stock=greatest(stock-n,0) where id=p.id;
      else
        opt:=null;
        if p.stock<n then raise exception '%: only % left', p.name, p.stock; end if;
        update public.products set stock=stock-n where id=p.id;
      end if;

      rem:=n; fifo_cost:=0; batch_allocs:='[]';
      for b in select * from public.inventory_batches
        where product_id=p.id and coalesce(option_name,'')=coalesce(opt,'') and qty_left>0
        order by received_at asc, id asc for update
      loop
        exit when rem<=0;
        take:=least(b.qty_left,rem);
        update public.inventory_batches set qty_left=qty_left-take where id=b.id;
        fifo_cost:=fifo_cost + take * coalesce(b.unit_cost,0);
        batch_allocs:=batch_allocs || jsonb_build_object('batchId',b.id,'qty',take,'cost',b.unit_cost);
        rem:=rem-take;
      end loop;
      if rem>0 and p.cost is not null then
        fifo_cost:=fifo_cost + rem * p.cost;
      end if;
      if jsonb_array_length(batch_allocs)>0 or p.cost is not null then
        line_cost:=round(fifo_cost / n, 4);
      else
        line_cost:=null;
      end if;

      amt:=case when p."salePrice" is not null and p."salePrice"<p.price and (coalesce(p."saleEnds",'')='' or p."saleEnds"::date>=current_date) then p."salePrice" else p.price end;
      ld:=0;
      if p_mode<>'online' then ld:=round(least(greatest(coalesce((it->>'disc')::numeric,0),0),amt*n),2); end if;
      ldisc:=ldisc+ld; sub:=sub+amt*n;
      lines:=lines||jsonb_build_object('productId',p.id,'name',p.name||coalesce(' — '||opt,''),'option',opt,'price',amt,'qty',n,'cost',line_cost,'batches',batch_allocs,'disc',ld,'sku',coalesce(p.sku,''),'category',p.category);
    end if;
  end loop;
  if p_mode='online' and p_code is not null and trim(p_code)<>'' then
    select * into pr from public.promos where upper(code)=upper(trim(p_code)) and active
      and (ends='' or ends is null or ends::date>=current_date) and (starts='' or starts is null or starts::date<=current_date) for update;
    if not found then raise exception 'This discount code is not valid'; end if;
    if pr."maxUses" is not null and pr.uses>=pr."maxUses" then raise exception 'This discount code has been fully used'; end if;
    if pr."minOrder" is not null and sub<pr."minOrder" then raise exception 'This code needs an order of at least %', pr."minOrder"; end if;
    if coalesce(pr."oncePerCustomer",false) and exists(select 1 from public.orders o join public.customers c on c.id=o."customerId"
         where upper(o.code)=upper(pr.code) and ((v_email<>'' and lower(c.email)=v_email) or (v_phone<>'' and c.phone=v_phone))) then
      raise exception 'You have already used this discount code'; end if;
    disc:=round(case when pr.type='percent' then sub*pr.value/100 else least(pr.value,sub) end,2);
    update public.promos set uses=uses+1 where id=pr.id;
  elsif p_mode<>'online' then disc:=least(greatest(coalesce((p_extra->>'discount')::numeric,0),0)+ldisc,sub);
  end if;
  if p_mode<>'store' then
    zfee:=coalesce((s->>'shipping')::numeric,0);
    if jsonb_array_length(coalesce(s->'zones','[]'))>0 then
      select v into z from jsonb_array_elements(s->'zones') v where v->>'name'=coalesce(p_customer->>'zone','') limit 1;
      if z is null then raise exception 'Please choose a delivery area'; end if;
      zname:=z->>'name'; zfee:=coalesce((z->>'fee')::numeric,0);
    end if;
    ship:=case when sub-disc>=coalesce((s->>'freeShipping')::numeric,0) then 0 else zfee end;
    cod:=case when v_prepaid is not null then 0 else coalesce((s->>'codFee')::numeric,0) end;
  end if;
  total:=sub-disc+ship+cod;
  v_gift:=nullif(trim(coalesce(p_extra->>'giftCode','')),'');
  if v_gift is not null then
    select * into g from public.gift_cards where upper(code)=upper(v_gift) for update;
    if not found then raise exception 'Gift card not found'; end if;
    if coalesce(g.expires,'')<>'' and g.expires::date<current_date then raise exception 'This gift card has expired'; end if;
    if public.eclat_gift_waiting(g."orderId",g."from") then
      raise exception 'This gift card will work once order % is paid', g."orderId"; end if;
    if coalesce(g.balance,0)<=0 then raise exception 'This gift card has no balance left'; end if;
    gused:=least(g.balance,total);
    update public.gift_cards set balance=balance-gused where code=g.code;
  end if;
  due:=total-gused;
  if p_mode='store' then
    if jsonb_typeof(p_extra->'payments')='array' and jsonb_array_length(p_extra->'payments')>0 then pays:=p_extra->'payments';
    else pays:=jsonb_build_array(jsonb_build_object('method',coalesce(p_extra->>'payment','Cash'),'amount',due)); end if;
    select coalesce(sum((x->>'amount')::numeric),0) into paid from jsonb_array_elements(pays) x;
    if due>0 and paid<due then raise exception 'Payment is short by %', due-paid; end if;
    select string_agg(distinct x->>'method',' + ') into pay_txt from jsonb_array_elements(pays) x;
  elsif v_prepaid is not null then
    pay_txt:=v_prepaid;
    if due>0 then pays:=jsonb_build_array(jsonb_build_object('method',v_prepaid,'amount',due)); end if;
  else
    pay_txt:='Cash on delivery';
  end if;
  if gused>0 then pay_txt:=case when due>0 then pay_txt||' + Gift card' else 'Gift card' end; end if;
  if p_mode='online' and (v_email='' or v_phone='' or coalesce(p_customer->>'name','')='' or coalesce(p_customer->>'address','')='') then raise exception 'missing details'; end if;
  if coalesce(p_customer->>'name','')<>'' or v_phone<>'' then
    select id into cid from public.customers where (v_email<>'' and lower(email)=v_email) or (v_phone<>'' and phone=v_phone) limit 1;
    if cid is null then
      cid:='c'||substr(md5(random()::text),1,10);
      insert into public.customers(id,name,email,phone,city) values(cid,coalesce(nullif(p_customer->>'name',''),'Walk-in'),v_email,v_phone,coalesce(p_customer->>'city',''));
    elsif p_mode<>'online' then
      update public.customers set name=coalesce(nullif(p_customer->>'name',''),name), phone=coalesce(nullif(v_phone,''),phone), city=coalesce(nullif(p_customer->>'city',''),city) where id=cid;
    end if;
  end if;
  oid:='ME'||nextval('public.order_seq');
  insert into public.orders(id,"customerId",items,subtotal,discount,shipping,"codFee",total,status,channel,payment,address,note,code,zone,payments,received,"giftCode","giftUsed",staff,idempotency_key)
  values(oid,cid,lines,sub,disc,ship,cod,total,
    case when p_mode='store' then 'Delivered' when v_prepaid is not null or (p_mode='manual' and due<=0) then 'Paid' else 'Pending' end,
    case p_mode when 'online' then 'Online' when 'store' then 'In-store' else 'Manual · '||coalesce(p_extra->>'source','Other') end,
    pay_txt,
    case when p_mode='store' then 'In store' else concat_ws(', ',nullif(p_customer->>'address',''),nullif(zname,''),nullif(p_customer->>'city',''),nullif(p_customer->>'zip','')) end,
    left(coalesce(p_extra->>'note',''),500), case when pr.id is not null then pr.code else '' end, zname,
    pays, nullif(p_extra->>'received','')::numeric, coalesce(g.code,''), gused,
    case when p_mode<>'online' then coalesce(auth.jwt()->>'email','') else '' end,
    v_idem);
  v_exp:=to_char(current_date + interval '1 year', 'YYYY-MM-DD');
  for it in select * from jsonb_array_elements(gifts) loop
    insert into public.gift_cards(code,amount,balance,"to","from",email,message,"orderId",expires)
    values('GC-'||upper(substr(md5(random()::text),1,8)),(it->>'amount')::numeric,(it->>'amount')::numeric,left(it->>'to',100),left(it->>'from',100),left(it->>'toEmail',200),left(it->>'message',500),oid,v_exp);
  end loop;
  return jsonb_build_object('id',oid,'total',total,'due',due,'giftUsed',gused,'giftBalance',case when g.code is null then null else g.balance-gused end,'shipping',ship,'zone',zname);
end $$;
alter function public.place_order(jsonb,jsonb,text,text,jsonb) set timezone='Asia/Jerusalem';
revoke all on function public.place_order(jsonb,jsonb,text,text,jsonb) from public;
grant execute on function public.place_order(jsonb,jsonb,text,text,jsonb) to anon, authenticated;

-- 5) Restrict DELETE on orders, customers, and inventory_batches to owners only (staff can read/insert/update)
drop policy if exists "admin orders" on public.orders;
drop policy if exists orders_admin_rw on public.orders;
drop policy if exists orders_owner_del on public.orders;
create policy orders_admin_rw on public.orders for select to authenticated using (public.is_admin());
drop policy if exists orders_admin_ins on public.orders;
create policy orders_admin_ins on public.orders for insert to authenticated with check (public.is_admin());
drop policy if exists orders_admin_upd on public.orders;
create policy orders_admin_upd on public.orders for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy orders_owner_del on public.orders for delete to authenticated using (public.is_owner());

drop policy if exists "admin customers" on public.customers;
drop policy if exists customers_admin_rw on public.customers;
drop policy if exists customers_admin_ins on public.customers;
drop policy if exists customers_admin_upd on public.customers;
drop policy if exists customers_owner_del on public.customers;
create policy customers_admin_rw on public.customers for select to authenticated using (public.is_admin());
create policy customers_admin_ins on public.customers for insert to authenticated with check (public.is_admin());
create policy customers_admin_upd on public.customers for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy customers_owner_del on public.customers for delete to authenticated using (public.is_owner());

do $$ begin
  execute 'drop policy if exists inv_batches_admin_all on public.inventory_batches';
  execute 'drop policy if exists inv_batches_admin_sel on public.inventory_batches';
  execute 'drop policy if exists inv_batches_admin_ins on public.inventory_batches';
  execute 'drop policy if exists inv_batches_admin_upd on public.inventory_batches';
  execute 'drop policy if exists inv_batches_owner_del on public.inventory_batches';
  execute 'create policy inv_batches_admin_sel on public.inventory_batches for select to authenticated using (public.is_admin())';
  execute 'create policy inv_batches_admin_ins on public.inventory_batches for insert to authenticated with check (public.is_admin())';
  execute 'create policy inv_batches_admin_upd on public.inventory_batches for update to authenticated using (public.is_admin()) with check (public.is_admin())';
  execute 'create policy inv_batches_owner_del on public.inventory_batches for delete to authenticated using (public.is_owner())';
exception when undefined_table then null; end $$;

notify pgrst, 'reload schema';

-- ===================== ECLAT-UPGRADE-12.sql =====================
-- Maison Éclat upgrade 12: customer feedback on the storefront.
-- Customers send feedback from the website; it stays hidden until you approve it in the back office.
-- Safe to run more than once. Paste ALL of it into Supabase → SQL Editor → New query → Run.

create table if not exists public.feedback(
  id text primary key default ('f'||substr(md5(random()::text||clock_timestamp()::text),1,10)),
  name text not null check (char_length(name) between 1 and 60),
  rating int not null check (rating between 1 and 5),
  message text not null check (char_length(message) between 3 and 600),
  approved boolean not null default false,
  created bigint not null default (extract(epoch from now())*1000)::bigint
);
alter table public.feedback enable row level security;

-- anyone can SEND feedback, but it always starts hidden
drop policy if exists "anyone can send feedback" on public.feedback;
create policy "anyone can send feedback" on public.feedback for insert to anon, authenticated with check (approved=false);

-- the public can only READ feedback you approved
drop policy if exists "public reads approved feedback" on public.feedback;
create policy "public reads approved feedback" on public.feedback for select to anon, authenticated using (approved=true);

-- admins can see, approve, hide and delete everything
drop policy if exists "admin feedback" on public.feedback;
create policy "admin feedback" on public.feedback for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- visitors can never edit or delete
revoke all on public.feedback from anon;
grant select, insert on public.feedback to anon;
grant select, insert, update, delete on public.feedback to authenticated;

-- tidy the text, stop floods (10 per 10 minutes shop-wide) and skip exact duplicates
create or replace function public.eclat_feedback_guard() returns trigger language plpgsql set search_path=public as $$
begin
  new.name:=trim(new.name);
  new.message:=trim(new.message);
  if (select count(*) from public.feedback where created > (extract(epoch from now())*1000)::bigint - 600000) >= 10 then
    raise exception 'Too many messages right now, please try again later';
  end if;
  if exists(select 1 from public.feedback where lower(name)=lower(new.name) and lower(message)=lower(new.message)) then
    return null;
  end if;
  return new;
end $$;
revoke all on function public.eclat_feedback_guard() from public, anon, authenticated;
drop trigger if exists eclat_feedback_guard on public.feedback;
create trigger eclat_feedback_guard before insert on public.feedback for each row execute function public.eclat_feedback_guard();

notify pgrst, 'reload schema';

-- ===================== ECLAT-UPGRADE-13.sql =====================
-- Maison Éclat upgrade 13: "Track my order" for customers.
-- A customer types their order number AND the phone number they ordered with; only if both match do they see the
-- order's status, items, totals, courier and tracking number. Address, email and other customers' data are never returned.
-- Lookups are rate limited so nobody can guess order numbers. Safe to run more than once.
-- Paste ALL of it into Supabase → SQL Editor → New query → Run.

-- rate limiter (same helper as upgrade 11; created here too so this script works on its own)
create table if not exists public.rpc_rate_limits (
  key text not null,
  at bigint not null
);
alter table public.rpc_rate_limits enable row level security;
revoke all on public.rpc_rate_limits from public, anon, authenticated;
create index if not exists rpc_rate_limits_key_at_idx on public.rpc_rate_limits(key, at);

create or replace function public.eclat_check_rate(p_key text, p_limit int default 20, p_window_ms bigint default 60000)
returns void language plpgsql security definer set search_path=public as $$
declare
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
  cnt int;
begin
  delete from public.rpc_rate_limits where at < now_ms - p_window_ms;
  select count(*) into cnt from public.rpc_rate_limits where key = p_key and at >= now_ms - p_window_ms;
  if cnt >= p_limit then
    raise exception 'Too many attempts, please wait a minute.';
  end if;
  insert into public.rpc_rate_limits(key, at) values (p_key, now_ms);
end $$;
revoke all on function public.eclat_check_rate(text, int, bigint) from public, anon, authenticated;

create or replace function public.track_order(p_order text, p_phone text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  v_id text := upper(trim(coalesce(p_order, '')));
  v_ph text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  o record;
  c_ph text;
  its jsonb;
begin
  -- obviously invalid input: answer quickly without counting it as an attempt
  if length(v_id) < 3 or length(v_id) > 30 or length(v_ph) < 7 then return null; end if;

  perform public.eclat_check_rate('track', 25, 60000);                      -- whole shop
  perform public.eclat_check_rate('track_ph:' || right(v_ph, 8), 8, 600000); -- per phone number

  select * into o from public.orders where upper(id) = v_id limit 1;
  if not found then return null; end if;

  select regexp_replace(coalesce(phone, ''), '\D', '', 'g') into c_ph from public.customers where id = o."customerId";
  -- same answer ("not found") for a wrong order number and a wrong phone, so nothing can be learned by guessing
  if c_ph is null or length(c_ph) < 7 or right(c_ph, 8) <> right(v_ph, 8) then return null; end if;

  select coalesce(jsonb_agg(jsonb_build_object('name', x->>'name', 'qty', x->'qty', 'price', x->'price', 'option', x->>'option')), '[]'::jsonb)
    into its from jsonb_array_elements(coalesce(o.items, '[]'::jsonb)) x;

  return jsonb_build_object(
    'id', o.id, 'created', o.created, 'status', o.status, 'payment', o.payment, 'zone', o.zone,
    'items', its, 'subtotal', o.subtotal, 'discount', o.discount, 'shipping', o.shipping, 'codFee', o."codFee",
    'total', o.total, 'giftUsed', o."giftUsed",
    'courier', coalesce(o.courier, ''), 'tracking', coalesce(o.tracking, '')
  );
end $$;
revoke all on function public.track_order(text, text) from public;
grant execute on function public.track_order(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
