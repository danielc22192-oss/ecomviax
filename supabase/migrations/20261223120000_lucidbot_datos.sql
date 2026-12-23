-- LucidBot (solo lectura): oportunidades del CRM y estado de cada contacto (horas del último mensaje y etiquetas).
-- Del contacto se guarda lo mínimo: id, nombre, canal, horas y etiquetas. Nunca teléfono, correo ni texto de mensajes.
create table public.lucidbot_oportunidades (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id_externo text not null,
  pipeline_id text not null,
  pipeline text not null,
  etapa text not null default '',
  estado text not null default '',
  contacto_id text,
  creada_en timestamptz,
  actualizada_en timestamptz,
  sincronizado_en timestamptz not null default now(),
  primary key (company_id, id_externo)
);
create index lucidbot_oportunidades_contacto_idx on public.lucidbot_oportunidades (company_id, contacto_id);

create table public.lucidbot_contactos (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id_externo text not null,
  nombre text not null default '',
  canal int,
  alta_en timestamptz,
  ultimo_enviado timestamptz,        -- last_sent: último mensaje que LucidBot le envió
  ultima_interaccion timestamptz,    -- last_interaction: última vez que el cliente escribió o interactuó
  etiquetas text[] not null default '{}',
  sincronizado_en timestamptz not null default now(),
  -- Actividad más reciente de cualquier tipo: es la fecha con la que se filtra el periodo en la aplicación.
  actividad_en timestamptz generated always as (greatest(alta_en, ultimo_enviado, ultima_interaccion)) stored,
  primary key (company_id, id_externo)
);
create index lucidbot_contactos_actividad_idx on public.lucidbot_contactos (company_id, actividad_en desc);

alter table public.lucidbot_vinculo add column oportunidades int not null default 0, add column contactos int not null default 0,
  add column contactos_pendientes int not null default 0;

alter table public.lucidbot_oportunidades enable row level security; alter table public.lucidbot_oportunidades force row level security;
alter table public.lucidbot_contactos enable row level security; alter table public.lucidbot_contactos force row level security;
create policy lucidbot_oportunidades_ver on public.lucidbot_oportunidades for select to authenticated using (app.rol_en(company_id) is not null);
create policy lucidbot_contactos_ver on public.lucidbot_contactos for select to authenticated using (app.rol_en(company_id) is not null);
grant select on public.lucidbot_oportunidades, public.lucidbot_contactos to authenticated;
create policy lucidbot_oportunidades_worker on public.lucidbot_oportunidades for all to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());
create policy lucidbot_contactos_worker on public.lucidbot_contactos for all to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());
grant select, insert, update, delete on public.lucidbot_oportunidades, public.lucidbot_contactos to ecomviax_worker;
