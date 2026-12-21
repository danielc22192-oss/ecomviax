-- Fase 03 (ajuste): nombres de columnas según la arquitectura. empresa_id -> company_id en todas las tablas de negocio.
-- (La tabla `empresas` queda con `id`, porque ella misma es la empresa.) Los nombres de funciones no cambian.
alter table public.miembros     rename column empresa_id to company_id;
alter table public.auditoria    rename column empresa_id to company_id;
alter table public.uso_empresa  rename column empresa_id to company_id;
alter index public.auditoria_empresa_idx rename to auditoria_company_idx;

create or replace function app.rol_en(p_empresa uuid) returns text
language sql stable security definer set search_path = ''
as $$ select rol from public.miembros where company_id = p_empresa and user_id = auth.uid() $$;

create or replace function app.auditar() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_fila  jsonb := to_jsonb(coalesce(new, old));
  v_empresa uuid := coalesce((v_fila->>'company_id'), (v_fila->>'id'))::uuid;
begin
  insert into public.auditoria (company_id, actor_user, actor_rol_db, accion, tabla, registro_id, antes, despues)
  values (v_empresa, auth.uid(), session_user, tg_op, tg_table_name, v_fila->>'id',
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

create or replace function app.registrar_uso(p_metrica text, p_cantidad bigint) returns void
language sql volatile set search_path = ''
as $$
  insert into public.uso_empresa (company_id, periodo, metrica, cantidad)
  values (app.empresa_actual(), date_trunc('month', now())::date, p_metrica, p_cantidad)
  on conflict (company_id, periodo, metrica)
  do update set cantidad = public.uso_empresa.cantidad + excluded.cantidad
$$;

create or replace function public.crear_empresa(p_nombre text) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_empresa uuid;
begin
  if v_user is null then raise exception 'se requiere iniciar sesión' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_nombre, ''))) < 2 then raise exception 'el nombre de la empresa es muy corto' using errcode = '22023'; end if;
  if exists (select 1 from public.miembros where user_id = v_user) then
    raise exception 'ya perteneces a una empresa' using errcode = '23505';
  end if;
  insert into public.empresas (nombre) values (btrim(p_nombre)) returning id into v_empresa;
  insert into public.miembros (company_id, user_id, rol) values (v_empresa, v_user, 'propietario');
  return v_empresa;
end $$;

-- Llaves compuestas (company_id, id): las tablas hijas las usan para no poder apuntar a otra empresa.
alter table public.miembros add constraint miembros_company_id_id_key unique (company_id, id);
