-- Fase 04: cola de trabajos en PostgreSQL (D02), reintentos, idempotencia, programador, latido de workers,
-- eventos de dominio y ejecutor de acciones con aprobación de un solo uso y 24 h (D05).
-- Sin lógica de negocio: solo la base. Todo dato lleva company_id, RLS forzado y llaves compuestas.

-- ---------------------------------------------------------------------------
-- Límites por empresa
-- ---------------------------------------------------------------------------
create table public.limites_empresa (
  company_id uuid primary key references public.empresas(id) on delete cascade,
  max_trabajos_simultaneos int not null default 5 check (max_trabajos_simultaneos > 0),
  max_acciones_por_hora    int not null default 20 check (max_acciones_por_hora >= 0)
);

-- ---------------------------------------------------------------------------
-- Cola de trabajos
-- ---------------------------------------------------------------------------
create table public.trabajos (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  tipo text not null,
  payload jsonb not null default '{}',
  estado text not null default 'pendiente' check (estado in ('pendiente','en_proceso','completado','muerto')),
  intentos int not null default 0,
  max_intentos int not null default 5 check (max_intentos > 0),
  ejecutar_desde timestamptz not null default now(),
  clave_idempotencia text,
  reservado_por text,
  reservado_hasta timestamptz,
  ultimo_error text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  primary key (company_id, id)
);
create unique index trabajos_clave_idx on public.trabajos (company_id, clave_idempotencia) where clave_idempotencia is not null;
create index trabajos_listos_idx on public.trabajos (company_id, ejecutar_desde) where estado in ('pendiente','en_proceso');

create table public.programaciones (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  tipo text not null,
  payload jsonb not null default '{}',
  cada interval not null check (cada >= interval '1 minute'),
  proxima_ejecucion timestamptz not null,
  activa boolean not null default true,
  primary key (company_id, id)
);

create table public.eventos (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  tipo text not null,
  payload jsonb not null default '{}',
  creado_en timestamptz not null default now(),
  primary key (company_id, id)
);

-- Latido de workers: infraestructura, no pertenece a ninguna empresa.
create table public.latidos_worker (
  worker_id text primary key,
  iniciado_en timestamptz not null default now(),
  ultimo_latido timestamptz not null default now(),
  info jsonb not null default '{}'
);

