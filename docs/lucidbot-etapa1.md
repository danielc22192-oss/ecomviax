# LucidBot — Etapa 1 (solo lectura)

Objetivo: recibir y guardar los avisos (webhooks) de LucidBot para el futuro "Agente de mensajes". No se envía nada a clientes.

- Tabla `lucidbot_eventos` (RLS por empresa). Cada aviso se guarda una sola vez (huella sha256 del cuerpo).
- Receptor en el worker: `POST /webhooks/lucidbot/<LUCIDBOT_WEBHOOK_SECRET>`. Se activa solo si existen `LUCIDBOT_WEBHOOK_SECRET` (mínimo 16 caracteres) y `LUCIDBOT_EMPRESA_ID`. Cuerpo máximo 256 KB. `GET /salud` responde ok.
- El formato exacto de los avisos de LucidBot no está confirmado: el aviso se guarda tal cual y `tipo` queda "desconocido" si no trae `event`/`type`/`event_type`. Se ajustará con avisos reales.
- Variables de Railway (worker): `LUCIDBOT_API_TOKEN`, `LUCIDBOT_BASE_URL` (https://panel.lucidbot.co/api; las usará la lectura por API en la siguiente etapa), `LUCIDBOT_WEBHOOK_SECRET`, `LUCIDBOT_EMPRESA_ID`.
- Pendiente de aprobación del dueño: dominio público del worker en Railway para que LucidBot pueda llamar al receptor.
