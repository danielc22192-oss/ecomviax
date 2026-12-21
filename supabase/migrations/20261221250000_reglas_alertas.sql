-- Fase 07: reglas y alertas. Reglas deterministas (sin IA) sobre los pedidos; el worker las evalúa y crea alertas
-- idempotentes. Los usuarios leen y reconocen alertas / activan o pausan reglas mediante funciones; no escriben tablas directo.

create table public.reglas (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  tipo text not null check (tipo in ('sin_movimiento','novedad','pendiente_antiguo')),
  nombre text not null,
  horas int not null check (horas > 0 and horas <= 24 * 60),
  severidad text not null default 'media' check (severidad in ('baja','media','alta')),
  activa boolean not null default true,
  creada_en timestamptz not null default now(),
  primary key (company_id, id),
  unique (company_id, tipo)
);

create table public.alertas (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  regla_id uuid not null,
  pedido_id uuid not null,
  severidad text not null,
  mensaje text not null,
  estado text not null default 'abierta' check (estado in ('abierta','reconocida','resuelta')),
  creada_en timestamptz not null default now(),
  reconocida_por uuid,
  reconocida_en timestamptz,
  resuelta_en timestamptz,
  primary key (company_id, id),
  foreign key (company_id, regla_id) references public.reglas(company_id, id) on delete cascade,
  foreign key (company_id, pedido_id) references public.pedidos(company_id, id) on delete cascade
);
-- Una sola alerta viva por regla y pedido: evaluar muchas veces no duplica.
create unique index alertas_viva_idx on public.alertas (company_id, regla_id, pedido_id) where estado <> 'resuelta';
create index alertas_lista_idx on public.alertas (company_id, estado, creada_en desc);

alter table public.reglas  enable row level security; alter table public.reglas  force row level security;
alter table public.alertas enable row level security; alter table public.alertas force row level security;

create policy reglas_ver  on public.reglas  for select to authenticated using (app.rol_en(company_id) is not null);
create policy alertas_ver on public.alertas for select to authenticated using (app.rol_en(company_id) is not null);
grant select on public.reglas, public.alertas to authenticated;

create policy reglas_worker_ver on public.reglas for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy alertas_worker_ver on public.alertas for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy alertas_worker_alta on public.alertas for insert to ecomviax_worker with check (company_id = app.empresa_actual());
create policy alertas_worker_cambio on public.alertas for update to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());
grant select on public.reglas to ecomviax_worker;
grant select, insert on public.alertas to ecomviax_worker;
grant update (estado, resuelta_en) on public.alertas to ecomviax_worker;   -- no puede cambiar mensaje ni a quién pertenece

-- Reglas por defecto para una empresa.
create or replace function app.sembrar_reglas(p_empresa uuid) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.reglas (company_id, tipo, nombre, horas, severidad) values
    (p_empresa, 'sin_movimiento',    'Pedido sin movimiento', 48, 'media'),
    (p_empresa, 'novedad',           'Pedido con novedad sin resolver', 12, 'alta'),
    (p_empresa, 'pendiente_antiguo', 'Pedido pendiente demasiado tiempo', 24, 'media')
  on conflict (company_id, tipo) do nothing
$$;
revoke execute on function app.sembrar_reglas(uuid) from public, anon, authenticated;

create or replace function public.conectar_dropi_simulado() returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid; v_id uuid;
begin
  select m.company_id into v_empresa from public.miembros m
   where m.user_id = auth.uid() and m.rol in ('propietario','admin') limit 1;
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  insert into public.conexiones (company_id, proveedor) values (v_empresa, 'dropi')
  on conflict (company_id, proveedor) do update set estado = 'activa' returning id into v_id;
  perform app.sembrar_reglas(v_empresa);
  perform set_config('app.empresa_id', v_empresa::text, true);
  perform app.encolar('dropi.sincronizar', '{"modo":"simulado"}'::jsonb, 'dropi-sim-inicial-' || v_empresa::text, now());
  return v_id;
end $$;

-- Acciones de usuario (propietario/admin; reconocer también el operador).
create or replace function public.reconocer_alerta(p_alerta uuid) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_n int;
begin
  update public.alertas a set estado = 'reconocida', reconocida_por = auth.uid(), reconocida_en = now()
   where a.id = p_alerta and a.estado = 'abierta'
     and app.rol_en(a.company_id) in ('propietario','admin','operador');
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'no se pudo reconocer' using errcode = '42501'; end if;
end $$;

create or replace function public.cambiar_regla(p_regla uuid, p_activa boolean) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_n int;
begin
  update public.reglas r set activa = p_activa
   where r.id = p_regla and app.rol_en(r.company_id) in ('propietario','admin');
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'sin permiso' using errcode = '42501'; end if;
end $$;
revoke execute on function public.reconocer_alerta(uuid), public.cambiar_regla(uuid, boolean) from public, anon;
grant execute on function public.reconocer_alerta(uuid), public.cambiar_regla(uuid, boolean) to authenticated;