-- ---------------------------------------------------------------------------
-- Acciones con efecto y aprobaciones (D05)
-- ---------------------------------------------------------------------------
create table public.acciones (
  company_id uuid not null references public.empresas(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  tipo text not null,
  payload jsonb not null default '{}',
  huella text not null,                         -- sha256(tipo + payload) al proponer; la aprobación queda atada a ella
  estado text not null default 'pendiente_aprobacion' check (estado in
    ('pendiente_aprobacion','aprobada','ejecutando','ejecutada','fallida','rechazada','vencida','resultado_desconocido')),
  requiere_aprobacion boolean not null default true check (requiere_aprobacion),  -- la excepción de plantillas (D05) llegará en su fase
  solicitada_por text not null,
  clave_idempotencia text,
  vence_en timestamptz not null default now() + interval '24 hours',
  iniciada_en timestamptz,
  resultado jsonb,
  creado_en timestamptz not null default now(),
  primary key (company_id, id)
);
create unique index acciones_clave_idx on public.acciones (company_id, clave_idempotencia) where clave_idempotencia is not null;

create table public.aprobaciones (
  company_id uuid not null,
  id uuid not null default gen_random_uuid(),
  accion_id uuid not null,
  huella text not null,
  decision text not null check (decision in ('aprobada','rechazada')),
  decidida_por uuid not null references auth.users(id),
  decidida_en timestamptz not null default now(),
  vence_en timestamptz not null,
  usada_en timestamptz,                         -- un solo uso
  primary key (company_id, id),
  unique (company_id, accion_id),               -- una decisión por acción
  foreign key (company_id, accion_id) references public.acciones (company_id, id) on delete cascade
);

-- Auditoría (misma función de la Fase 03)
create trigger auditar_acciones     after insert or update or delete on public.acciones     for each row execute function app.auditar();
create trigger auditar_aprobaciones after insert or update or delete on public.aprobaciones for each row execute function app.auditar();

-- Los eventos son de solo añadir
create or replace function app.solo_anadir() returns trigger language plpgsql set search_path = ''
as $$ begin raise exception 'esta tabla es de solo añadir'; end $$;
create trigger eventos_solo_anadir before update or delete on public.eventos for each row execute function app.solo_anadir();

-- ---------------------------------------------------------------------------
-- Funciones del worker (corren con RLS: solo ven la empresa fijada en la transacción)
-- ---------------------------------------------------------------------------
create or replace function app.encolar(p_tipo text, p_payload jsonb default '{}', p_clave text default null,
                                       p_desde timestamptz default now()) returns uuid
language plpgsql volatile set search_path = ''
as $$
declare v_id uuid; v_empresa uuid := app.empresa_actual();
begin
  if v_empresa is null then raise exception 'sin empresa fijada' using errcode = '42501'; end if;
  insert into public.trabajos (company_id, tipo, payload, clave_idempotencia, ejecutar_desde)
  values (v_empresa, p_tipo, p_payload, p_clave, p_desde)
  on conflict (company_id, clave_idempotencia) where clave_idempotencia is not null do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.trabajos where company_id = v_empresa and clave_idempotencia = p_clave;
  end if;
  return v_id;
end $$;

-- Reserva (con arriendo) el siguiente trabajo listo, respetando el límite de concurrencia por empresa.
-- Un trabajo cuyo arriendo venció (worker caído) vuelve a ser elegible; si ya agotó sus intentos, pasa a 'muerto'.
create or replace function app.reclamar_trabajo(p_worker text, p_arriendo interval default interval '5 minutes')
returns setof public.trabajos
language plpgsql volatile set search_path = ''
as $$
declare v_empresa uuid := app.empresa_actual(); v_limite int; v_activos int;
begin
  if v_empresa is null then raise exception 'sin empresa fijada' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext(v_empresa::text));   -- serializa reclamos de la misma empresa
  update public.trabajos set estado = 'muerto', ultimo_error = coalesce(ultimo_error, 'arriendo vencido tras agotar intentos'),
         actualizado_en = now()
   where company_id = v_empresa and estado = 'en_proceso' and reservado_hasta <= now() and intentos >= max_intentos;
  select coalesce(max(max_trabajos_simultaneos), 5) into v_limite from public.limites_empresa where company_id = v_empresa;
  select count(*) into v_activos from public.trabajos where company_id = v_empresa and estado = 'en_proceso' and reservado_hasta > now();
  if v_activos >= v_limite then return; end if;
  return query
    update public.trabajos t
       set estado = 'en_proceso', intentos = t.intentos + 1, reservado_por = p_worker,
           reservado_hasta = now() + p_arriendo, actualizado_en = now()
     where (t.company_id, t.id) = (
       select s.company_id, s.id from public.trabajos s
        where s.company_id = v_empresa
          and ((s.estado = 'pendiente' and s.ejecutar_desde <= now()) or (s.estado = 'en_proceso' and s.reservado_hasta <= now()))
        order by s.ejecutar_desde, s.creado_en limit 1 for update skip locked)
    returning t.*;
end $$;

-- Solo quien tiene el arriendo vigente puede completar o fallar (evita que un worker "zombi" pise a otro).
create or replace function app.completar_trabajo(p_id uuid, p_worker text) returns boolean
language plpgsql volatile set search_path = ''
as $$
begin
  update public.trabajos set estado = 'completado', reservado_hasta = null, actualizado_en = now()
   where company_id = app.empresa_actual() and id = p_id and estado = 'en_proceso'
     and reservado_por = p_worker and reservado_hasta > now();
  return found;
end $$;

create or replace function app.fallar_trabajo(p_id uuid, p_worker text, p_error text) returns text
language plpgsql volatile set search_path = ''
as $$
declare v_estado text;
begin
  update public.trabajos t
     set estado = case when t.intentos >= t.max_intentos then 'muerto' else 'pendiente' end,
         ejecutar_desde = now() + make_interval(secs => least(10 * power(2, t.intentos - 1), 3600)),
         ultimo_error = left(p_error, 2000), reservado_hasta = null, actualizado_en = now()
   where t.company_id = app.empresa_actual() and t.id = p_id and t.estado = 'en_proceso'
     and t.reservado_por = p_worker and t.reservado_hasta > now()
  returning t.estado into v_estado;
  return v_estado;   -- null si ya no tenía el arriendo
