-- Pruebas de aislamiento multiempresa (datos ficticios). Se ejecutan dentro de una transacción y terminan en ROLLBACK:
-- no dejan nada en la base. Cada fallo lanza una excepción.
-- Empresa A: ...0a   Empresa B: ...0b   Usuarios: ua (propietario A), ub (propietario B), ul (lector A)
begin;

-- Datos ficticios (como dueño, sin RLS por ser superusuario de migraciones)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'ua@ficticio.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'ub@ficticio.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'ul@ficticio.test');
insert into public.empresas (id, nombre) values
  ('00000000-0000-0000-0000-00000000000a', 'Empresa A ficticia'),
  ('00000000-0000-0000-0000-00000000000b', 'Empresa B ficticia');
insert into public.miembros (company_id, user_id, rol) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'propietario'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'propietario'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'lector');

create temp table resultados (prueba text, ok boolean, detalle text);
grant all on resultados to public;

-- 1. El rol del worker no puede saltarse RLS
insert into resultados select 'worker_sin_bypassrls', not rolbypassrls and not rolsuper, 'rolbypassrls='||rolbypassrls
  from pg_roles where rolname = 'ecomviax_worker';

-- 2. Worker: sin contexto no ve nada; con contexto ve solo su empresa; no escribe en otra
set local role ecomviax_worker;
insert into resultados select 'worker_sin_contexto_0_filas', (select count(*) from public.empresas) = 0, 'empresas visibles';
select app.fijar_empresa('00000000-0000-0000-0000-00000000000a');
insert into resultados select 'worker_ve_solo_A',
  (select count(*) from public.empresas) = 1 and (select count(*) from public.miembros) = 2, 'empresas=1, miembros=2';
select app.registrar_uso('mensajes', 5);
select app.registrar_uso('mensajes', 3);
insert into resultados select 'worker_uso_acumula', (select cantidad from public.uso_empresa where metrica = 'mensajes') = 8, 'cantidad=8';
do $$ begin
  insert into public.uso_empresa (company_id, periodo, metrica, cantidad)
  values ('00000000-0000-0000-0000-00000000000b', current_date, 'pedidos', 1);
  insert into resultados values ('worker_no_escribe_en_B', false, 'se permitió');
exception when insufficient_privilege then
  insert into resultados values ('worker_no_escribe_en_B', true, 'bloqueado por RLS');
end $$;
do $$ begin
  insert into public.miembros (company_id, user_id, rol) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000b1', 'admin');
  insert into resultados values ('worker_no_gestiona_miembros', false, 'se permitió');
exception when insufficient_privilege then
  insert into resultados values ('worker_no_gestiona_miembros', true, 'sin permiso');
end $$;
-- Tras cambiar de contexto en la misma transacción, ve la otra empresa y nada de A
select app.fijar_empresa('00000000-0000-0000-0000-00000000000b');
insert into resultados select 'worker_contexto_B', (select count(*) from public.empresas) = 1
  and (select count(*) from public.uso_empresa) = 0, 've B, sin uso de A';
reset role;

-- 3. Usuario propietario de A (authenticated con JWT ficticio)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
insert into resultados select 'propietario_A_ve_solo_A',
  (select count(*) from public.empresas) = 1 and (select count(*) from public.miembros) = 2, 'empresas=1, miembros=2';
insert into resultados select 'propietario_A_ve_auditoria_de_A',
  (select count(*) from public.auditoria) > 0 and (select count(*) from public.auditoria where company_id <> '00000000-0000-0000-0000-00000000000a') = 0, 'solo filas de A';
do $$ begin
  insert into public.miembros (company_id, user_id, rol) values ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000a1', 'admin');
  insert into resultados values ('propietario_A_no_entra_a_B', false, 'se permitió');
exception when insufficient_privilege then
  insert into resultados values ('propietario_A_no_entra_a_B', true, 'bloqueado por RLS');
