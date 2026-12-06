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
