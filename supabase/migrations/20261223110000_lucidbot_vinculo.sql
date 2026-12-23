-- LucidBot (solo lectura): vínculo de la empresa y catálogo sincronizado (etiquetas, flujos, campos personalizados).
-- No se envía nada a clientes. El token de LucidBot vive solo en el worker (variable de entorno), nunca en la base.

create table public.lucidbot_vinculo (
  company_id uuid primary key references public.empresas(id) on delete cascade,
  vinculado_en timestamptz not null default now(),
  ultima_sincronizacion timestamptz,
  estado text not null default 'pendiente' check (estado in ('pendiente','ok','error')),
  ultimo_error text,
  etiquetas int not null default 0,
  flujos int not null default 0,
  campos int not null default 0
);
create table public.lucidbot_catalogo (
  company_id uuid not null references public.empresas(id) on delete cascade,
  tipo text not null check (tipo in ('etiqueta','flujo','campo')),
  id_externo text not null,
  nombre text not null,
  sincronizado_en timestamptz not null default now(),
  primary key (company_id, tipo, id_externo)
);

alter table public.lucidbot_vinculo enable row level security; alter table public.lucidbot_vinculo force row level security;
alter table public.lucidbot_catalogo enable row level security; alter table public.lucidbot_catalogo force row level security;
create policy lucidbot_vinculo_ver on public.lucidbot_vinculo for select to authenticated using (app.rol_en(company_id) is not null);
create policy lucidbot_catalogo_ver on public.lucidbot_catalogo for select to authenticated using (app.rol_en(company_id) is not null);
grant select on public.lucidbot_vinculo, public.lucidbot_catalogo to authenticated;

create policy lucidbot_vinculo_worker_ver on public.lucidbot_vinculo for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy lucidbot_vinculo_worker_cambio on public.lucidbot_vinculo for update to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());
grant select, update on public.lucidbot_vinculo to ecomviax_worker;
create policy lucidbot_catalogo_worker_ver on public.lucidbot_catalogo for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy lucidbot_catalogo_worker_alta on public.lucidbot_catalogo for insert to ecomviax_worker with check (company_id = app.empresa_actual());
create policy lucidbot_catalogo_worker_cambio on public.lucidbot_catalogo for update to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());
create policy lucidbot_catalogo_worker_baja on public.lucidbot_catalogo for delete to ecomviax_worker using (company_id = app.empresa_actual());
grant select, insert, update, delete on public.lucidbot_catalogo to ecomviax_worker;

-- "Vincular LucidBot" / "Sincronizar ahora": solo propietario/admin. Crea el vínculo y encola una lectura (solo GET).
create or replace function public.vincular_lucidbot() returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid := app.empresa_admin_actual(); v_id uuid;
begin
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  insert into public.lucidbot_vinculo (company_id) values (v_empresa) on conflict (company_id) do nothing;
  perform set_config('app.empresa_id', v_empresa::text, true);
  v_id := app.encolar('lucidbot.sincronizar', '{}'::jsonb, 'lucidbot-manual-' || v_empresa::text || '-' || to_char(now(), 'YYYYMMDDHH24MI'), now());
  return v_id;
end $$;
revoke execute on function public.vincular_lucidbot() from public, anon;
grant execute on function public.vincular_lucidbot() to authenticated;
