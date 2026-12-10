-- Reverts the B8 revoke: RLS policies that anon storefront queries evaluate call is_admin() as anon.
grant execute on function public.is_admin() to public, anon, authenticated, service_role;
