-- Las funciones internas no tienen que ser ejecutables sin sesion.
-- create_household, join_household y current_household_id las usa la app
-- autenticada y las politicas RLS. handle_new_user solo la dispara el trigger.

revoke execute on function public.handle_new_user() from public, anon, authenticated;

revoke execute on function public.current_household_id() from public, anon;
revoke execute on function public.create_household(text) from public, anon;
revoke execute on function public.join_household(text) from public, anon;

grant execute on function public.current_household_id() to authenticated;
grant execute on function public.create_household(text) to authenticated;
grant execute on function public.join_household(text) to authenticated;
