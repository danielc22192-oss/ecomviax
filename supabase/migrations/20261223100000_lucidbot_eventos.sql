-- LucidBot (solo lectura): avisos (webhooks) que LucidBot envía a ECOMVIAX. Etapa 1 del Agente de mensajes.
-- No se envía nada a los clientes desde aquí. Cada aviso se guarda una sola vez (huella del contenido) y solo lo ven los miembros de la empresa.

create table public.lucidbot_eventos (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  huella text not null,                       -- sha256 del cuerpo recibido: evita duplicados si LucidBot reintenta
  tipo text not null default 'desconocido',   -- p. ej. mensaje_nuevo, cambio_de_etapa, conversacion_cerrada (según lo que LucidBot envíe)
  contacto_id text,
  recibido_en timestamptz not null default now(),
  payload jsonb not null,                     -- el aviso tal cual llegó; puede contener datos personales: solo se lee con RLS
  primary key (company_id, id),
  unique (company_id, huella)
);
create index lucidbot_eventos_lista_idx on public.lucidbot_eventos (company_id, recibido_en desc);
create index lucidbot_eventos_contacto_idx on public.lucidbot_eventos (company_id, contacto_id, recibido_en desc);

alter table public.lucidbot_eventos enable row level security; alter table public.lucidbot_eventos force row level security;
create policy lucidbot_eventos_ver on public.lucidbot_eventos for select to authenticated using (app.rol_en(company_id) is not null);
grant select on public.lucidbot_eventos to authenticated;
create policy lucidbot_eventos_worker_ver on public.lucidbot_eventos for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy lucidbot_eventos_worker_alta on public.lucidbot_eventos for insert to ecomviax_worker with check (company_id = app.empresa_actual());
grant select, insert on public.lucidbot_eventos to ecomviax_worker;