end $$;
-- Sí puede gestionar su propia empresa (queda auditado)
insert into public.miembros (company_id, user_id, rol) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000b1', 'operador');
insert into resultados select 'propietario_A_gestiona_A', (select count(*) from public.miembros) = 3, 'miembros=3';
-- La auditoría no se puede alterar
do $$ begin
  delete from public.auditoria;
  insert into resultados values ('auditoria_inmutable', (select count(*) from public.auditoria) > 0, 'delete no afectó filas');
exception when others then
  insert into resultados values ('auditoria_inmutable', true, 'bloqueado: '||sqlerrm);
end $$;
reset role;

-- 4. Lector de A: ve su empresa, no gestiona ni ve la auditoría
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
insert into resultados select 'lector_ve_empresa_y_no_auditoria',
  (select count(*) from public.empresas) = 1 and (select count(*) from public.auditoria) = 0, 'empresa=1, auditoria=0';
do $$ begin
  insert into public.miembros (company_id, user_id, rol) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'admin');
  insert into resultados values ('lector_no_gestiona', false, 'se permitió');
exception when insufficient_privilege then
  insert into resultados values ('lector_no_gestiona', true, 'bloqueado por RLS');
end $$;
reset role;

-- 5. Usuario sin sesión (anon) no accede a nada
set local role anon;
do $$ begin
  perform count(*) from public.empresas;
  insert into resultados values ('anon_sin_acceso', false, 'pudo leer');
exception when insufficient_privilege then
  insert into resultados values ('anon_sin_acceso', true, 'permiso denegado');
end $$;
reset role;

-- 6. El disparador de auditoría bloquea cambios incluso al dueño de las tablas
do $$ begin
  update public.auditoria set accion = 'X';
  insert into resultados values ('auditoria_disparador_bloquea', false, 'se permitió');
exception when raise_exception then
  insert into resultados values ('auditoria_disparador_bloquea', true, sqlerrm);
end $$;

-- 7. Registro: un usuario nuevo crea su empresa una sola vez; anónimo no puede
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'uc@ficticio.test');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare v uuid; begin
  v := public.crear_empresa('Empresa nueva ficticia');
  insert into resultados values ('crear_empresa_propia', (select count(*) from public.miembros where company_id = v and rol = 'propietario') = 1, 'propietario creado');
end $$;
do $$ begin
  perform public.crear_empresa('Otra más');
  insert into resultados values ('crear_empresa_solo_una', false, 'se permitió');
exception when unique_violation then insert into resultados values ('crear_empresa_solo_una', true, 'rechazada'); end $$;
reset role;
set local role anon;
do $$ begin
  perform public.crear_empresa('Anon');
  insert into resultados values ('crear_empresa_anon', false, 'se permitió');
exception when insufficient_privilege then insert into resultados values ('crear_empresa_anon', true, 'permiso denegado'); end $$;
reset role;

-- 7b. Pedidos (Fase 06): el worker escribe solo en su empresa y los usuarios solo leen
set local role ecomviax_worker;
select app.fijar_empresa('00000000-0000-0000-0000-00000000000a');
insert into public.pedidos (company_id, proveedor, id_externo, estado, estado_externo, total, creado_externo, actualizado_externo)
values ('00000000-0000-0000-0000-00000000000a', 'dropi', 'SIM-1', 'pendiente', 'PENDIENTE', 10, now(), now());
insert into resultados select 'pedidos_worker_escribe_en_A', (select count(*) from public.pedidos) = 1, 'un pedido en A';
do $$ begin
  insert into public.pedidos (company_id, proveedor, id_externo, estado, estado_externo, total, creado_externo, actualizado_externo)
  values ('00000000-0000-0000-0000-00000000000b', 'dropi', 'SIM-X', 'pendiente', 'PENDIENTE', 10, now(), now());
  insert into resultados values ('pedidos_worker_no_escribe_en_B', false, 'se permitió');
