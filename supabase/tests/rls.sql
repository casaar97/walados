-- Prueba de aislamiento entre hogares.
-- Crea dos hogares con un usuario cada uno, mete un gasto en cada uno y
-- comprueba que ninguno ve los del otro. Todo dentro de una transaccion que
-- termina en rollback: la base queda como estaba.
--
-- Uso:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls.sql

begin;

-- Dos usuarios falsos. El trigger de auth crea su perfil.
insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at, created_at, updated_at)
values
  ('11111111-1111-1111-1111-111111111111', 'ana@test.local',  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now(), now(), now()),
  ('22222222-2222-2222-2222-222222222222', 'bruno@test.local','00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now(), now(), now());

-- Dos hogares, cada usuario en el suyo.
insert into public.households (id, name)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Casa de Ana'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Casa de Bruno');

update public.profiles
   set household_id = case user_id
     when '11111111-1111-1111-1111-111111111111' then 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid
     else 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid
   end
 where user_id in ('11111111-1111-1111-1111-111111111111',
                   '22222222-2222-2222-2222-222222222222');

-- Un gasto en cada casa. Se insertan como superusuario, sin RLS.
insert into public.expenses (household_id, supplier, category, amount_cents)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Luz de Ana',   'luz',        5000),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Luz de Bruno', 'luz',        7000);

-- ---------------------------------------------------------------------------
-- Ana solo ve lo suyo.
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

do $$
declare
  visibles int;
  ajenos   int;
begin
  select count(*) into visibles from public.expenses;
  select count(*) into ajenos   from public.expenses where supplier = 'Luz de Bruno';

  if visibles <> 1 then
    raise exception 'FALLO: Ana ve % gastos, deberia ver 1', visibles;
  end if;
  if ajenos <> 0 then
    raise exception 'FALLO: Ana ve % gastos de Bruno', ajenos;
  end if;
  raise notice 'OK: Ana ve solo su gasto';
end $$;

-- Tampoco puede escribir en la casa de Bruno.
do $$
begin
  begin
    insert into public.expenses (household_id, supplier, amount_cents)
    values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Intruso', 100);
    raise exception 'FALLO: Ana pudo escribir en la casa de Bruno';
  exception
    when sqlstate '42501' then
      raise notice 'OK: escribir en otra casa esta bloqueado';
  end;
end $$;

-- ---------------------------------------------------------------------------
-- Bruno solo ve lo suyo.
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

do $$
declare
  visibles int;
  ajenos   int;
begin
  select count(*) into visibles from public.expenses;
  select count(*) into ajenos   from public.expenses where supplier = 'Luz de Ana';

  if visibles <> 1 then
    raise exception 'FALLO: Bruno ve % gastos, deberia ver 1', visibles;
  end if;
  if ajenos <> 0 then
    raise exception 'FALLO: Bruno ve % gastos de Ana', ajenos;
  end if;
  raise notice 'OK: Bruno ve solo su gasto';
end $$;

-- ---------------------------------------------------------------------------
-- Sin hogar no se ve nada.
-- ---------------------------------------------------------------------------
reset role;

insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at, created_at, updated_at)
values ('33333333-3333-3333-3333-333333333333', 'sinhogar@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now(), now(), now());

set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

do $$
declare
  visibles int;
begin
  select count(*) into visibles from public.expenses;
  if visibles <> 0 then
    raise exception 'FALLO: un usuario sin hogar ve % gastos', visibles;
  end if;
  raise notice 'OK: sin hogar no se ve nada';
end $$;

reset role;
rollback;

select 'Prueba de RLS completada' as resultado;
