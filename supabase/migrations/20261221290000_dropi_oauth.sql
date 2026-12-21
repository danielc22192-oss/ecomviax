-- Conexión real de Dropi por OAuth (solo lectura de pedidos). Dropi no entrega una llave fija: la persona inicia sesión en Dropi
-- y autoriza; el permiso renovable (refresh token) se guarda CIFRADO en Vault. Ningún secreto vive en tablas visibles ni en el repositorio.
-- Esta migración NO activa la lectura de pedidos reales: las restricciones de modo 'simulado' siguen vigentes (D09).

create table public.dropi_oauth (
  company_id uuid primary key references public.empresas(id) on delete cascade,
  client_id text not null,
  secreto_id uuid,                                   -- id del secreto en Vault (refresh token)
  alcance text not null default 'read:orders',
  estado text not null default 'pendiente' check (estado in ('pendiente','conectada','revocada')),
  conectada_por uuid,
  conectada_en timestamptz,
  actualizada_en timestamptz not null default now()
);

create table public.dropi_oauth_pendiente (
  state text primary key,
  company_id uuid not null references public.empresas(id) on delete cascade,
  user_id uuid not null,
  client_id text not null,
  redirect_uri text not null,
  code_verifier text not null,
  creada_en timestamptz not null default now()
);

alter table public.dropi_oauth enable row level security; alter table public.dropi_oauth force row level security;
alter table public.dropi_oauth_pendiente enable row level security; alter table public.dropi_oauth_pendiente force row level security;
revoke all on public.dropi_oauth, public.dropi_oauth_pendiente from public, anon, authenticated;
-- Los miembros solo ven el estado (nunca el id del secreto).
grant select (company_id, client_id, alcance, estado, conectada_en, actualizada_en) on public.dropi_oauth to authenticated;
create policy dropi_oauth_ver on public.dropi_oauth for select to authenticated using (app.rol_en(company_id) is not null);
-- dropi_oauth_pendiente: nadie la lee directo (política que niega todo); solo las funciones de abajo la tocan.
create policy dropi_pendiente_nada on public.dropi_oauth_pendiente for select to authenticated using (false);

-- Auditoría: solo guarda ids y estados (el secreto vive en Vault, no en esta fila).
create trigger auditar_dropi_oauth after insert or update or delete on public.dropi_oauth
  for each row execute function app.auditar();

-- Propietario o admin de la empresa del usuario.
create or replace function app.empresa_admin_actual() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.company_id from public.miembros m where m.user_id = auth.uid() and m.rol in ('propietario','admin') limit 1
$$;
revoke execute on function app.empresa_admin_actual() from public, anon;
grant execute on function app.empresa_admin_actual() to authenticated;

-- 1) Empieza la conexión: guarda el estado anti-falsificación y el verificador PKCE (válidos 15 minutos).
create or replace function public.dropi_oauth_iniciar(p_state text, p_client_id text, p_redirect text, p_verifier text) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid := app.empresa_admin_actual();
begin
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  if length(p_state) < 20 or length(p_verifier) < 43 then raise exception 'parámetros inválidos' using errcode = '22023'; end if;
  delete from public.dropi_oauth_pendiente where creada_en < now() - interval '15 minutes' or (company_id = v_empresa and user_id = auth.uid());
  insert into public.dropi_oauth_pendiente (state, company_id, user_id, client_id, redirect_uri, code_verifier)
  values (p_state, v_empresa, auth.uid(), p_client_id, p_redirect, p_verifier);
end $$;

-- 2) Al volver de Dropi: devuelve (una sola vez) lo necesario para canjear el código. Solo el mismo usuario que empezó.
create or replace function public.dropi_oauth_pendiente_leer(p_state text) returns table (client_id text, redirect_uri text, code_verifier text)
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if app.empresa_admin_actual() is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  return query
    delete from public.dropi_oauth_pendiente p
     where p.state = p_state and p.user_id = auth.uid() and p.creada_en > now() - interval '15 minutes'
    returning p.client_id, p.redirect_uri, p.code_verifier;
end $$;

-- 3) Guarda el permiso renovable cifrado en Vault y marca la conexión como activa.
create or replace function public.dropi_oauth_guardar(p_client_id text, p_refresh text, p_alcance text) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid := app.empresa_admin_actual(); v_actual uuid;
begin
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  if coalesce(p_refresh, '') = '' then raise exception 'falta el permiso renovable' using errcode = '22023'; end if;
  select secreto_id into v_actual from public.dropi_oauth where company_id = v_empresa;
  if v_actual is not null and exists (select 1 from vault.secrets where id = v_actual) then
    perform vault.update_secret(v_actual, p_refresh);
  else
    v_actual := vault.create_secret(p_refresh, 'dropi_refresh_' || v_empresa::text, 'Permiso renovable de Dropi (solo lectura)');
  end if;
  insert into public.dropi_oauth (company_id, client_id, secreto_id, alcance, estado, conectada_por, conectada_en, actualizada_en)
  values (v_empresa, p_client_id, v_actual, p_alcance, 'conectada', auth.uid(), now(), now())
  on conflict (company_id) do update
    set client_id = excluded.client_id, secreto_id = excluded.secreto_id, alcance = excluded.alcance, estado = 'conectada',
        conectada_por = excluded.conectada_por, conectada_en = excluded.conectada_en, actualizada_en = now();
end $$;

-- 4) Desconectar: borra el secreto de Vault.
create or replace function public.dropi_oauth_desconectar() returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid := app.empresa_admin_actual(); v_sec uuid;
begin
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  select secreto_id into v_sec from public.dropi_oauth where company_id = v_empresa;
  if v_sec is not null then delete from vault.secrets where id = v_sec; end if;
  update public.dropi_oauth set estado = 'revocada', secreto_id = null, actualizada_en = now() where company_id = v_empresa;
end $$;

-- 5) Worker: lee y rota el permiso renovable de SU empresa (la fijada en la transacción).
create or replace function app.dropi_refresh_leer() returns text
language sql volatile security definer set search_path = '' as $$
  select s.decrypted_secret from public.dropi_oauth o join vault.decrypted_secrets s on s.id = o.secreto_id
   where o.company_id = app.empresa_actual() and o.estado = 'conectada'
$$;
create or replace function app.dropi_refresh_rotar(p_nuevo text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare v_sec uuid;
begin
  select secreto_id into v_sec from public.dropi_oauth where company_id = app.empresa_actual() and estado = 'conectada';
  if v_sec is null or coalesce(p_nuevo, '') = '' then return false; end if;
  perform vault.update_secret(v_sec, p_nuevo);
  update public.dropi_oauth set actualizada_en = now() where company_id = app.empresa_actual();
  return true;
end $$;
revoke execute on function app.dropi_refresh_leer(), app.dropi_refresh_rotar(text) from public, anon, authenticated;
grant execute on function app.dropi_refresh_leer(), app.dropi_refresh_rotar(text) to ecomviax_worker;

revoke execute on function public.dropi_oauth_iniciar(text, text, text, text), public.dropi_oauth_pendiente_leer(text),
  public.dropi_oauth_guardar(text, text, text), public.dropi_oauth_desconectar() from public, anon;
grant execute on function public.dropi_oauth_iniciar(text, text, text, text), public.dropi_oauth_pendiente_leer(text),
  public.dropi_oauth_guardar(text, text, text), public.dropi_oauth_desconectar() to authenticated;
