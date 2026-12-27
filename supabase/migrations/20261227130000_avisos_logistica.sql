-- Etapa 4 de Logística: avisos de las revisiones programadas (9 am, 2 pm y 5 pm, hora de Colombia).
-- Solo lectura sobre los datos ya sincronizados; no envía nada a clientes. No guarda teléfonos ni direcciones.
create table public.avisos_logistica (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  tipo text not null check (tipo in ('shopify_sin_dropi','en_reparto','oficina_esperando','sin_confirmar')),
  pedido_id uuid,
  shopify_id uuid,
  detalle text not null,
  llamar boolean not null default false,          -- true: el cliente va en la lista de llamadas
  estado text not null default 'abierto' check (estado in ('abierto','resuelto')),
  creado_en timestamptz not null default now(),
  resuelto_en timestamptz,
  primary key (company_id, id),
  foreign key (company_id, pedido_id) references public.pedidos(company_id, id) on delete cascade,
  foreign key (company_id, shopify_id) references public.pedidos_shopify(company_id, id) on delete cascade,
  check ((pedido_id is not null) <> (shopify_id is not null))
);
create unique index avisos_logistica_vivo_pedido_idx on public.avisos_logistica (company_id, tipo, pedido_id) where estado = 'abierto' and pedido_id is not null;
create unique index avisos_logistica_vivo_shopify_idx on public.avisos_logistica (company_id, tipo, shopify_id) where estado = 'abierto' and shopify_id is not null;
create index avisos_logistica_lista_idx on public.avisos_logistica (company_id, estado, tipo, creado_en desc);

alter table public.avisos_logistica enable row level security; alter table public.avisos_logistica force row level security;
create policy avisos_logistica_ver on public.avisos_logistica for select to authenticated using (app.rol_en(company_id) is not null);
grant select on public.avisos_logistica to authenticated;
create policy avisos_logistica_worker_ver on public.avisos_logistica for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy avisos_logistica_worker_alta on public.avisos_logistica for insert to ecomviax_worker with check (company_id = app.empresa_actual());
create policy avisos_logistica_worker_cambio on public.avisos_logistica for update to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());
grant select, insert on public.avisos_logistica to ecomviax_worker;
grant update (estado, resuelto_en, detalle, llamar) on public.avisos_logistica to ecomviax_worker;
