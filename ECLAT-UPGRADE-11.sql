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