end $$;

-- Programador: crea los trabajos vencidos de las programaciones, sin duplicar aunque se llame varias veces.
create or replace function app.ejecutar_programaciones() returns int
language plpgsql volatile set search_path = ''
as $$
declare r public.programaciones; v_n int := 0; v_siguiente timestamptz;
begin
  for r in select * from public.programaciones
            where company_id = app.empresa_actual() and activa and proxima_ejecucion <= now()
            for update skip locked loop
    perform app.encolar(r.tipo, r.payload, 'prog:' || r.id || ':' || extract(epoch from r.proxima_ejecucion)::text, r.proxima_ejecucion);
    v_siguiente := r.proxima_ejecucion + r.cada * (floor(extract(epoch from now() - r.proxima_ejecucion) / extract(epoch from r.cada)) + 1);
    update public.programaciones set proxima_ejecucion = v_siguiente where company_id = r.company_id and id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Eventos de dominio: se guardan y generan un trabajo (una sola vez por evento).
create or replace function app.publicar_evento(p_tipo text, p_payload jsonb default '{}') returns uuid
language plpgsql volatile set search_path = ''
as $$
declare v_id uuid; v_empresa uuid := app.empresa_actual();
begin
  if v_empresa is null then raise exception 'sin empresa fijada' using errcode = '42501'; end if;
  insert into public.eventos (company_id, tipo, payload) values (v_empresa, p_tipo, p_payload) returning id into v_id;
  perform app.encolar('evento.' || p_tipo, jsonb_build_object('evento_id', v_id), 'evento:' || v_id);
  return v_id;
end $$;

-- Latido: el worker avisa que sigue vivo.
create or replace function app.latido(p_worker text, p_info jsonb default '{}') returns void
language sql volatile set search_path = ''
as $$
  insert into public.latidos_worker (worker_id, info) values (p_worker, p_info)
  on conflict (worker_id) do update set ultimo_latido = now(), info = excluded.info
$$;

-- Qué empresas tienen trabajo listo o programaciones vencidas (solo devuelve ids; el resto exige contexto de empresa).
create or replace function app.empresas_con_trabajo() returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select company_id from public.trabajos
   where (estado = 'pendiente' and ejecutar_desde <= now()) or (estado = 'en_proceso' and reservado_hasta <= now())
  union
  select company_id from public.programaciones where activa and proxima_ejecucion <= now()
$$;

-- ---------------------------------------------------------------------------
-- Ejecutor de acciones (D05): proponer -> aprobar (humano) -> reservar (un solo uso) -> registrar resultado
-- ---------------------------------------------------------------------------
create or replace function app.huella_accion(p_tipo text, p_payload jsonb) returns text
language sql immutable set search_path = ''
as $$ select encode(sha256(convert_to(p_tipo || '|' || p_payload::text, 'UTF8')), 'hex') $$;

create or replace function app.proponer_accion(p_tipo text, p_payload jsonb, p_clave text, p_solicitante text) returns uuid
language plpgsql volatile set search_path = ''
as $$
declare v_id uuid; v_empresa uuid := app.empresa_actual();
begin
  if v_empresa is null then raise exception 'sin empresa fijada' using errcode = '42501'; end if;
  insert into public.acciones (company_id, tipo, payload, huella, solicitada_por, clave_idempotencia)
  values (v_empresa, p_tipo, p_payload, app.huella_accion(p_tipo, p_payload), p_solicitante, p_clave)
  on conflict (company_id, clave_idempotencia) where clave_idempotencia is not null do nothing
  returning id into v_id;
  if v_id is null then select id into v_id from public.acciones where company_id = v_empresa and clave_idempotencia = p_clave; end if;
  return v_id;
end $$;

