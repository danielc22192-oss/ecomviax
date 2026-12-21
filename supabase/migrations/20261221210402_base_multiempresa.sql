-- Fase 03, paso 1: base multiempresa (empresas, miembros, auditoría, uso).
-- Sin funciones de negocio. Todo dato pertenece a una empresa (empresa_id) y está protegido con RLS.
-- Decisiones: D04 (rol restringido sin BYPASSRLS + contexto de empresa por transacción), D13 (medición de uso).

-- ---------------------------------------------------------------------------
-- Esquema de ayudas y rol restringido del worker (D04)
-- ---------------------------------------------------------------------------
create schema if not exists app;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'ecomviax_worker') then
    -- Sin contraseña aquí: se fija fuera del repositorio cuando haga falta conectar de verdad.
    create role ecomviax_worker login nobypassrls noinherit nosuperuser nocreatedb nocreaterole;
  end if;
end $$;
-- Permite a postgres (dueño de las migraciones) asumir el rol en pruebas.
grant ecomviax_worker to postgres with set true;

-- Empresa activa de la transacción actual (la fija el worker con app.fijar_empresa).
create or replace function app.empresa_actual() returns uuid
language sql stable set search_path = ''
as $$ select nullif(current_setting('app.empresa_id', true), '')::uuid $$;

-- Fija la empresa SOLO para la transacción en curso (set_config con is_local = true).
create or replace function app.fijar_empresa(p_empresa uuid) returns void
language sql volatile set search_path = ''
as $$ select set_config('app.empresa_id', p_empresa::text, true) $$;

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------
create table public.empresas (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null check (length(btrim(nombre)) > 0),
  creada_en  timestamptz not null default now()
);

create table public.miembros (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  rol         text not null check (rol in ('propietario','admin','operador','lector')),
  creado_en   timestamptz not null default now(),
  unique (empresa_id, user_id)
);
create index miembros_user_idx on public.miembros (user_id);

create table public.auditoria (
  id          bigint generated always as identity primary key,
  empresa_id  uuid not null,
  actor_user  uuid,
  actor_rol_db text not null,
  accion      text not null,
  tabla       text not null,
  registro_id text,
  antes       jsonb,
  despues     jsonb,
  creada_en   timestamptz not null default now()
);
create index auditoria_empresa_idx on public.auditoria (empresa_id, creada_en desc);

create table public.uso_empresa (
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  periodo     date not null,
  metrica     text not null check (metrica in ('pedidos','mensajes','ia','almacenamiento','procesamiento')),
  cantidad    bigint not null default 0 check (cantidad >= 0),
  primary key (empresa_id, periodo, metrica)
);

-- ---------------------------------------------------------------------------
-- Ayudas de seguridad (SECURITY DEFINER con search_path vacío)
-- ---------------------------------------------------------------------------
create or replace function app.rol_en(p_empresa uuid) returns text
language sql stable security definer set search_path = ''
as $$ select rol from public.miembros where empresa_id = p_empresa and user_id = auth.uid() $$;