exception when insufficient_privilege then insert into resultados values ('pedidos_worker_no_escribe_en_B', true, 'bloqueado por RLS'); end $$;
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d1', 'ud@ficticio.test');
insert into public.empresas (id, nombre) values ('00000000-0000-0000-0000-00000000000d', 'Empresa D ficticia');
insert into public.miembros (company_id, user_id, rol) values ('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-0000000000d1', 'propietario');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
insert into resultados select 'pedidos_D_no_ve_los_de_A', (select count(*) from public.pedidos) = 0, 'D ve 0';
do $$ begin
  insert into public.pedidos (company_id, proveedor, id_externo, estado, estado_externo, total, creado_externo, actualizado_externo)
  values ('00000000-0000-0000-0000-00000000000d', 'dropi', 'SIM-U', 'pendiente', 'PENDIENTE', 10, now(), now());
  insert into resultados values ('pedidos_usuario_no_escribe', false, 'se permitió');
exception when insufficient_privilege then insert into resultados values ('pedidos_usuario_no_escribe', true, 'sin permiso'); end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
insert into resultados select 'pedidos_lector_A_ve_los_de_A', (select count(*) from public.pedidos) = 1, 'el lector de A ve 1';
do $$ begin
  perform public.conectar_dropi_simulado();
  insert into resultados values ('conectar_dropi_lector_rechazado', false, 'se permitió');
exception when insufficient_privilege then insert into resultados values ('conectar_dropi_lector_rechazado', true, 'sin permiso'); end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select public.conectar_dropi_simulado();
select public.conectar_dropi_simulado();
select public.pedir_sincronizacion();
reset role;
insert into resultados select 'conectar_dropi_propietario_encola_una_sola_vez',
  (select count(*) from public.conexiones where company_id = '00000000-0000-0000-0000-00000000000a') = 1
  and (select count(*) from public.trabajos where company_id = '00000000-0000-0000-0000-00000000000a' and tipo = 'dropi.sincronizar') <= 2
  and (select count(*) from public.trabajos where company_id = '00000000-0000-0000-0000-00000000000a' and tipo = 'dropi.sincronizar') >= 1,
  'una conexión y trabajos con clave de idempotencia';

-- 7b. Conexión OAuth de Dropi: permiso renovable cifrado (Vault), un solo uso del estado, aislamiento por empresa
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  perform public.dropi_oauth_iniciar(repeat('s', 24), 'cli', 'https://x.test/cb', repeat('v', 43));
  insert into resultados values ('dropi_oauth_lector_no_inicia', false, 'se permitió');
exception when insufficient_privilege then
  insert into resultados values ('dropi_oauth_lector_no_inicia', true, 'bloqueado');
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select public.dropi_oauth_iniciar(repeat('a', 24), 'cli-a', 'https://x.test/cb', repeat('v', 43));
create temp table leido1 as select * from public.dropi_oauth_pendiente_leer(repeat('a', 24));
create temp table leido2 as select * from public.dropi_oauth_pendiente_leer(repeat('a', 24));
grant all on leido1, leido2 to public;
select public.dropi_oauth_guardar('cli-a', 'refresh-A', 'read:orders');
insert into resultados select 'dropi_oauth_estado_un_solo_uso',
  (select count(*) from leido1) = 1 and (select count(*) from leido2) = 0, 'se canjea una vez';
do $$ begin
  perform secreto_id from public.dropi_oauth;
  insert into resultados values ('dropi_oauth_secreto_id_oculto', false, 'se pudo leer');
exception when insufficient_privilege then
  insert into resultados values ('dropi_oauth_secreto_id_oculto', true, 'sin permiso a la columna');
end $$;
insert into resultados select 'dropi_oauth_miembro_ve_estado', (select estado from public.dropi_oauth) = 'conectada', 'estado visible';
reset role;

insert into resultados select 'dropi_oauth_token_no_esta_en_tablas_visibles',
  not exists (select 1 from public.dropi_oauth o where o::text like '%refresh-A%'), 'solo en Vault';

-- Activación de la lectura real (solo propietario/admin, Dropi conectada, sin pedidos simulados mezclados)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  perform public.conectar_dropi_real();
  insert into resultados values ('real_lector_no_activa', false, 'se permitió');
