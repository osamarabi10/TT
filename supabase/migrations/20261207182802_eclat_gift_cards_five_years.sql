do $$
declare r record; d text;
begin
  for r in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('place_order','process_return','eclat_gift_card_defaults') loop
    d := replace(pg_get_functiondef(r.oid), $q$interval '1 year'$q$, $q$interval '5 years'$q$);
    execute d;
  end loop;
end $$;
update public.gift_cards set expires = to_char((to_timestamp(created/1000.0) at time zone 'Asia/Jerusalem')::date + interval '5 years','YYYY-MM-DD') where coalesce("from",'') <> 'Maison Éclat store credit' or true;
select count(*) as cards, min(expires), max(expires) from public.gift_cards;
