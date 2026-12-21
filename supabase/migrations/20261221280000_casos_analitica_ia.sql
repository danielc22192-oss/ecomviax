-- Fases 10 a 13 (parte que no necesita claves ni dinero):
--  * Casos de seguimiento (Fase 11): novedades, devoluciones y retrasos con notas y estados, auditados.
--  * Resumen de operación (Fase 12): indicadores calculados con RLS del usuario (SECURITY INVOKER).
--  * Control de costo de IA (Fase 10, D08): topes mensuales y por agente con reserva ANTES de cada llamada.
--    No se llama a ningún modelo: falta la clave del proveedor de IA, que debe entregar el propietario.

create table public.casos (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  pedido_id uuid not null,
  tipo text not null check (tipo in ('novedad','devolucion','retraso','otro')),
  estado text not null default 'abierto' check (estado in ('abierto','en_gestion','resuelto','cerrado')),
  titulo text not null check (length(titulo) between 3 and 140),
  creado_por uuid,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  primary key (company_id, id),
  foreign key (company_id, pedido_id) references public.pedidos(company_id, id) on delete cascade
);
create index casos_lista_idx on public.casos (company_id, estado, actualizado_en desc);

create table public.caso_notas (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  caso_id uuid not null,
  autor uuid,
  texto text not null check (length(texto) between 1 and 2000),
  creada_en timestamptz not null default now(),
  primary key (company_id, id),
  foreign key (company_id, caso_id) references public.casos(company_id, id) on delete cascade
);

create table public.ia_limites (
  company_id uuid primary key references public.empresas(id) on delete cascade,
  tope_mensual_usd numeric(10,2) not null default 30 check (tope_mensual_usd >= 0),      -- D08
  tope_agente_usd numeric(10,2) not null default 10 check (tope_agente_usd >= 0)         -- D08 (pruebas)
);

create table public.ia_consumo (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  agente text not null,
  modelo text,
  estado text not null default 'reservado' check (estado in ('reservado','confirmado','liberado')),
  costo_estimado_usd numeric(10,4) not null check (costo_estimado_usd >= 0),
  costo_real_usd numeric(10,4),
  creado_en timestamptz not null default now(),
  primary key (company_id, id)
);
create index ia_consumo_mes_idx on public.ia_consumo (company_id, creado_en);

alter table public.casos       enable row level security; alter table public.casos       force row level security;
alter table public.caso_notas  enable row level security; alter table public.caso_notas  force row level security;
alter table public.ia_limites  enable row level security; alter table public.ia_limites  force row level security;
alter table public.ia_consumo  enable row level security; alter table public.ia_consumo  force row level security;

create policy casos_ver on public.casos for select to authenticated using (app.rol_en(company_id) is not null);
create policy caso_notas_ver on public.caso_notas for select to authenticated using (app.rol_en(company_id) is not null);
create policy ia_limites_ver on public.ia_limites for select to authenticated using (app.es_admin_de(company_id));
create policy ia_consumo_ver on public.ia_consumo for select to authenticated using (app.es_admin_de(company_id));
grant select on public.casos, public.caso_notas, public.ia_limites, public.ia_consumo to authenticated;

create policy ia_limites_worker on public.ia_limites for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy ia_consumo_worker_ver on public.ia_consumo for select to ecomviax_worker using (company_id = app.empresa_actual());
grant select on public.ia_limites, public.ia_consumo to ecomviax_worker;   -- escribe solo mediante las funciones de reserva

create trigger auditar_casos after insert or update or delete on public.casos for each row execute function app.auditar();

-- Casos: operador, admin o propietario.
create or replace function public.abrir_caso(p_pedido uuid, p_tipo text, p_titulo text) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_ped public.pedidos; v_id uuid;
begin
  select * into v_ped from public.pedidos where id = p_pedido;
  if not found or coalesce(app.rol_en(v_ped.company_id), '') not in ('propietario','admin','operador') then
    raise exception 'sin permiso' using errcode = '42501';
  end if;
  insert into public.casos (company_id, pedido_id, tipo, titulo, creado_por) values (v_ped.company_id, p_pedido, p_tipo, p_titulo, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.anotar_caso(p_caso uuid, p_texto text) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_caso public.casos;
begin
  select * into v_caso from public.casos where id = p_caso;
  if not found or coalesce(app.rol_en(v_caso.company_id), '') not in ('propietario','admin','operador') then
    raise exception 'sin permiso' using errcode = '42501';
  end if;
  insert into public.caso_notas (company_id, caso_id, autor, texto) values (v_caso.company_id, p_caso, auth.uid(), p_texto);
  update public.casos set actualizado_en = now() where company_id = v_caso.company_id and id = p_caso;
end $$;

create or replace function public.cambiar_estado_caso(p_caso uuid, p_estado text) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_caso public.casos;
begin
  if p_estado not in ('abierto','en_gestion','resuelto','cerrado') then raise exception 'estado inválido'; end if;
  select * into v_caso from public.casos where id = p_caso;
  if not found or coalesce(app.rol_en(v_caso.company_id), '') not in ('propietario','admin','operador') then
    raise exception 'sin permiso' using errcode = '42501';
  end if;
  update public.casos set estado = p_estado, actualizado_en = now() where company_id = v_caso.company_id and id = p_caso;
end $$;
revoke execute on function public.abrir_caso(uuid, text, text), public.anotar_caso(uuid, text), public.cambiar_estado_caso(uuid, text) from public, anon;
grant execute on function public.abrir_caso(uuid, text, text), public.anotar_caso(uuid, text), public.cambiar_estado_caso(uuid, text) to authenticated;

-- Resumen de operación. SECURITY INVOKER: cada usuario solo calcula sobre lo que su RLS le deja ver.
create or replace function public.resumen_operacion() returns jsonb
language sql stable security invoker set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'pedidos_total', (select count(*) from public.pedidos),
    'por_estado', coalesce((select jsonb_object_agg(estado, n) from (select estado, count(*) n from public.pedidos group by 1) x), '{}'::jsonb),
    'entregados', (select count(*) from public.pedidos where estado = 'entregado'),
    'tasa_entrega', (select round(100.0 * count(*) filter (where estado = 'entregado') / nullif(count(*) filter (where estado in ('entregado','devuelto','cancelado')), 0), 1) from public.pedidos),
    'horas_promedio_entrega', (select round(avg(extract(epoch from (actualizado_externo - creado_externo)) / 3600)::numeric, 1) from public.pedidos where estado = 'entregado'),
    'valor_en_curso', (select coalesce(sum(total), 0) from public.pedidos where estado not in ('entregado','devuelto','cancelado')),
    'alertas_abiertas', (select count(*) from public.alertas where estado = 'abierta'),
    'casos_abiertos', (select count(*) from public.casos where estado in ('abierto','en_gestion')),
    'mensajes_pendientes', (select count(*) from public.mensajes where estado = 'pendiente_aprobacion')
  )
