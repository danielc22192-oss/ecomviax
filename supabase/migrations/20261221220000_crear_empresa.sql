-- Fase 05: creación de la empresa propia al registrarse (una por usuario en esta etapa; se amplía en la Fase 13).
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
  insert into public.miembros (empresa_id, user_id, rol) values (v_empresa, v_user, 'propietario');
  return v_empresa;
end $$;

revoke all on function public.crear_empresa(text) from public, anon;
grant execute on function public.crear_empresa(text) to authenticated;
