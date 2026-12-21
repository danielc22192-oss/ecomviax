# Informe de la Fase 03: base multiempresa y seguridad (solo desarrollo)

Fecha: 21-dic-2026. Estado: **pendiente de aprobación de Daniel.** No se avanzó a la Fase 04.

## Qué se construyó (proyecto de Supabase de desarrollo, datos ficticios)
- Tablas: `empresas`, `miembros` (roles: propietario, admin, operador, lector), `auditoria` (solo se añade) y `uso_empresa` (D13: pedidos, mensajes, IA, almacenamiento, procesamiento por mes).
- Aislamiento por empresa con RLS activado y forzado en todas las tablas; sin permisos por defecto para anónimos.
- Rol restringido `ecomviax_worker` (D04): sin BYPASSRLS ni superusuario; solo ve la empresa que el worker fija por transacción con `app.fijar_empresa(...)`.
- Auditoría automática de cambios en empresas y miembros (quién, qué, antes y después). Nadie puede borrarla o modificarla.
- Migración: `supabase/migrations/20261221210402_base_multiempresa.sql`. Pruebas: `supabase/tests/aislamiento.sql`.

## Pruebas (15 de 15 correctas, antes de aplicar, dentro de una transacción deshecha)
Worker sin contexto no ve nada; con contexto ve solo su empresa; no escribe en otra; no gestiona miembros; el uso se acumula (5+3=8); propietario de A no entra en B; lector no gestiona ni ve auditoría; anónimo sin acceso; la auditoría no se puede borrar.
Tras aplicar la migración se repitió una verificación reducida (sin contexto, solo empresa B, anónimo): correcta. El asesor de seguridad de Supabase no reportó alertas.

## Límites conocidos
- El rol `ecomviax_worker` existe sin contraseña: no puede conectarse de verdad hasta que se fije una fuera del repositorio (Fase 04 o cuando haga falta). Las pruebas lo usaron con `SET ROLE`.
- La inmutabilidad de la auditoría quedó protegida por falta de permisos y por un disparador; en la prueba la bloqueó el permiso, el disparador no se probó por separado.
- Las pruebas son un script SQL manual; falta ejecutarlas automáticamente en CI.
- Respaldo semanal manual (D19) aún no configurado.