create or replace function app.es_admin_de(p_empresa uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(app.rol_en(p_empresa) in ('propietario','admin'), false) $$;

-- Auditoría: registra quién cambió qué. Corre como dueño para poder escribir aunque el actor no pueda.
create or replace function app.auditar() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_fila  jsonb := to_jsonb(coalesce(new, old));
  v_empresa uuid := coalesce((v_fila->>'empresa_id'), (v_fila->>'id'))::uuid;
begin
  insert into public.auditoria (empresa_id, actor_user, actor_rol_db, accion, tabla, registro_id, antes, despues)
  values (v_empresa, auth.uid(), session_user, tg_op, tg_table_name,
          v_fila->>'id',
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

create trigger auditar_empresas after insert or update or delete on public.empresas
  for each row execute function app.auditar();
create trigger auditar_miembros after insert or update or delete on public.miembros
  for each row execute function app.auditar();

-- La auditoría es de solo añadir: nadie modifica ni borra.
create or replace function app.auditoria_inmutable() returns trigger
language plpgsql set search_path = ''
as $$ begin raise exception 'la auditoría no se puede modificar ni borrar'; end $$;
create trigger auditoria_sin_cambios before update or delete on public.auditoria
  for each row execute function app.auditoria_inmutable();
create trigger auditoria_sin_truncar before truncate on public.auditoria
  for each statement execute function app.auditoria_inmutable();

-- Medición de uso por empresa (D13): suma al contador del mes de la empresa activa.
create or replace function app.registrar_uso(p_metrica text, p_cantidad bigint) returns void
language sql volatile set search_path = ''
as $$
  insert into public.uso_empresa (empresa_id, periodo, metrica, cantidad)
  values (app.empresa_actual(), date_trunc('month', now())::date, p_metrica, p_cantidad)
  on conflict (empresa_id, periodo, metrica)
  do update set cantidad = public.uso_empresa.cantidad + excluded.cantidad
$$;

-- ---------------------------------------------------------------------------
-- Permisos (cerrado por defecto) y RLS
-- ---------------------------------------------------------------------------
revoke all on public.empresas, public.miembros, public.auditoria, public.uso_empresa from public, anon, authenticated;
revoke all on schema app from public, anon;
revoke execute on all functions in schema app from public, anon;

grant usage on schema app to authenticated, ecomviax_worker;
grant execute on function app.empresa_actual(), app.rol_en(uuid), app.es_admin_de(uuid) to authenticated, ecomviax_worker;
grant execute on function app.fijar_empresa(uuid), app.registrar_uso(text, bigint) to ecomviax_worker;

grant usage on schema public to authenticated, ecomviax_worker;
grant select on public.empresas, public.auditoria, public.uso_empresa to authenticated, ecomviax_worker;
grant select on public.miembros to authenticated, ecomviax_worker;
grant insert, update, delete on public.miembros to authenticated;
grant insert, update on public.uso_empresa to ecomviax_worker;

alter table public.empresas    enable row level security;
alter table public.miembros    enable row level security;
alter table public.auditoria   enable row level security;
alter table public.uso_empresa enable row level security;
alter table public.empresas    force row level security;
alter table public.miembros    force row level security;
alter table public.auditoria   force row level security;
alter table public.uso_empresa force row level security;

-- Usuarios (rol authenticated): según su membresía.
create policy empresas_ver on public.empresas for select to authenticated
  using (app.rol_en(id) is not null);
create policy miembros_ver on public.miembros for select to authenticated
  using (app.rol_en(empresa_id) is not null);
create policy miembros_alta on public.miembros for insert to authenticated
  with check (app.es_admin_de(empresa_id));
create policy miembros_cambio on public.miembros for update to authenticated
  using (app.es_admin_de(empresa_id)) with check (app.es_admin_de(empresa_id));
create policy miembros_baja on public.miembros for delete to authenticated
  using (app.es_admin_de(empresa_id));
create policy auditoria_ver on public.auditoria for select to authenticated
  using (app.es_admin_de(empresa_id));
create policy uso_ver on public.uso_empresa for select to authenticated
  using (app.rol_en(empresa_id) is not null);

-- Worker (rol restringido): solo la empresa fijada en la transacción.
create policy empresas_worker on public.empresas for select to ecomviax_worker
  using (id = app.empresa_actual());
create policy miembros_worker on public.miembros for select to ecomviax_worker
  using (empresa_id = app.empresa_actual());
create policy auditoria_worker on public.auditoria for select to ecomviax_worker
  using (empresa_id = app.empresa_actual());
create policy uso_worker_ver on public.uso_empresa for select to ecomviax_worker
  using (empresa_id = app.empresa_actual());
create policy uso_worker_alta on public.uso_empresa for insert to ecomviax_worker
  with check (empresa_id = app.empresa_actual());
create policy uso_worker_cambio on public.uso_empresa for update to ecomviax_worker
  using (empresa_id = app.empresa_actual()) with check (empresa_id = app.empresa_actual());
