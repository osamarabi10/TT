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
update public.settings set data=jsonb_set(data,'{whatsapp}','"96181736192"') where id=1;

notify pgrst, 'reload schema';
