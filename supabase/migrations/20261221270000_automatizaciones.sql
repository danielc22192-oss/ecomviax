-- Fase 09: automatizaciones. "Cuando una regla genera una alerta, propón este mensaje." Siguen bajo supervisión humana:
-- la automatización solo PROPONE el mensaje; un propietario o admin debe aprobarlo (D05). Apagadas por defecto.

create table public.automatizaciones (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  nombre text not null,
  regla_tipo text not null check (regla_tipo in ('sin_movimiento','novedad','pendiente_antiguo')),
  plantilla_id uuid not null,
  activa boolean not null default false,
  creada_en timestamptz not null default now(),
  primary key (company_id, id),
  foreign key (company_id, plantilla_id) references public.plantillas_mensaje(company_id, id) on delete cascade,
  unique (company_id, regla_tipo)
);
alter table public.automatizaciones enable row level security; alter table public.automatizaciones force row level security;
create policy automatizaciones_ver on public.automatizaciones for select to authenticated using (app.rol_en(company_id) is not null);
create policy automatizaciones_worker on public.automatizaciones for select to ecomviax_worker using (company_id = app.empresa_actual());
grant select on public.automatizaciones to authenticated, ecomviax_worker;

-- Las plantillas por defecto traen su automatización (apagada).
create or replace function app.sembrar_plantillas(p_empresa uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into public.plantillas_mensaje (company_id, nombre, canal, texto) values
    (p_empresa, 'Estado del pedido', 'whatsapp', 'Hola {{cliente}}, tu pedido {{pedido}} está en estado: {{estado}}.'),
    (p_empresa, 'Novedad con tu pedido', 'whatsapp', 'Hola {{cliente}}, tuvimos una novedad con tu pedido {{pedido}}. ¿Podemos ayudarte a resolverla?')
  on conflict (company_id, nombre) do nothing;
  insert into public.automatizaciones (company_id, nombre, regla_tipo, plantilla_id)
  select p_empresa, 'Avisar al cliente cuando hay novedad', 'novedad', id from public.plantillas_mensaje
   where company_id = p_empresa and nombre = 'Novedad con tu pedido'
  on conflict (company_id, regla_tipo) do nothing;
  insert into public.automatizaciones (company_id, nombre, regla_tipo, plantilla_id)
  select p_empresa, 'Informar al cliente si el pedido no se mueve', 'sin_movimiento', id from public.plantillas_mensaje
   where company_id = p_empresa and nombre = 'Estado del pedido'
  on conflict (company_id, regla_tipo) do nothing;
end $$;
revoke execute on function app.sembrar_plantillas(uuid) from public, anon, authenticated;

-- Proponer un mensaje desde una automatización (la empresa viene del contexto del worker). Idempotente por alerta.
create or replace function app.proponer_mensaje_auto(p_pedido uuid, p_plantilla uuid, p_alerta uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_empresa uuid := app.empresa_actual(); v_ped public.pedidos; v_pl public.plantillas_mensaje; v_texto text;
        v_msg uuid := gen_random_uuid(); v_accion uuid;
begin
  if v_empresa is null then raise exception 'sin empresa fijada' using errcode = '42501'; end if;
  select * into v_ped from public.pedidos where company_id = v_empresa and id = p_pedido;
  select * into v_pl from public.plantillas_mensaje where company_id = v_empresa and id = p_plantilla and activa;
  if v_ped.id is null or v_pl.id is null then return null; end if;
  v_texto := replace(replace(replace(v_pl.texto, '{{cliente}}', coalesce(v_ped.cliente_nombre, 'cliente')),
                             '{{pedido}}', v_ped.id_externo), '{{estado}}', v_ped.estado);
  v_accion := app.proponer_accion('mensaje.enviar',
      jsonb_build_object('mensaje_id', v_msg, 'canal', v_pl.canal, 'texto', v_texto, 'pedido', v_ped.id_externo),
      'auto:' || p_alerta, 'automatizacion');
  if exists (select 1 from public.mensajes where company_id = v_empresa and accion_id = v_accion) then return null; end if;
  insert into public.mensajes (company_id, id, pedido_id, plantilla_id, canal, texto, accion_id)
  values (v_empresa, v_msg, p_pedido, p_plantilla, v_pl.canal, v_texto, v_accion);
  return v_msg;
end $$;
revoke execute on function app.proponer_mensaje_auto(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function app.proponer_mensaje_auto(uuid, uuid, uuid) to ecomviax_worker;

create or replace function public.cambiar_automatizacion(p_id uuid, p_activa boolean) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_n int;
begin
  update public.automatizaciones x set activa = p_activa where x.id = p_id and app.rol_en(x.company_id) in ('propietario','admin');
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'sin permiso' using errcode = '42501'; end if;
end $$;
revoke execute on function public.cambiar_automatizacion(uuid, boolean) from public, anon;
grant execute on function public.cambiar_automatizacion(uuid, boolean) to authenticated;
