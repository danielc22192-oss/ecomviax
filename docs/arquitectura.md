# Arquitectura (resumen)

El documento completo y vigente está en el espacio de trabajo del proyecto (pestañas "v3 – Arquitectura consolidada" y "Plan de fases ajustado"). Este archivo resume lo que condiciona el código.

- Monolito modular: `apps/web` (Next.js) y `apps/worker` (procesos permanentes), sobre Supabase/PostgreSQL con RLS.
- Toda tabla de negocio lleva `company_id`, RLS activado y llaves foráneas compuestas (`company_id`, `id`).
- Los workers no usan la clave de servicio para datos de negocio: rol restringido y contexto de empresa por transacción (D04).
- Toda acción con efecto externo pasa por un único ejecutor de acciones: permisos, límites, aprobación, idempotencia, ejecución, verificación y auditoría.
- Las capacidades de terceros se registran como verificada, por investigar o no soportada; el núcleo solo activa lo verificado.
- Tres fechas distintas por pedido: creación, último cambio de estado y último movimiento logístico real.

## Fases

00 Arquitectura · 01 Investigación · 02 Infraestructura y entornos · 03 Base de datos y seguridad · 04 Cola, workers y eventos · 05 Registro, acceso y panel inicial · 06 Integraciones de lectura y panel de pedidos · 07 Reglas y alertas · 08 Mensajería · 09 Automatizaciones · 10 Agentes · 11 Casos Dropi · 12 Asistente y analítica · 13 Endurecimiento y lanzamiento.
