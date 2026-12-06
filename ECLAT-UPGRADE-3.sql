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
  oid:='LW'||nextval('public.order_seq');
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
