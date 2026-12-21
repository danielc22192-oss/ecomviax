# Informe de la Fase 09: automatizaciones (solo proponen; supervisión humana)

Fecha: 21-dic-2026. Autorizada por Daniel ("sigue sola hasta el final del plan").

## Qué se construyó
- Tabla `automatizaciones`: "cuando la regla X genera una alerta, propón la plantilla Y". Vienen dos por defecto (novedad y sin movimiento), **apagadas**; solo propietario o admin las enciende.
- El motor de reglas (Fase 07), al crear una alerta nueva, llama a la automatización: crea un mensaje **pendiente de aprobación** (acción solicitada por "automatizacion"). Nunca envía solo: un propietario o admin debe aprobarlo (D05). Idempotente por alerta (no se repite), con tope de 50 propuestas por evaluación.
- El worker no puede modificar las automatizaciones ni proponer fuera de su empresa.
- Sección "Automatizaciones" en `/alertas` con encender/apagar.

## Verificación
29 pruebas de base, 48 del worker (4 nuevas: nacen apagadas, propone sin enviar y una sola vez, permisos del worker), 10 del dominio. Migración aplicada en desarrollo y flujo de sincronización probado en el worker real de Railway (12 pedidos simulados; evaluación de reglas completada).

## Límites
Sin envío real (ver informe de la Fase 08). Las automatizaciones por ahora disparan solo por alertas; otros disparadores (eventos de pedido, horarios) quedan para cuando se pidan.
