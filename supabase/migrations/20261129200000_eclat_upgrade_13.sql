-- Maison Éclat upgrade 13: "Track my order" for customers.
-- A customer types their order number AND the phone number they ordered with; only if both match do they see the
-- order's status, items, totals, courier and tracking number. Address, email and other customers' data are never returned.
-- Lookups are rate limited so nobody can guess order numbers. Safe to run more than once.
-- Paste ALL of it into Supabase → SQL Editor → New query → Run.

-- rate limiter (same helper as upgrade 11; created here too so this script works on its own)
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

create or replace function public.track_order(p_order text, p_phone text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  v_id text := upper(trim(coalesce(p_order, '')));
  v_ph text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  o record;
  c_ph text;
  its jsonb;
begin
  -- obviously invalid input: answer quickly without counting it as an attempt
  if length(v_id) < 3 or length(v_id) > 30 or length(v_ph) < 7 then return null; end if;

  perform public.eclat_check_rate('track', 25, 60000);                      -- whole shop
  perform public.eclat_check_rate('track_ph:' || right(v_ph, 8), 8, 600000); -- per phone number

  select * into o from public.orders where upper(id) = v_id limit 1;
  if not found then return null; end if;

  select regexp_replace(coalesce(phone, ''), '\D', '', 'g') into c_ph from public.customers where id = o."customerId";
  -- same answer ("not found") for a wrong order number and a wrong phone, so nothing can be learned by guessing
  if c_ph is null or length(c_ph) < 7 or right(c_ph, 8) <> right(v_ph, 8) then return null; end if;

  select coalesce(jsonb_agg(jsonb_build_object('name', x->>'name', 'qty', x->'qty', 'price', x->'price', 'option', x->>'option')), '[]'::jsonb)
    into its from jsonb_array_elements(coalesce(o.items, '[]'::jsonb)) x;

  return jsonb_build_object(
    'id', o.id, 'created', o.created, 'status', o.status, 'payment', o.payment, 'zone', o.zone,
    'items', its, 'subtotal', o.subtotal, 'discount', o.discount, 'shipping', o.shipping, 'codFee', o."codFee",
    'total', o.total, 'giftUsed', o."giftUsed",
    'courier', coalesce(o.courier, ''), 'tracking', coalesce(o.tracking, '')
  );
end $$;
revoke all on function public.track_order(text, text) from public;
grant execute on function public.track_order(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