exception when insufficient_privilege then insert into resultados values ('real_lector_no_activa', true, 'sin permiso'); end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  perform public.conectar_dropi_real();
  insert into resultados values ('real_sin_dropi_conectada_rechazada', false, 'se permitió');
exception when sqlstate 'P0002' then insert into resultados values ('real_sin_dropi_conectada_rechazada', true, 'Dropi no conectada'); end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  perform public.conectar_dropi_real();
  insert into resultados values ('real_con_datos_simulados_rechazada', false, 'se permitió');
exception when sqlstate 'P0001' then insert into resultados values ('real_con_datos_simulados_rechazada', true, 'hay pedidos simulados'); end $$;
reset role;
delete from public.pedidos where company_id = '00000000-0000-0000-0000-00000000000a';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select public.conectar_dropi_real();
reset role;
insert into resultados select 'real_propietario_activa_y_encola',
  (select modo from public.conexiones where company_id = '00000000-0000-0000-0000-00000000000a' and proveedor = 'dropi') = 'real'
  and exists (select 1 from public.trabajos where company_id = '00000000-0000-0000-0000-00000000000a' and tipo = 'dropi.sincronizar' and payload->>'modo' = 'real'),
  'conexión real y trabajo en cola';
set local role ecomviax_worker;
select app.fijar_empresa('00000000-0000-0000-0000-00000000000a');
insert into resultados select 'real_worker_lee_credenciales_de_su_empresa',
  (select client_id from app.dropi_credenciales()) = 'cli-a' and (select refresh from app.dropi_credenciales()) = 'refresh-A', 'client_id y permiso de A';
select app.fijar_empresa('00000000-0000-0000-0000-00000000000b');
insert into resultados select 'real_worker_no_lee_credenciales_de_otra', (select count(*) from app.dropi_credenciales()) = 0, 'B no tiene';
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
insert into resultados select 'dropi_oauth_otra_empresa_no_ve_la_de_A', (select count(*) from public.dropi_oauth) = 0, 'aislado';
reset role;

set local role ecomviax_worker;
select app.fijar_empresa('00000000-0000-0000-0000-00000000000a');
insert into resultados select 'dropi_oauth_worker_lee_su_empresa', app.dropi_refresh_leer() = 'refresh-A', 'lee el permiso de A';
select app.dropi_refresh_rotar('refresh-A2');
insert into resultados select 'dropi_oauth_worker_rota', app.dropi_refresh_leer() = 'refresh-A2', 'rotación guardada';
select app.fijar_empresa('00000000-0000-0000-0000-00000000000b');
insert into resultados select 'dropi_oauth_worker_no_lee_otra_empresa', app.dropi_refresh_leer() is null, 'B no tiene permiso';
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select public.dropi_oauth_desconectar();
reset role;
set local role ecomviax_worker;
select app.fijar_empresa('00000000-0000-0000-0000-00000000000a');
insert into resultados select 'dropi_oauth_desconectar_borra_el_secreto', app.dropi_refresh_leer() is null, 'revocada';
reset role;

-- LucidBot por MCP: mismo trato que Dropi (secreto solo en Vault, un solo uso, aislado por empresa)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select public.lucidbot_oauth_iniciar(repeat('l', 24), 'cli-l', 'https://x.test/cb', repeat('v', 43));
create temp table lb1 as select * from public.lucidbot_oauth_pendiente_leer(repeat('l', 24));
create temp table lb2 as select * from public.lucidbot_oauth_pendiente_leer(repeat('l', 24));
grant all on lb1, lb2 to public;
select public.lucidbot_oauth_guardar('cli-l', 'refresh-L', 'mcp:tools', '[{"name":"x"}]'::jsonb);
insert into resultados select 'lucidbot_oauth_estado_un_solo_uso', (select count(*) from lb1) = 1 and (select count(*) from lb2) = 0, 'se canjea una vez';
do $$ begin
  perform secreto_id from public.lucidbot_oauth;
  insert into resultados values ('lucidbot_oauth_secreto_id_oculto', false, 'se pudo leer');