-- Un humano (propietario o admin de la empresa) aprueba o rechaza una acción concreta.
create or replace function public.decidir_accion(p_accion uuid, p_aprobar boolean) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare a public.acciones;
begin
  select * into a from public.acciones where id = p_accion for update;
  if not found or not app.es_admin_de(a.company_id) then raise exception 'acción no encontrada' using errcode = '42501'; end if;
  if a.estado <> 'pendiente_aprobacion' then raise exception 'la acción ya fue decidida (%)', a.estado using errcode = '23505'; end if;
  if a.vence_en <= now() then
    update public.acciones set estado = 'vencida' where company_id = a.company_id and id = a.id;
    return 'vencida';
  end if;
  insert into public.aprobaciones (company_id, accion_id, huella, decision, decidida_por, vence_en)
  values (a.company_id, a.id, a.huella, case when p_aprobar then 'aprobada' else 'rechazada' end, auth.uid(), a.vence_en);
  update public.acciones set estado = case when p_aprobar then 'aprobada' else 'rechazada' end where company_id = a.company_id and id = a.id;
  return case when p_aprobar then 'aprobada' else 'rechazada' end;
end $$;

-- Antes de ejecutar, el worker reserva la acción. Devuelve 'ok' solo una vez y solo si todo coincide.
create or replace function app.reservar_ejecucion(p_accion uuid) returns text
language plpgsql volatile set search_path = ''
as $$
declare a public.acciones; ap public.aprobaciones; v_limite int; v_recientes int; v_empresa uuid := app.empresa_actual();
begin
  select * into a from public.acciones where company_id = v_empresa and id = p_accion for update;
  if not found then return 'no_existe'; end if;
  if a.estado <> 'aprobada' then return 'no_aprobada'; end if;
  select * into ap from public.aprobaciones where company_id = v_empresa and accion_id = a.id for update;
  if not found or ap.decision <> 'aprobada' or ap.usada_en is not null then return 'no_aprobada'; end if;
  if ap.vence_en <= now() or a.vence_en <= now() then
    update public.acciones set estado = 'vencida' where company_id = v_empresa and id = a.id;
    return 'vencida';
  end if;
  if ap.huella <> a.huella or a.huella <> app.huella_accion(a.tipo, a.payload) then return 'huella_distinta'; end if;
  select coalesce(max(max_acciones_por_hora), 20) into v_limite from public.limites_empresa where company_id = v_empresa;
  select count(*) into v_recientes from public.acciones
   where company_id = v_empresa and iniciada_en > now() - interval '1 hour';
  if v_recientes >= v_limite then return 'limite'; end if;
  update public.aprobaciones set usada_en = now() where company_id = v_empresa and id = ap.id;
  update public.acciones set estado = 'ejecutando', iniciada_en = now() where company_id = v_empresa and id = a.id;
  return 'ok';
end $$;

create or replace function app.registrar_resultado(p_accion uuid, p_estado text, p_resultado jsonb default '{}') returns boolean
language plpgsql volatile set search_path = ''
as $$
begin
  if p_estado not in ('ejecutada','fallida','resultado_desconocido') then raise exception 'estado inválido'; end if;
  update public.acciones set estado = p_estado, resultado = p_resultado
   where company_id = app.empresa_actual() and id = p_accion and estado = 'ejecutando';
  return found;
end $$;

-- Mantenimiento por empresa: acciones sin decisión a tiempo -> vencida; acciones "ejecutando" huérfanas (worker caído)
-- -> resultado_desconocido. Nunca se reintentan solas.
create or replace function app.mantener_acciones(p_huerfana interval default interval '10 minutes') returns int
language plpgsql volatile set search_path = ''
as $$
declare v_n int := 0; v_k int;
begin
  update public.acciones set estado = 'vencida'
   where company_id = app.empresa_actual() and estado in ('pendiente_aprobacion','aprobada') and vence_en <= now();
  get diagnostics v_k = row_count; v_n := v_n + v_k;
  update public.acciones set estado = 'resultado_desconocido', resultado = jsonb_build_object('motivo', 'worker caído durante la ejecución')
   where company_id = app.empresa_actual() and estado = 'ejecutando' and iniciada_en < now() - p_huerfana;
  get diagnostics v_k = row_count; v_n := v_n + v_k;
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- Permisos y RLS (cerrado por defecto)
-- ---------------------------------------------------------------------------
revoke all on public.limites_empresa, public.trabajos, public.programaciones, public.eventos, public.latidos_worker,
              public.acciones, public.aprobaciones from public, anon, authenticated;
