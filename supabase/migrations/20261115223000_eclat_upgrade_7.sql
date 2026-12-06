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
  oid:='LW'||nextval('public.order_seq');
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
