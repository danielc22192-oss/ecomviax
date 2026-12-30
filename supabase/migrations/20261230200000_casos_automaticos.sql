-- Casos automáticos: la revisión programada de Logística (9 am, 2 pm, 5 pm) crea sola un caso por cada pedido que lo necesita.
-- Reglas fijas calculadas en el worker (sin IA, sin costo). Los casos automáticos se reconocen por creado_por = null.
-- Nada se envía a Dropi ni a clientes: el caso solo deja el motivo, la solución sugerida y el mensaje listo para el CAS.

-- Un solo caso automático abierto por pedido, aunque la revisión corra dos veces a la vez.
create unique index casos_auto_abierto_idx on public.casos (company_id, pedido_id)
  where creado_por is null and estado in ('abierto', 'en_gestion');

-- Crea el caso con sus notas. Idempotente: devuelve null si ya hay un caso abierto del pedido o si hubo uno en los últimos 7 días
-- (para no reabrir lo que una persona acaba de resolver o cerrar).
create or replace function app.crear_caso_automatico(p_pedido uuid, p_tipo text, p_titulo text, p_notas text[]) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_empresa uuid := app.empresa_actual(); v_id uuid; v_nota text;
begin
  if v_empresa is null then raise exception 'sin empresa fijada' using errcode = '42501'; end if;
  if not exists (select 1 from public.pedidos where company_id = v_empresa and id = p_pedido) then return null; end if;
  if exists (select 1 from public.casos where company_id = v_empresa and pedido_id = p_pedido
              and (estado in ('abierto', 'en_gestion') or creado_en > now() - interval '7 days')) then return null; end if;
  insert into public.casos (company_id, pedido_id, tipo, titulo, creado_por) values (v_empresa, p_pedido, p_tipo, p_titulo, null)
  on conflict do nothing returning id into v_id;
  if v_id is null then return null; end if;
  foreach v_nota in array p_notas loop
    insert into public.caso_notas (company_id, caso_id, autor, texto) values (v_empresa, v_id, null, v_nota);
  end loop;
  return v_id;
end $$;

-- Cierra los casos automáticos abiertos cuyo pedido ya terminó (entregado, devuelto o cancelado). Devuelve cuántos cerró.
create or replace function app.resolver_casos_automaticos() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare v_empresa uuid := app.empresa_actual(); v_n integer;
begin
  if v_empresa is null then raise exception 'sin empresa fijada' using errcode = '42501'; end if;
  with c as (
    update public.casos k set estado = 'resuelto', actualizado_en = now()
     where k.company_id = v_empresa and k.creado_por is null and k.estado in ('abierto', 'en_gestion')
       and exists (select 1 from public.pedidos p where p.company_id = k.company_id and p.id = k.pedido_id and p.estado in ('entregado', 'devuelto', 'cancelado'))
    returning k.id)
  insert into public.caso_notas (company_id, caso_id, autor, texto)
  select v_empresa, id, null, 'Resuelto automáticamente: el pedido ya terminó (entregado, devuelto o cancelado).' from c;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke execute on function app.crear_caso_automatico(uuid, text, text, text[]), app.resolver_casos_automaticos() from public, anon, authenticated;
grant execute on function app.crear_caso_automatico(uuid, text, text, text[]), app.resolver_casos_automaticos() to ecomviax_worker;