revoke execute on all functions in schema app from public, anon;

-- Usuarios: solo lectura según su empresa (las escrituras pasan por funciones).
grant select on public.trabajos, public.eventos, public.acciones, public.aprobaciones, public.limites_empresa to authenticated;
grant execute on function public.decidir_accion(uuid, boolean) to authenticated;
revoke execute on function public.decidir_accion(uuid, boolean) from public, anon;

-- Worker
grant select, insert, update on public.trabajos to ecomviax_worker;
grant select, update on public.programaciones to ecomviax_worker;
grant select, insert on public.eventos to ecomviax_worker;
grant select on public.limites_empresa to ecomviax_worker;
grant select, insert on public.acciones to ecomviax_worker;
grant update (estado, resultado, iniciada_en) on public.acciones to ecomviax_worker;   -- no puede cambiar tipo ni payload
grant select on public.aprobaciones to ecomviax_worker;
grant update (usada_en) on public.aprobaciones to ecomviax_worker;
grant select, insert, update on public.latidos_worker to ecomviax_worker;
grant execute on function app.encolar(text, jsonb, text, timestamptz), app.reclamar_trabajo(text, interval),
  app.completar_trabajo(uuid, text), app.fallar_trabajo(uuid, text, text), app.ejecutar_programaciones(),
  app.publicar_evento(text, jsonb), app.latido(text, jsonb), app.empresas_con_trabajo(), app.huella_accion(text, jsonb),
  app.proponer_accion(text, jsonb, text, text), app.reservar_ejecucion(uuid), app.registrar_resultado(uuid, text, jsonb),
  app.mantener_acciones(interval) to ecomviax_worker;
grant execute on function app.huella_accion(text, jsonb) to authenticated;

alter table public.limites_empresa enable row level security; alter table public.limites_empresa force row level security;
alter table public.trabajos        enable row level security; alter table public.trabajos        force row level security;
alter table public.programaciones  enable row level security; alter table public.programaciones  force row level security;
alter table public.eventos         enable row level security; alter table public.eventos         force row level security;
alter table public.latidos_worker  enable row level security; alter table public.latidos_worker  force row level security;
alter table public.acciones        enable row level security; alter table public.acciones        force row level security;
alter table public.aprobaciones    enable row level security; alter table public.aprobaciones    force row level security;

-- Usuarios (authenticated)
create policy limites_ver  on public.limites_empresa for select to authenticated using (app.es_admin_de(company_id));
create policy trabajos_ver on public.trabajos        for select to authenticated using (app.es_admin_de(company_id));
create policy eventos_ver  on public.eventos         for select to authenticated using (app.es_admin_de(company_id));
create policy acciones_ver on public.acciones        for select to authenticated using (app.rol_en(company_id) is not null);
create policy aprob_ver    on public.aprobaciones    for select to authenticated using (app.rol_en(company_id) is not null);

-- Worker: solo la empresa fijada en la transacción
create policy limites_worker on public.limites_empresa for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy trabajos_worker_ver on public.trabajos for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy trabajos_worker_alta on public.trabajos for insert to ecomviax_worker with check (company_id = app.empresa_actual());
create policy trabajos_worker_cambio on public.trabajos for update to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());
create policy prog_worker_ver on public.programaciones for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy prog_worker_cambio on public.programaciones for update to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());
create policy eventos_worker_ver on public.eventos for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy eventos_worker_alta on public.eventos for insert to ecomviax_worker with check (company_id = app.empresa_actual());
create policy acciones_worker_ver on public.acciones for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy acciones_worker_alta on public.acciones for insert to ecomviax_worker with check (company_id = app.empresa_actual());
create policy acciones_worker_cambio on public.acciones for update to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());
create policy aprob_worker_ver on public.aprobaciones for select to ecomviax_worker using (company_id = app.empresa_actual());
create policy aprob_worker_cambio on public.aprobaciones for update to ecomviax_worker
  using (company_id = app.empresa_actual()) with check (company_id = app.empresa_actual());
create policy latidos_worker_todo on public.latidos_worker for all to ecomviax_worker using (true) with check (true);
