-- WaladOS · esquema inicial
-- Multiusuario por hogar. Todas las filas cuelgan de un household_id.
-- Las politicas RLS usan current_household_id() para no recursar sobre profiles.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Hogar y miembros
-- ---------------------------------------------------------------------------

create table public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'Mi casa',
  invite_code text not null unique default left(replace(gen_random_uuid()::text, '-', ''), 10),
  created_at  timestamptz not null default now()
);

create table public.profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  household_id uuid references public.households (id) on delete set null,
  full_name    text,
  created_at   timestamptz not null default now()
);

create or replace function public.current_household_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select household_id from public.profiles where user_id = auth.uid()
$$;

-- Cada usuario nuevo tiene su perfil, sin hogar todavia.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (user_id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (user_id) do nothing;
  return new;
end
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.create_household(house_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  hid uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  insert into public.households (name) values (coalesce(nullif(house_name, ''), 'Mi casa'))
  returning id into hid;
  update public.profiles set household_id = hid where user_id = auth.uid();
  return hid;
end
$$;

create or replace function public.join_household(code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  hid uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  select id into hid from public.households where invite_code = lower(trim(code));
  if hid is null then
    raise exception 'invalid invite code';
  end if;
  update public.profiles set household_id = hid where user_id = auth.uid();
  return hid;
end
$$;

-- ---------------------------------------------------------------------------
-- Datos del hogar
-- ---------------------------------------------------------------------------

create table public.contacts (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id()
               references public.households (id) on delete cascade,
  name         text not null,
  trade        text,
  phone        text,
  email        text,
  address      text,
  notes        text,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now()
);

create table public.invoices (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id()
               references public.households (id) on delete cascade,
  storage_path text not null,
  file_name    text,
  mime_type    text,
  size_bytes   bigint,
  supplier     text,
  invoice_date date,
  base_cents   integer,
  vat_cents    integer,
  total_cents  integer,
  currency     text not null default 'EUR',
  status       text not null default 'pending_review'
               check (status in ('pending_review', 'confirmed', 'failed')),
  extracted    jsonb,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now()
);

create table public.expenses (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id()
               references public.households (id) on delete cascade,
  supplier     text not null,
  description  text,
  category     text not null default 'otros',
  amount_cents integer not null check (amount_cents >= 0),
  currency     text not null default 'EUR',
  paid_at      date not null default current_date,
  due_date     date,
  status       text not null default 'paid' check (status in ('paid', 'pending')),
  recurrence   text not null default 'none'
               check (recurrence in ('none', 'monthly', 'quarterly', 'yearly')),
  invoice_id   uuid references public.invoices (id) on delete set null,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now()
);

create table public.chat_messages (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id()
               references public.households (id) on delete cascade,
  user_id      uuid default auth.uid(),
  role         text not null check (role in ('user', 'assistant')),
  content      text not null,
  created_at   timestamptz not null default now()
);

create table public.household_settings (
  household_id uuid primary key references public.households (id) on delete cascade,
  llm_provider text not null default 'openai',
  llm_model    text not null default 'gpt-4o-mini',
  updated_at   timestamptz not null default now()
);

create index on public.contacts (household_id, name);
create index on public.expenses (household_id, paid_at desc);
create index on public.invoices (household_id, created_at desc);
create index on public.chat_messages (household_id, created_at);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.households        enable row level security;
alter table public.profiles          enable row level security;
alter table public.contacts          enable row level security;
alter table public.invoices          enable row level security;
alter table public.expenses          enable row level security;
alter table public.chat_messages     enable row level security;
alter table public.household_settings enable row level security;

create policy "own household" on public.households
  for all to authenticated
  using (id = public.current_household_id())
  with check (id = public.current_household_id());

create policy "members of my household" on public.profiles
  for select to authenticated
  using (household_id is not null and household_id = public.current_household_id());

create policy "update own profile" on public.profiles
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "own rows" on public.contacts
  for all to authenticated
  using (household_id = public.current_household_id())
  with check (household_id = public.current_household_id());

create policy "own rows" on public.invoices
  for all to authenticated
  using (household_id = public.current_household_id())
  with check (household_id = public.current_household_id());

create policy "own rows" on public.expenses
  for all to authenticated
  using (household_id = public.current_household_id())
  with check (household_id = public.current_household_id());

create policy "own rows" on public.chat_messages
  for all to authenticated
  using (household_id = public.current_household_id())
  with check (household_id = public.current_household_id());

create policy "own settings" on public.household_settings
  for all to authenticated
  using (household_id = public.current_household_id())
  with check (household_id = public.current_household_id());

grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.households, public.profiles, public.contacts, public.invoices,
  public.expenses, public.chat_messages, public.household_settings
  to authenticated;

revoke all on
  public.households, public.profiles, public.contacts, public.invoices,
  public.expenses, public.chat_messages, public.household_settings
  from anon;

-- ---------------------------------------------------------------------------
-- Storage: bucket privado. Ruta = <household_id>/<fichero>
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('invoices', 'invoices', false)
on conflict (id) do nothing;

create policy "invoices read" on storage.objects
  for select to authenticated
  using (bucket_id = 'invoices' and (storage.foldername(name))[1] = public.current_household_id()::text);

create policy "invoices write" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'invoices' and (storage.foldername(name))[1] = public.current_household_id()::text);

create policy "invoices update" on storage.objects
  for update to authenticated
  using (bucket_id = 'invoices' and (storage.foldername(name))[1] = public.current_household_id()::text);

create policy "invoices delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'invoices' and (storage.foldername(name))[1] = public.current_household_id()::text);
