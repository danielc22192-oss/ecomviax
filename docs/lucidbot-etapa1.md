# LucidBot — Etapa 1 (solo lectura)

Objetivo: recibir y guardar los avisos (webhooks) de LucidBot para el futuro "Agente de mensajes". No se envía nada a clientes.

- Tabla `lucidbot_eventos` (RLS por empresa). Cada aviso se guarda una sola vez (huella sha256 del cuerpo).
- Receptor en el worker: `POST /webhooks/lucidbot/<LUCIDBOT_WEBHOOK_SECRET>`. Se activa solo si existen `LUCIDBOT_WEBHOOK_SECRET` (mínimo 16 caracteres) y `LUCIDBOT_EMPRESA_ID`. Cuerpo máximo 256 KB. `GET /salud` responde ok.
- El formato exacto de los avisos de LucidBot no está confirmado: el aviso se guarda tal cual y `tipo` queda "desconocido" si no trae `event`/`type`/`event_type`. Se ajustará con avisos reales.
- Variables de Railway (worker): `LUCIDBOT_API_TOKEN`, `LUCIDBOT_BASE_URL` (https://panel.lucidbot.co/api; las usará la lectura por API en la siguiente etapa), `LUCIDBOT_WEBHOOK_SECRET`, `LUCIDBOT_EMPRESA_ID`.
- Pendiente de aprobación del dueño: dominio público del worker en Railway para que LucidBot pueda llamar al receptor.

## Vínculo y sincronización (solo lectura)
- Integraciones → "Vincular LucidBot" (propietario/admin) llama a `vincular_lucidbot()`, que crea `lucidbot_vinculo` y encola `lucidbot.sincronizar`.
- El worker hace solo GET a `/accounts/tags`, `/accounts/flows` y `/accounts/custom_fields` con `X-ACCESS-TOKEN` (variable `LUCIDBOT_API_TOKEN`, nunca en la base) y guarda el catálogo en `lucidbot_catalogo` (RLS por empresa).
- Solo corre para la empresa de `LUCIDBOT_EMPRESA_ID`. "Sincronizar ahora" repite la lectura. No envía nada a clientes.

## Datos reales por API (cada 10 minutos)
- `lucidbot.sincronizar` lee además `/pipelines`, `/pipelines/{id}/opportunities` y `/contacts/{id}` (solo GET) y guarda `lucidbot_oportunidades` y `lucidbot_contactos` (RLS por empresa). Del contacto: id, nombre, canal, horas y etiquetas; nunca teléfono, correo ni texto de chats.
- Límite de la API: no existe una lista general de contactos. Solo se ven los que están en el CRM o llegaron por un aviso.
- Cada vuelta dedica hasta 2 minutos a contactos (primero los nunca leídos); el resto sigue en la siguiente. Un 429 frena la vuelta sin error.
- Efectividad = contactos con actividad en el periodo cuyo último movimiento no es un mensaje del cliente sin contestar (`last_interaction` > `last_sent`, con 5 minutos de margen).
- Agente de mensajes: reglas fijas en `apps/web/lib/lucidbot.ts`, sin IA ni costo. No envía nada.