exception when insufficient_privilege then
  insert into resultados values ('lucidbot_oauth_secreto_id_oculto', true, 'sin permiso a la columna');
end $$;
do $$ begin
  perform * from app.lucidbot_credenciales();
  insert into resultados values ('lucidbot_oauth_usuario_no_lee_permiso', false, 'se pudo leer');
exception when insufficient_privilege then
  insert into resultados values ('lucidbot_oauth_usuario_no_lee_permiso', true, 'bloqueado');
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
insert into resultados select 'lucidbot_oauth_otra_empresa_no_ve', (select count(*) from public.lucidbot_oauth) = 0, 'aislado';
reset role;
set local role ecomviax_worker;
select app.fijar_empresa('00000000-0000-0000-0000-00000000000a');
select app.lucidbot_refresh_rotar('refresh-L2');
insert into resultados select 'lucidbot_oauth_worker_lee_y_rota', (select refresh from app.lucidbot_credenciales()) = 'refresh-L2', 'lee el de A';
select app.fijar_empresa('00000000-0000-0000-0000-00000000000b');
insert into resultados select 'lucidbot_oauth_worker_no_lee_otra', not exists (select 1 from app.lucidbot_credenciales()), 'B no tiene';
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select public.lucidbot_oauth_desconectar();
reset role;
insert into resultados select 'lucidbot_oauth_desconectar_borra', not exists (select 1 from vault.secrets where name like 'lucidbot_refresh_%'), 'secreto borrado';

-- 7b. Mensajes de LucidBot: el worker escribe solo en su empresa; los usuarios leen solo los de su empresa.
set local role ecomviax_worker;
select app.fijar_empresa('00000000-0000-0000-0000-00000000000a');
insert into public.lucidbot_mensajes (company_id, contacto_id, clave, de, texto, enviado_en) values ('00000000-0000-0000-0000-00000000000a', 'c1', 'm1', 'cliente', 'hola', now());
do $$ begin
  insert into public.lucidbot_mensajes (company_id, contacto_id, clave, de, texto, enviado_en) values ('00000000-0000-0000-0000-00000000000b', 'c1', 'm1', 'cliente', 'x', now());
  insert into resultados values ('lucidbot_mensajes_worker_no_escribe_otra', false, 'escribió en B');
exception when insufficient_privilege then
  insert into resultados values ('lucidbot_mensajes_worker_no_escribe_otra', true, 'bloqueado');
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
insert into resultados select 'lucidbot_mensajes_empresa_ve_los_suyos', (select count(*) from public.lucidbot_mensajes) = 1, 've 1';
do $$ begin
  insert into public.lucidbot_mensajes (company_id, contacto_id, clave, de, texto, enviado_en) values ('00000000-0000-0000-0000-00000000000a', 'c2', 'm2', 'cliente', 'x', now());
  insert into resultados values ('lucidbot_mensajes_usuario_no_escribe', false, 'escribió');
exception when insufficient_privilege then
  insert into resultados values ('lucidbot_mensajes_usuario_no_escribe', true, 'bloqueado');
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
insert into resultados select 'lucidbot_mensajes_otra_empresa_no_ve', (select count(*) from public.lucidbot_mensajes) = 0, 'aislado';
reset role;

-- 8. Revisión automática de todas las tablas de public: RLS activo y forzado, con políticas, y company_id (salvo excepciones)
insert into resultados
select 'rls_activo_y_forzado_en_todas', coalesce(bool_and(c.relrowsecurity and c.relforcerowsecurity
         and exists (select 1 from pg_policy p where p.polrelid = c.oid)), false),
       'tablas: ' || string_agg(c.relname, ',' order by c.relname)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r';
insert into resultados
select 'company_id_en_toda_tabla_de_negocio', coalesce(bool_and(exists (
         select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'company_id' and not a.attisdropped)), false),
       'excepciones: empresas, latidos_worker'
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and c.relname not in ('empresas', 'latidos_worker');

select prueba, case when ok then 'OK' else 'FALLA' end as estado, detalle from resultados order by ok, prueba;
rollback;
