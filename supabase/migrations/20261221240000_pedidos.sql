-- Fase 06: modelo de pedidos y envíos, conexiones de proveedores e historial de sincronización.
-- Solo datos SIMULADOS por ahora: una restricción impide registrar conexiones en modo "real" hasta que el propietario
-- autorice expresamente la lectura de datos reales. Se guarda lo mínimo del cliente (nombre y ciudad), sin teléfono,
-- dirección ni documento. Los usuarios solo leen; las escrituras las hace el worker con el rol restringido (D04).

create table public.conexiones (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  proveedor text not null check (proveedor in ('dropi')),
  modo text not null default 'simulado' check (modo = 'simulado'),  -- 'real' se habilita con una migración posterior, tras autorización
  estado text not null default 'activa' check (estado in ('activa','pausada')),
  creada_en timestamptz not null default now(),
  primary key (company_id, id),
  unique (company_id, proveedor)
);

create table public.pedidos (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  proveedor text not null check (proveedor in ('dropi')),
  id_externo text not null,
  simulado boolean not null default true check (simulado),        -- ningún pedido real hasta nueva migración
  estado text not null check (estado in ('pendiente','confirmado','en_preparacion','enviado','en_transito','en_reparto',
                                         'entregado','novedad','devuelto','cancelado')),
  estado_externo text not null,
  transportadora text,
  guia text,
  total numeric(14,2) not null check (total >= 0),
  moneda text not null default 'COP',
  cliente_nombre text,
  cliente_ciudad text,
  creado_externo timestamptz not null,
  actualizado_externo timestamptz not null,
  sincronizado_en timestamptz not null default now(),
  primary key (company_id, id),
  unique (company_id, proveedor, id_externo)
);
create index pedidos_lista_idx on public.pedidos (company_id, actualizado_externo desc);
create index pedidos_estado_idx on public.pedidos (company_id, estado);

create table public.pedido_historial (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  pedido_id uuid not null,
  estado text not null,
  estado_externo text not null,
  ocurrido_en timestamptz not null,
  registrado_en timestamptz not null default now(),
  primary key (company_id, id),
  foreign key (company_id, pedido_id) references public.pedidos(company_id, id) on delete cascade,
  unique (company_id, pedido_id, estado_externo, ocurrido_en)
);

create table public.sincronizaciones (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  proveedor text not null,
  modo text not null default 'simulado' check (modo = 'simulado'),
  estado text not null default 'en_curso' check (estado in ('en_curso','ok','error')),
  iniciada_en timestamptz not null default now(),
  terminada_en timestamptz,
  leidos int not null default 0,
  creados int not null default 0,
  actualizados int not null default 0,
  error text,
  primary key (company_id, id)
);
create index sincronizaciones_recientes_idx on public.sincronizaciones (company_id, iniciada_en desc);

alter table public.conexiones        enable row level security; alter table public.conexiones        force row level security;
alter table public.pedidos           enable row level security; alter table public.pedidos           force row level security;
alter table public.pedido_historial  enable row level security; alter table public.pedido_historial  force row level security;
alter table public.sincronizaciones  enable row level security; alter table public.sincronizaciones  force row level security;

-- Usuarios: cualquier miembro lee los de su empresa; nadie escribe desde el navegador.
create policy conexiones_ver on public.conexiones for select to authenticated using (app.rol_en(company_id) is not null);
create policy pedidos_ver on public.pedidos for select to authenticated using (app.rol_en(company_id) is not null);
create policy pedido_hist_ver on public.pedido_historial for select to authenticated using (app.rol_en(company_id) is not null);
create policy sincro_ver on public.sincronizaciones for select to authenticated using (app.rol_en(company_id) is not null);
grant select on public.conexiones, public.pedidos, public.pedido_historial, public.sincronizaciones to authenticated;

-- Worker: solo dentro de la empresa fijada para la transacción.
create policy conexiones_worker on public.conexiones for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy pedidos_worker_ver on public.pedidos for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy pedidos_worker_alta on public.pedidos for insert to ecomviax_worker with check (company_id = app.empresa_actual());
create policy pedidos_worker_cambio on public.pedidos for update to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());
create policy pedido_hist_worker_ver on public.pedido_historial for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy pedido_hist_worker_alta on public.pedido_historial for insert to ecomviax_worker with check (company_id = app.empresa_actual());
create policy sincro_worker_ver on public.sincronizaciones for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy sincro_worker_alta on public.sincronizaciones for insert to ecomviax_worker with check (company_id = app.empresa_actual());
create policy sincro_worker_cambio on public.sincronizaciones for update to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());

grant select on public.conexiones to ecomviax_worker;
grant select, insert, update on public.pedidos to ecomviax_worker;
grant select, insert on public.pedido_historial to ecomviax_worker;
grant select, insert, update on public.sincronizaciones to ecomviax_worker;

-- Alta de la conexión simulada para la empresa del usuario (propietario o admin). Sin credenciales: no hay nada que guardar.
create or replace function public.conectar_dropi_simulado() returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid; v_id uuid;
begin
  select m.company_id into v_empresa from public.miembros m
   where m.user_id = auth.uid() and m.rol in ('propietario','admin') limit 1;
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  insert into public.conexiones (company_id, proveedor) values (v_empresa, 'dropi')
  on conflict (company_id, proveedor) do update set estado = 'activa' returning id into v_id;
  perform set_config('app.empresa_id', v_empresa::text, true);
  perform app.encolar('dropi.sincronizar', '{"modo":"simulado"}'::jsonb, 'dropi-sim-inicial-' || v_empresa::text, now());
  return v_id;
end $$;
revoke execute on function public.conectar_dropi_simulado() from public, anon;
grant execute on function public.conectar_dropi_simulado() to authenticated;

-- "Sincronizar ahora": encola una lectura (como máximo una por minuto y empresa, por la clave de idempotencia).
create or replace function public.pedir_sincronizacion() returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid; v_id uuid;
begin
  select m.company_id into v_empresa from public.miembros m
   where m.user_id = auth.uid() and m.rol in ('propietario','admin') limit 1;
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  if not exists (select 1 from public.conexiones where company_id = v_empresa and proveedor = 'dropi' and estado = 'activa') then
    raise exception 'sin conexión activa' using errcode = 'P0002';
  end if;
  perform set_config('app.empresa_id', v_empresa::text, true);
  v_id := app.encolar('dropi.sincronizar', '{"modo":"simulado"}'::jsonb,
                      'dropi-sim-' || v_empresa::text || '-' || to_char(now(), 'YYYYMMDDHH24MI'), now());
  return v_id;
end $$;
revoke execute on function public.pedir_sincronizacion() from public, anon;
grant execute on function public.pedir_sincronizacion() to authenticated;
