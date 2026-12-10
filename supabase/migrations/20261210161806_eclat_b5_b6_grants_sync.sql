-- B5 / B6 / Upgrade-11 column least-privilege enforcement:
-- Ensure anon only has column-level SELECT on products (hiding cost & sku),
-- table-level SELECT on settings & feedback, INSERT on feedback/messages/subscribers,
-- and authenticated has no TRUNCATE/REFERENCES/TRIGGER on public tables.

revoke all on all tables in schema public from anon;

grant select (
  id, name, category, price, "salePrice", "saleEnds",
  stock, options, "optionLabel", "isNew", best, hidden,
  images, description, created
) on public.products to anon;

grant select on public.settings to anon;
grant select, insert on public.feedback to anon;
grant insert on public.messages, public.subscribers to anon;

revoke truncate, references, trigger on all tables in schema public from authenticated;
revoke all on public.push_keys, public.rpc_rate_limits from anon, authenticated;
revoke insert, update, delete on public.audit_log from anon, authenticated;

do $$
begin
  execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
exception when undefined_function then null;
end $$;

notify pgrst, 'reload schema';
