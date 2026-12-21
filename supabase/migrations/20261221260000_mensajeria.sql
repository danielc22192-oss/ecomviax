-- Fase 08: mensajería saliente con SUPERVISIÓN HUMANA (D05). Solo proveedor simulado: ningún mensaje real sale.
-- Flujo: alguien propone un mensaje -> un propietario/admin lo aprueba (acción de un solo uso, 24 h) -> el worker lo despacha.

create table public.plantillas_mensaje (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  nombre text not null,
  canal text not null check (canal in ('whatsapp','messenger')),
  texto text not null check (length(texto) between 1 and 1000),   -- variables: {{cliente}} {{pedido}} {{estado}}
  activa boolean not null default true,
  primary key (company_id, id),
  unique (company_id, nombre)
);

create table public.mensajes (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  pedido_id uuid not null,
  plantilla_id uuid,
  canal text not null,
  texto text not null,
  estado text not null default 'pendiente_aprobacion'
    check (estado in ('pendiente_aprobacion','enviado','fallido','rechazado','vencido')),
  accion_id uuid,
  simulado boolean not null default true check (simulado),        -- ningún envío real hasta autorización y migración nueva
  creado_por uuid,
  creado_en timestamptz not null default now(),
  enviado_en timestamptz,
  error text,
  primary key (company_id, id),
  foreign key (company_id, pedido_id) references public.pedidos(company_id, id) on delete cascade,
  foreign key (company_id, accion_id) references public.acciones(company_id, id)
);
create index mensajes_lista_idx on public.mensajes (company_id, creado_en desc);
create index mensajes_pendientes_idx on public.mensajes (company_id) where estado = 'pendiente_aprobacion';

alter table public.plantillas_mensaje enable row level security; alter table public.plantillas_mensaje force row level security;
alter table public.mensajes enable row level security; alter table public.mensajes force row level security;

create policy plantillas_ver on public.plantillas_mensaje for select to authenticated using (app.rol_en(company_id) is not null);
create policy mensajes_ver on public.mensajes for select to authenticated using (app.rol_en(company_id) is not null);
grant select on public.plantillas_mensaje, public.mensajes to authenticated;

create policy plantillas_worker on public.plantillas_mensaje for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy mensajes_worker_ver on public.mensajes for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy mensajes_worker_cambio on public.mensajes for update to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());
grant select on public.plantillas_mensaje to ecomviax_worker;
grant select on public.mensajes to ecomviax_worker;
grant update (estado, enviado_en, error) on public.mensajes to ecomviax_worker;   -- no puede cambiar el texto aprobado

create or replace function app.sembrar_plantillas(p_empresa uuid) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.plantillas_mensaje (company_id, nombre, canal, texto) values
    (p_empresa, 'Estado del pedido', 'whatsapp', 'Hola {{cliente}}, tu pedido {{pedido}} está en estado: {{estado}}.'),
    (p_empresa, 'Novedad con tu pedido', 'whatsapp', 'Hola {{cliente}}, tuvimos una novedad con tu pedido {{pedido}}. ¿Podemos ayudarte a resolverla?')
  on conflict (company_id, nombre) do nothing
$$;
revoke execute on function app.sembrar_plantillas(uuid) from public, anon, authenticated;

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
  perform app.sembrar_plantillas(v_empresa);
  insert into public.programaciones (company_id, tipo, cada, proxima_ejecucion)
  select v_empresa, 'mensajes.despachar', interval '1 minute', now()
   where not exists (select 1 from public.programaciones where company_id = v_empresa and tipo = 'mensajes.despachar');
  perform set_config('app.empresa_id', v_empresa::text, true);
  perform app.encolar('dropi.sincronizar', '{"modo":"simulado"}'::jsonb, 'dropi-sim-inicial-' || v_empresa::text, now());
  return v_id;
end $$;

-- Proponer un mensaje a partir de una plantilla (operador, admin o propietario). Queda pendiente de aprobación humana.
create or replace function public.proponer_mensaje(p_pedido uuid, p_plantilla uuid) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid; v_ped public.pedidos; v_pl public.plantillas_mensaje; v_texto text; v_msg uuid; v_accion uuid;
begin
  select * into v_ped from public.pedidos where id = p_pedido;
  if not found or app.rol_en(v_ped.company_id) not in ('propietario','admin','operador') then
    raise exception 'sin permiso' using errcode = '42501';
  end if;
  v_empresa := v_ped.company_id;
  select * into v_pl from public.plantillas_mensaje where company_id = v_empresa and id = p_plantilla and activa;
  if not found then raise exception 'plantilla no disponible' using errcode = 'P0002'; end if;
  v_texto := replace(replace(replace(v_pl.texto, '{{cliente}}', coalesce(v_ped.cliente_nombre, 'cliente')),
                             '{{pedido}}', v_ped.id_externo), '{{estado}}', v_ped.estado);
  perform set_config('app.empresa_id', v_empresa::text, true);
  v_msg := gen_random_uuid();
  v_accion := app.proponer_accion('mensaje.enviar',
      jsonb_build_object('mensaje_id', v_msg, 'canal', v_pl.canal, 'texto', v_texto, 'pedido', v_ped.id_externo),
      'msg:' || p_pedido || ':' || p_plantilla || ':' || to_char(now(), 'YYYYMMDD'), 'usuario:' || coalesce(auth.uid()::text, 'desconocido'));
  -- Si ya existía una propuesta igual hoy (misma clave), no se duplica.
  if exists (select 1 from public.mensajes where company_id = v_empresa and accion_id = v_accion) then
    return (select id from public.mensajes where company_id = v_empresa and accion_id = v_accion);
  end if;
  insert into public.mensajes (company_id, id, pedido_id, plantilla_id, canal, texto, accion_id, creado_por)
  values (v_empresa, v_msg, p_pedido, p_plantilla, v_pl.canal, v_texto, v_accion, auth.uid());
  return v_msg;
end $$;
revoke execute on function public.proponer_mensaje(uuid, uuid) from public, anon;
grant execute on function public.proponer_mensaje(uuid, uuid) to authenticated;
