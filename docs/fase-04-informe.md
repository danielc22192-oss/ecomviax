# Informe de la Fase 04: cola, workers y eventos (solo desarrollo)

Fecha: 21-dic-2026. Estado: **pendiente de aprobación de Daniel.** No se avanzó a la Fase 05 (cierre).

## Qué se construyó (sin lógica de negocio)
- **Cola de trabajos en PostgreSQL (D02):** reintentos con espera creciente, tope de intentos (luego "muerto"), claves de idempotencia, arriendo con vencimiento y límite de concurrencia por empresa.
- **Recuperación tras caída:** si un worker se cae, su trabajo vuelve a estar disponible al vencer el arriendo; un worker "zombi" ya no puede completarlo.
- **Programador:** crea el trabajo vencido una sola vez aunque se ejecute varias veces.
- **Eventos de dominio:** solo se añaden; cada evento genera un único trabajo.
- **Latido de workers** guardado en la base.
- **Ejecutor de acciones (D05):** proponer, aprobar por un humano (propietario o admin), reservar y registrar resultado. La aprobación es de un solo uso, está atada a una acción concreta (huella del contenido), vence a las 24 h, se audita y respeta un límite por hora. Si el resultado es desconocido o el worker cae durante la ejecución, no se reintenta solo.
- **Worker (Node):** procesa la cola con el rol restringido sin BYPASSRLS, fijando la empresa por transacción (D04). Sin `WORKER_DATABASE_URL` sigue solo emitiendo latidos, como en la Fase 02.

## Huecos de la Fase 03 cerrados
- Columnas renombradas a `company_id` según la arquitectura (solución simple: solo las columnas; los nombres de funciones no cambian).
- Llaves compuestas `(company_id, id)` en las tablas nuevas.
- Estructura de aprobaciones ligadas a una acción (arriba).
- Prueba automática de que **toda** tabla de `public` tiene RLS activo y forzado, políticas y `company_id` (excepciones: `empresas` y `latidos_worker`).

## Pruebas
- Base de datos: 21 de 21 (aislamiento, roles, auditoría, registro, revisión automática de RLS).
- Cola y ejecutor, contra Postgres real con el rol restringido: 18 de 18 (idempotencia, reintentos hasta "muerto", caída y recuperación, límite de concurrencia, dos workers en paralelo sin duplicados, programador, eventos, aprobación humana, un solo uso, contenido alterado, vencimiento, resultado desconocido, límite por hora).
- Ambas corren en la revisión automática (CI).
- En el Supabase de desarrollo: migraciones aplicadas, RLS activo y forzado en las 11 tablas, ciclo reducido (encolar sin duplicar, reclamar, completar, aislamiento) correcto.

## Límites y pendientes
- **El worker desplegado en Railway todavía no procesa la cola:** falta la cadena de conexión del rol `ecomviax_worker` a Supabase (contraseña y servidor de conexión); se fija como variable en Railway, fuera del repositorio. Además el código vive en la rama, no en `main`, que es lo que despliega Railway.
- El asesor de Supabase marca dos avisos esperados (`crear_empresa` y `decidir_accion` son funciones que los usuarios llaman a propósito y validan su sesión) y uno de contraseñas filtradas, que se activa en el panel de Supabase.
- Prueba de 1–2 días de continuidad en Railway y de caída por error siguen pendientes (Fase 02).
- Respaldo semanal manual (D19) sin configurar.

## Actualización: worker conectado a la cola (21-dic, tras fusionar el PR)
- PR #1 fusionado a `main`; Railway redesplegó el worker (gasto US$0, crédito de prueba intacto).
- Conexión del worker a Supabase: la dirección del pooler (IPv4) respondió "tenant/user not found" con dos servidores probados; se usó la conexión directa (IPv6), habilitando salida IPv6 en el servicio de Railway. La contraseña del rol `ecomviax_worker` se generó al azar, se fijó en la base de desarrollo y se guardó solo como variable `WORKER_DATABASE_URL` en Railway (no está en el repositorio; se puede rotar en cualquier momento).
- Verificado de extremo a extremo en Railway: el worker escribe su latido en la base cada pocos segundos con el rol restringido, y un trabajo de prueba (`verificacion.eco`, empresa ficticia) pasó de `pendiente` a `completado` en menos de 20 segundos.
- Nota: la conexión directa usa IPv6; si más adelante se necesita el pooler (IPv4), se obtiene su dirección exacta del panel de Supabase.
