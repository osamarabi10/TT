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
  oid:='LW'||nextval('public.order_seq');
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
insert into public.settings values(1,'{"currency":"$","freeShipping":75,"shipping":5,"codFee":0,"announcement":"Waterproof · Gold plated · Color guaranteed"}');
insert into public.promos values('pr1','WELCOME10','percent',10,true,0,'');
insert into public.products(id,name,category,price,"salePrice",stock,"isNew",best,description)
select v.*, 'Sample product — replace with the real description. Gold-plated, waterproof and color guaranteed.' from (values
('p1','Sample · Luna Pendant Necklace','necklaces',45,null::numeric,14,true,false),
('p2','Sample · Layered Chain Necklace','necklaces',59,null,6,false,true),
('p3','Sample · Pearl Drop Necklace','necklaces',49,null,0,false,false),
('p4','Sample · Tennis Bracelet','bracelets',65,null,9,false,true),
('p5','Sample · Fine Link Bracelet','bracelets',35,26,22,false,false),
('p6','Sample · Classic Bangle','bangles',42,null,11,true,false),
('p7','Sample · Twisted Bangle','bangles',46,null,3,false,false),
('p10','Sample · Charm Anklet','anklets',24,19,17,false,false),
('p11','Sample · Signet Ring','rings',32,null,12,false,true),
('p12','Sample · Stacking Ring Trio','rings',36,null,4,true,false),
('p13','Sample · Everyday Gift Set','sets',95,null,5,false,true),
('p14','Sample · Bridal Set','sets',125,98,2,false,false)) v;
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
