-- Rename the user-facing brand text inside public functions from "Maison Éclat" to "MONCLLÉRA".
-- Function bodies are rewritten in place (same signatures, same logic). No stored rows carry the old
-- strings yet (checked before this migration), so no data backfill is needed.
do $$
declare
  f record;
  d text;
begin
  for f in
    select p.oid, pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
  loop
    d := f.def;
    if strpos(d, 'Maison Éclat') > 0 then
      execute replace(d, 'Maison Éclat', 'MONCLLÉRA');
    end if;
  end loop;
end $$;
