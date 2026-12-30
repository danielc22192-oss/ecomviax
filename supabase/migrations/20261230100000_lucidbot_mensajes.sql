-- Texto real de las conversaciones de LucidBot, leído por el MCP oficial con la herramienta de solo lectura `get_conversation`.
-- Datos personales de clientes: RLS por empresa; solo los miembros de la empresa los leen y solo el worker los escribe.
-- Se guardan como máximo los últimos 60 días.
create table public.lucidbot_mensajes (
  company_id uuid not null references public.empresas(id) on delete cascade,
  contacto_id text not null,
  clave text not null,                                   -- id del mensaje en LucidBot (o huella si no trae id)
  de text not null check (de in ('cliente','negocio')),
  texto text,
  adjunto text,                                          -- tipo de adjunto (imagen, audio...), sin enlace
  enviado_en timestamptz not null,
  leido_en timestamptz not null default now(),
  primary key (company_id, contacto_id, clave)
);
create index lucidbot_mensajes_contacto_idx on public.lucidbot_mensajes (company_id, contacto_id, enviado_en desc);
alter table public.lucidbot_mensajes enable row level security; alter table public.lucidbot_mensajes force row level security;
revoke all on public.lucidbot_mensajes from public, anon, authenticated;
create policy lucidbot_mensajes_ver on public.lucidbot_mensajes for select to authenticated using (app.rol_en(company_id) is not null);
grant select on public.lucidbot_mensajes to authenticated;
create policy lucidbot_mensajes_worker on public.lucidbot_mensajes for all to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());
grant select, insert, update, delete on public.lucidbot_mensajes to ecomviax_worker;

-- Hasta qué momento de actividad ya se leyó el texto de cada persona (para pedir solo lo nuevo).
alter table public.lucidbot_contactos add column mensajes_hasta timestamptz;

-- Estado de la lectura de mensajes, visible en Integraciones (sin datos de clientes).
alter table public.lucidbot_oauth add column mensajes_estado text, add column mensajes_error text, add column mensajes_en timestamptz;
grant select (mensajes_estado, mensajes_error, mensajes_en) on public.lucidbot_oauth to authenticated;
create or replace function app.lucidbot_mensajes_marcar(p_estado text, p_error text) returns void
language sql volatile security definer set search_path = '' as $$
  update public.lucidbot_oauth set mensajes_estado = p_estado, mensajes_error = left(p_error, 300), mensajes_en = now() where company_id = app.empresa_actual()
$$;
revoke execute on function app.lucidbot_mensajes_marcar(text, text) from public, anon, authenticated;
grant execute on function app.lucidbot_mensajes_marcar(text, text) to ecomviax_worker;

-- Quitar el permiso también borra los mensajes ya leídos.
create or replace function public.lucidbot_oauth_desconectar() returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid := app.empresa_admin_actual(); v_sec uuid;
begin
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  select secreto_id into v_sec from public.lucidbot_oauth where company_id = v_empresa;
  if v_sec is not null then delete from vault.secrets where id = v_sec; end if;
  update public.lucidbot_oauth set estado = 'revocada', secreto_id = null, mensajes_estado = null, mensajes_error = null, actualizada_en = now() where company_id = v_empresa;
  delete from public.lucidbot_mensajes where company_id = v_empresa;
  update public.lucidbot_contactos set mensajes_hasta = null where company_id = v_empresa;
end $$;
