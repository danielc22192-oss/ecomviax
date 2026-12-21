# Informe de la Fase 07: reglas y alertas (sin IA, datos simulados)

Fecha: 21-dic-2026. Autorizada por Daniel ("sigue sola hasta el final del plan").

## Qué se construyó
- Tablas `reglas` y `alertas` (company_id, RLS activo y forzado). Tres reglas por defecto: pedido sin movimiento (48 h), novedad sin resolver (12 h, severidad alta) y pendiente demasiado tiempo (24 h).
- Evaluación determinista en el worker (`reglas.evaluar`), que corre tras cada sincronización. Una sola alerta viva por regla y pedido (índice único), así que evaluar muchas veces no duplica. Las alertas se cierran solas cuando el pedido ya cumple o la regla se pausa. Los pedidos finalizados nunca alertan.
- El worker no puede cambiar el mensaje de una alerta (permiso por columna). Los usuarios reconocen alertas (propietario, admin, operador) y pausan o activan reglas (propietario, admin) solo mediante funciones.
- Pantalla `/alertas` con alertas abiertas, botón Reconocer y reglas con Pausar/Activar.

## Verificación
29 pruebas de aislamiento de base, 35 del worker (7 nuevas de reglas: umbrales, idempotencia, reconocida, cierre automático, regla pausada, aislamiento entre empresas, permiso por columna) y 10 del dominio. Migración aplicada en el Supabase de desarrollo.

## Límites
Las alertas no envían mensajes (eso es la Fase 08 y requiere credenciales y aprobación). Los umbrales por defecto son un punto de partida.
