-- LucidBot: enviar una plantilla (flujo) a UN contacto. Cada envío lo ordena un propietario/admin con su propio clic,
-- pasa por acciones/aprobaciones (D05: un solo uso, atado al contenido, auditado) y lo ejecuta el worker.

-- Solo flujos que escriben al cliente. Quedan fuera los que llaman, suben, cancelan o modifican pedidos.
create or replace function app.flujo_enviable(p_nombre text) returns boolean
language sql immutable set search_path = '' as $$
  select p_nombre ~* '^(plantilla|mensaje) ' and p_nombre !~* '^mensaje administrador'
$$;
grant execute on function app.flujo_enviable(text) to authenticated, ecomviax_worker;
alter table public.lucidbot_catalogo add column enviable boolean generated always as (tipo = 'flujo' and app.flujo_enviable(nombre)) stored;

create or replace function public.enviar_plantilla_lucidbot(p_contacto text, p_flujo text) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid := app.empresa_admin_actual(); v_flujo text; v_nombre text; v_accion uuid;
begin
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  select nombre into v_flujo from public.lucidbot_catalogo where company_id = v_empresa and tipo = 'flujo' and id_externo = p_flujo and enviable;
  if not found then raise exception 'plantilla no disponible' using errcode = 'P0002'; end if;
  select nombre into v_nombre from public.lucidbot_contactos where company_id = v_empresa and id_externo = p_contacto;
  if not found then raise exception 'contacto no disponible' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtext('lucidbot-envio-' || v_empresa::text));   -- dos clics seguidos no envían dos veces
  if exists (select 1 from public.acciones where company_id = v_empresa and tipo = 'lucidbot.enviar_plantilla' and creado_en > now() - interval '24 hours'
              and payload->>'contacto_id' = p_contacto and payload->>'flujo_id' = p_flujo and estado not in ('fallida','vencida','rechazada')) then
    raise exception 'ya se envió en las últimas 24 horas' using errcode = '23505';
  end if;
  if (select count(*) from public.acciones where company_id = v_empresa and creado_en > now() - interval '1 hour' and tipo = 'lucidbot.enviar_plantilla')
     >= (select coalesce(max(max_acciones_por_hora), 20) from public.limites_empresa where company_id = v_empresa) then
    raise exception 'límite de envíos por hora' using errcode = '54000';
  end if;
  perform set_config('app.empresa_id', v_empresa::text, true);
  v_accion := app.proponer_accion('lucidbot.enviar_plantilla',
    jsonb_build_object('contacto_id', p_contacto, 'contacto', v_nombre, 'flujo_id', p_flujo, 'flujo', v_flujo), null, 'usuario:' || auth.uid()::text);
  -- Si el worker está caído, el envío vence a los 15 minutos: nunca sale tarde y por sorpresa.
  update public.acciones set vence_en = now() + interval '15 minutes' where company_id = v_empresa and id = v_accion;
  perform public.decidir_accion(v_accion, true);
  perform app.encolar('lucidbot.enviar', jsonb_build_object('accion_id', v_accion), 'lucidbot-envio-' || v_accion::text, now());
  return v_accion;
end $$;
revoke execute on function public.enviar_plantilla_lucidbot(text, text) from public, anon;
grant execute on function public.enviar_plantilla_lucidbot(text, text) to authenticated;
