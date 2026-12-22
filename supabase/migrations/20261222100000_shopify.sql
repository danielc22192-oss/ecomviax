-- Shopify (solo lectura): pedidos de la tienda y su cruce con Dropi.
-- Dropi no guarda el número de pedido de Shopify, así que el cruce es por teléfono + total + fecha cercana.
-- Del teléfono solo se guarda una huella (hash): nunca el número.

alter table public.pedidos add column telefono_hash text;
create index pedidos_telefono_idx on public.pedidos (company_id, telefono_hash) where telefono_hash is not null;

create table public.pedidos_shopify (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  id_externo text not null,
  numero text not null,
  creado_externo timestamptz not null,
  cancelado boolean not null default false,
  estado_pago text not null default '',
  total numeric(14,2) not null check (total >= 0),
  moneda text not null default 'COP',
  cliente_nombre text,
  telefono_hash text,
  dropi_pedido_id uuid,                       -- pedido de Dropi con el que se cruzó (null = falta en Dropi)
  sincronizado_en timestamptz not null default now(),
  primary key (company_id, id),
  unique (company_id, id_externo),
  foreign key (company_id, dropi_pedido_id) references public.pedidos(company_id, id) on delete set null (dropi_pedido_id)
);
create index pedidos_shopify_lista_idx on public.pedidos_shopify (company_id, creado_externo desc);
create index pedidos_shopify_faltan_idx on public.pedidos_shopify (company_id, creado_externo desc) where dropi_pedido_id is null and not cancelado;

alter table public.pedidos_shopify enable row level security; alter table public.pedidos_shopify force row level security;
create policy pedidos_shopify_ver on public.pedidos_shopify for select to authenticated using (app.rol_en(company_id) is not null);
grant select on public.pedidos_shopify to authenticated;
create policy pedidos_shopify_worker_ver on public.pedidos_shopify for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy pedidos_shopify_worker_alta on public.pedidos_shopify for insert to ecomviax_worker with check (company_id = app.empresa_actual());
create policy pedidos_shopify_worker_cambio on public.pedidos_shopify for update to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());
grant select, insert, update on public.pedidos_shopify to ecomviax_worker;
grant update (telefono_hash) on public.pedidos to ecomviax_worker;

-- "Activar Shopify": solo propietario/admin. Encola la primera lectura; el worker se reprograma solo cada 10 minutos.
-- El worker además exige que la empresa coincida con SHOPIFY_EMPRESA_ID (las llaves de Shopify son de una sola tienda).
create or replace function public.activar_shopify() returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_empresa uuid; v_id uuid;
begin
  select m.company_id into v_empresa from public.miembros m
   where m.user_id = auth.uid() and m.rol in ('propietario','admin') limit 1;
  if v_empresa is null then raise exception 'sin permiso' using errcode = '42501'; end if;
  perform set_config('app.empresa_id', v_empresa::text, true);
  v_id := app.encolar('shopify.sincronizar', '{}'::jsonb, 'shopify-manual-' || v_empresa::text || '-' || to_char(now(), 'YYYYMMDDHH24MI'), now());
  return v_id;
end $$;
revoke execute on function public.activar_shopify() from public, anon;
grant execute on function public.activar_shopify() to authenticated;
