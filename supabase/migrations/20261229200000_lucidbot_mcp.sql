-- LucidBot por MCP oficial (https://panel.lucidbot.co/mcp/): la persona inicia sesión en LucidBot y autoriza a ECOMVIAX, igual que con Dropi.
-- El permiso renovable queda CIFRADO en Vault. `herramientas` guarda solo la lista de funciones que ofrece LucidBot (nombres y descripción): sin datos de clientes.
create table public.lucidbot_oauth (
  company_id uuid primary key references public.empresas(id) on delete cascade,
  client_id text not null,
  secreto_id uuid,
  alcance text not null default 'mcp:tools',
  estado text not null default 'conectada' check (estado in ('conectada','revocada')),
  herramientas jsonb not null default '[]'::jsonb,
  conectada_por uuid,
  conectada_en timestamptz,
  actualizada_en timestamptz not null default now()
);
create table public.lucidbot_oauth_pendiente (
  state text primary key,
  company_id uuid not null references public.empresas(id) on delete cascade,
  user_id uuid not null,
  client_id text not null,
  redirect_uri text not null,
  code_verifier text not null,
  creada_en timestamptz not null default now()
);
alter table public.lucidbot_oauth enable row level security; alter table public.lucidbot_oauth force row level security;
alter table public.lucidbot_oauth_pendiente enable row level security; alter table public.lucidbot_oauth_pendiente force row level security;
revoke all on public.lucidbot_oauth, public.lucidbot_oauth_pendiente from public, anon, authenticated;
-- Los miembros ven el estado, nunca el id del secreto.
grant select (company_id, alcance, estado, herramientas, conectada_en, actualizada_en) on public.lucidbot_oauth to authenticated;
create policy lucidbot_oauth_ver on public.lucidbot_oauth for select to authenticated using (app.rol_en(company_id) is not null);
create policy lucidbot_pendiente_nada on public.lucidbot_oauth_pendiente for select to authenticated using (false);
create trigger auditar_lucidbot_oauth after insert or update or delete on public.lucidbot_oauth for each row execute function app.auditar();

create or replace function public.lucidbot_oauth_iniciar(p_state text, p_client_id text, p_redirect text, p_verifier text) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid := app.empresa_admin_actual();
begin
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  if length(p_state) < 20 or length(p_verifier) < 43 then raise exception 'parámetros inválidos' using errcode = '22023'; end if;
  delete from public.lucidbot_oauth_pendiente where creada_en < now() - interval '15 minutes' or (company_id = v_empresa and user_id = auth.uid());
  insert into public.lucidbot_oauth_pendiente (state, company_id, user_id, client_id, redirect_uri, code_verifier)
  values (p_state, v_empresa, auth.uid(), p_client_id, p_redirect, p_verifier);
end $$;

-- Un solo uso, 15 minutos, y solo para quien empezó.
create or replace function public.lucidbot_oauth_pendiente_leer(p_state text) returns table (client_id text, redirect_uri text, code_verifier text)
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if app.empresa_admin_actual() is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  return query
    delete from public.lucidbot_oauth_pendiente p
     where p.state = p_state and p.user_id = auth.uid() and p.company_id = app.empresa_admin_actual() and p.creada_en > now() - interval '15 minutes'
    returning p.client_id, p.redirect_uri, p.code_verifier;
end $$;

create or replace function public.lucidbot_oauth_guardar(p_client_id text, p_refresh text, p_alcance text, p_herramientas jsonb) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid := app.empresa_admin_actual(); v_actual uuid;
begin
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  if coalesce(p_refresh, '') = '' then raise exception 'falta el permiso renovable' using errcode = '22023'; end if;
  if jsonb_typeof(p_herramientas) is distinct from 'array' or length(p_herramientas::text) > 500000 then raise exception 'lista inválida' using errcode = '22023'; end if;
  select secreto_id into v_actual from public.lucidbot_oauth where company_id = v_empresa;
  if v_actual is not null and exists (select 1 from vault.secrets where id = v_actual) then
    perform vault.update_secret(v_actual, p_refresh);
  else
    v_actual := vault.create_secret(p_refresh, 'lucidbot_refresh_' || v_empresa::text, 'Permiso renovable de LucidBot (MCP)');
  end if;
  insert into public.lucidbot_oauth (company_id, client_id, secreto_id, alcance, estado, herramientas, conectada_por, conectada_en, actualizada_en)
  values (v_empresa, p_client_id, v_actual, p_alcance, 'conectada', p_herramientas, auth.uid(), now(), now())
  on conflict (company_id) do update
    set client_id = excluded.client_id, secreto_id = excluded.secreto_id, alcance = excluded.alcance, estado = 'conectada', herramientas = excluded.herramientas,
        conectada_por = excluded.conectada_por, conectada_en = excluded.conectada_en, actualizada_en = now();
end $$;

create or replace function public.lucidbot_oauth_desconectar() returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid := app.empresa_admin_actual(); v_sec uuid;
begin
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  select secreto_id into v_sec from public.lucidbot_oauth where company_id = v_empresa;
  if v_sec is not null then delete from vault.secrets where id = v_sec; end if;
  update public.lucidbot_oauth set estado = 'revocada', secreto_id = null, actualizada_en = now() where company_id = v_empresa;
end $$;

-- El worker lee y rota el permiso de SU empresa.
create or replace function app.lucidbot_credenciales() returns table (client_id text, refresh text)
language sql volatile security definer set search_path = '' as $$
  select o.client_id, s.decrypted_secret from public.lucidbot_oauth o join vault.decrypted_secrets s on s.id = o.secreto_id
   where o.company_id = app.empresa_actual() and o.estado = 'conectada'
$$;
create or replace function app.lucidbot_refresh_rotar(p_nuevo text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare v_sec uuid;
begin
  select secreto_id into v_sec from public.lucidbot_oauth where company_id = app.empresa_actual() and estado = 'conectada';
  if v_sec is null or coalesce(p_nuevo, '') = '' then return false; end if;
  perform vault.update_secret(v_sec, p_nuevo);
  update public.lucidbot_oauth set actualizada_en = now() where company_id = app.empresa_actual();
  return true;
end $$;
revoke execute on function app.lucidbot_credenciales(), app.lucidbot_refresh_rotar(text) from public, anon, authenticated;
grant execute on function app.lucidbot_credenciales(), app.lucidbot_refresh_rotar(text) to ecomviax_worker;
revoke execute on function public.lucidbot_oauth_iniciar(text, text, text, text), public.lucidbot_oauth_pendiente_leer(text),
  public.lucidbot_oauth_guardar(text, text, text, jsonb), public.lucidbot_oauth_desconectar() from public, anon;
grant execute on function public.lucidbot_oauth_iniciar(text, text, text, text), public.lucidbot_oauth_pendiente_leer(text),
  public.lucidbot_oauth_guardar(text, text, text, jsonb), public.lucidbot_oauth_desconectar() to authenticated;
