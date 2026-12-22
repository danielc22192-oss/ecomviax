-- Lectura REAL de pedidos de Dropi (solo lectura). Autorizada por el propietario el 21-dic-2026.
-- Se levantan las restricciones "solo simulado", pero la conexión real solo se puede activar con
-- public.conectar_dropi_real() (propietario/admin, con Dropi ya conectada por OAuth y sin datos simulados mezclados).

alter table public.conexiones        drop constraint if exists conexiones_modo_check;
alter table public.conexiones        add  constraint conexiones_modo_check check (modo in ('simulado','real'));
alter table public.sincronizaciones  drop constraint if exists sincronizaciones_modo_check;
alter table public.sincronizaciones  add  constraint sincronizaciones_modo_check check (modo in ('simulado','real'));
alter table public.pedidos           drop constraint if exists pedidos_simulado_check;

-- El worker lee el permiso renovable y el client_id de SU empresa (nunca de otra).
create or replace function app.dropi_credenciales() returns table (client_id text, refresh text)
language sql volatile security definer set search_path = '' as $$
  select o.client_id, s.decrypted_secret
    from public.dropi_oauth o join vault.decrypted_secrets s on s.id = o.secreto_id
   where o.company_id = app.empresa_actual() and o.estado = 'conectada'
$$;
revoke execute on function app.dropi_credenciales() from public, anon, authenticated;
grant execute on function app.dropi_credenciales() to ecomviax_worker;

create or replace function public.conectar_dropi_real() returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid := app.empresa_admin_actual(); v_id uuid;
begin
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  if not exists (select 1 from public.dropi_oauth where company_id = v_empresa and estado = 'conectada') then
    raise exception 'Dropi no está conectada' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.pedidos where company_id = v_empresa and simulado) then
    raise exception 'hay pedidos simulados en esta empresa' using errcode = 'P0001';
  end if;
  insert into public.conexiones (company_id, proveedor, modo) values (v_empresa, 'dropi', 'real')
  on conflict (company_id, proveedor) do update set modo = 'real', estado = 'activa' returning id into v_id;
  perform set_config('app.empresa_id', v_empresa::text, true);
  perform app.encolar('dropi.sincronizar', '{"modo":"real"}'::jsonb,
                      'dropi-real-inicial-' || v_empresa::text || '-' || to_char(now(), 'YYYYMMDDHH24MI'), now());
  return v_id;
end $$;
revoke execute on function public.conectar_dropi_real() from public, anon;
grant execute on function public.conectar_dropi_real() to authenticated;

-- "Sincronizar ahora" respeta el modo de la conexión.
create or replace function public.pedir_sincronizacion() returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid; v_id uuid; v_modo text;
begin
  select m.company_id into v_empresa from public.miembros m
   where m.user_id = auth.uid() and m.rol in ('propietario','admin') limit 1;
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  select c.modo into v_modo from public.conexiones c where c.company_id = v_empresa and c.proveedor = 'dropi' and c.estado = 'activa';
  if v_modo is null then raise exception 'sin conexión activa' using errcode = 'P0002'; end if;
  perform set_config('app.empresa_id', v_empresa::text, true);
  v_id := app.encolar('dropi.sincronizar', jsonb_build_object('modo', v_modo),
                      'dropi-' || v_modo || '-' || v_empresa::text || '-' || to_char(now(), 'YYYYMMDDHH24MI'), now());
  return v_id;
end $$;
revoke execute on function public.pedir_sincronizacion() from public, anon;
grant execute on function public.pedir_sincronizacion() to authenticated;
