-- B8: is_admin is only needed by RLS, which runs as authenticated. Drop PUBLIC and anon.
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

-- B11: keep the order insert non-blocking, but record a failed push instead of discarding it.
create or replace function public.eclat_notify_order()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare s text;
begin
  if new.channel is distinct from 'Online' then return new; end if;
  begin
    select hook_secret into s from public.push_keys where id=1;
    perform net.http_post(
      url:='https://izzohodncgildtvrjanl.supabase.co/functions/v1/push',
      headers:=jsonb_build_object('Content-Type','application/json','x-eclat-secret',s),
      body:=jsonb_build_object('id',new.id,'total',new.total,'zone',new.zone)
    );
  exception when others then
    -- never block the order; record why the alert was not sent
    begin
      insert into public.audit_log(at, actor, tbl, row_id, action, changes)
      values ((extract(epoch from now())*1000)::bigint, 'system', 'orders', new.id::text, 'push_failed',
              jsonb_build_object('error', sqlerrm, 'sqlstate', sqlstate));
    exception when others then null;
    end;
  end;
  return new;
end $function$;