$$;
grant execute on function public.resumen_operacion() to authenticated;
revoke execute on function public.resumen_operacion() from public, anon;

-- Control de costo de IA (D08): se RESERVA antes de llamar al modelo; si no cabe en el tope, no se llama.
create or replace function app.reservar_costo_ia(p_agente text, p_estimado_usd numeric, p_modelo text default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_empresa uuid := app.empresa_actual(); v_tm numeric; v_ta numeric; v_mes numeric; v_ag numeric; v_id uuid;
begin
  if v_empresa is null then raise exception 'sin empresa fijada' using errcode = '42501'; end if;
  if p_estimado_usd < 0 then raise exception 'estimado inválido'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ia:' || v_empresa::text, 0));
  select coalesce(max(tope_mensual_usd), 30), coalesce(max(tope_agente_usd), 10) into v_tm, v_ta from public.ia_limites where company_id = v_empresa;
  select coalesce(sum(coalesce(costo_real_usd, costo_estimado_usd)), 0) into v_mes from public.ia_consumo
   where company_id = v_empresa and estado <> 'liberado' and creado_en >= date_trunc('month', now());
  select coalesce(sum(coalesce(costo_real_usd, costo_estimado_usd)), 0) into v_ag from public.ia_consumo
   where company_id = v_empresa and agente = p_agente and estado <> 'liberado' and creado_en >= date_trunc('month', now());
  if v_mes + p_estimado_usd > v_tm or v_ag + p_estimado_usd > v_ta then return null; end if;   -- bloqueado: siguen las reglas y alertas
  insert into public.ia_consumo (company_id, agente, modelo, costo_estimado_usd) values (v_empresa, p_agente, p_modelo, p_estimado_usd) returning id into v_id;
  return v_id;
end $$;

create or replace function app.cerrar_costo_ia(p_id uuid, p_real_usd numeric) returns void
language sql volatile security definer set search_path = '' as $$
  update public.ia_consumo
     set estado = case when p_real_usd is null then 'liberado' else 'confirmado' end, costo_real_usd = p_real_usd
   where company_id = app.empresa_actual() and id = p_id and estado = 'reservado'
$$;
revoke execute on function app.reservar_costo_ia(text, numeric, text), app.cerrar_costo_ia(uuid, numeric) from public, anon, authenticated;
grant execute on function app.reservar_costo_ia(text, numeric, text), app.cerrar_costo_ia(uuid, numeric) to ecomviax_worker;

-- CORRECCIÓN de seguridad (Fase 08): `rol_en() not in (...)` daba NULL, no verdadero, para quien no pertenece a la empresa,
-- y la función lo dejaba pasar. Ahora se trata "sin rol" como rechazo.
create or replace function public.proponer_mensaje(p_pedido uuid, p_plantilla uuid) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid; v_ped public.pedidos; v_pl public.plantillas_mensaje; v_texto text; v_msg uuid; v_accion uuid;
begin
  select * into v_ped from public.pedidos where id = p_pedido;
  if not found or coalesce(app.rol_en(v_ped.company_id), '') not in ('propietario','admin','operador') then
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
  if exists (select 1 from public.mensajes where company_id = v_empresa and accion_id = v_accion) then
    return (select id from public.mensajes where company_id = v_empresa and accion_id = v_accion);
  end if;
  insert into public.mensajes (company_id, id, pedido_id, plantilla_id, canal, texto, accion_id, creado_por)
  values (v_empresa, v_msg, p_pedido, p_plantilla, v_pl.canal, v_texto, v_accion, auth.uid());
  return v_msg;
end $$;
