# Fase 01 – Resumen de verificación de integraciones (21-dic-2026)

Alcance ejecutado: lectura de definiciones de las herramientas de Dropi, consultas de solo lectura de catálogos y productos, y documentación pública de Lucid Bot y Shopify. No se consultaron pedidos ni datos personales.

## Dropi (MCP)

- 11 herramientas verificadas. Ninguna consulta ni crea casos: **no soportado**.
- `list_orders` filtra por fecha (máximo 90 días por llamada), estado, transportadora, ciudad, departamento y texto; paginación de hasta 100. Sin filtro declarado de "actualizado desde". Comportamiento por probar con datos reales.
- Historial de movimientos y fechas de movimiento: por investigar (`get_order` no lo declara).
- Sin webhooks en el MCP. Límites de uso: por investigar.
- `create_order` no admite idempotencia; ante un error de red hay que verificar antes de reintentar.
- 207 estados (21 genéricos y el resto por transportadora, con nombres repetidos y tildes dañadas). El mapeo debe ser por (transportadora, estado).
- 10 transportadoras habilitadas, 33 departamentos de Colombia (con duplicados y códigos faltantes), 30 categorías.

## Lucid Bot

- Existe una app en la tienda de Shopify. Sin documentación pública de API, webhooks ni plantillas encontrada. Capacidades: por investigar.

## Shopify

- Webhooks firmados (`X-Shopify-Hmac-Sha256`) verificados. Eventos de pedidos, reintentos, permisos y límites: por investigar.

El informe completo vive en el documento de arquitectura del proyecto.
