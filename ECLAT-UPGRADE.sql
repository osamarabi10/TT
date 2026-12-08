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
