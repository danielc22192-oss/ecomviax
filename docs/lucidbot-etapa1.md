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
- `lucidbot.sincronizar` lee además `/pipelines`, `/pipelines/{id}/opportunities` y `/contacts/{id}` (solo GET) y guarda `lucidbot_oportunidades` y `lucidbot_contactos` (RLS por empresa). Del contacto: id, nombre, canal, horas y etiquetas; nunca correo; texto solo para clientes por confirmar (ver abajo). **Ojo:** en WhatsApp el id de LucidBot es el propio número de teléfono; se necesita para leer y enviar, así que estas tablas sí contienen teléfonos (protegidos por RLS) y la aplicación no los muestra completos.
- Límite de la API: no existe una lista general de contactos. Solo se ven los que están en el CRM o llegaron por un aviso.
- Cada vuelta dedica hasta 2 minutos a contactos (primero los nunca leídos); el resto sigue en la siguiente. Un 429 frena la vuelta sin error.
- Efectividad = contactos con actividad en el periodo cuyo último movimiento no es un mensaje del cliente sin contestar (`last_interaction` > `last_sent`, con 5 minutos de margen).
- Agente de mensajes: reglas fijas en `apps/web/lib/lucidbot.ts`, sin IA ni costo. No envía nada.

## Enviar plantillas (con clic de una persona)
- En Mensajes, un propietario/admin elige una plantilla para un contacto. `enviar_plantilla_lucidbot()` crea y aprueba la acción a su nombre (auditada, un solo uso) y el worker hace `POST /contacts/{id}/send/{flujo}`.
- Solo flujos cuyo nombre empieza por "Plantilla" o "Mensaje" (`app.flujo_enviable`): fuera los que llaman, suben, cancelan o modifican pedidos.
- Controles: la misma plantilla al mismo contacto una vez cada 24 h, 20 envíos por hora por empresa, vence a los 15 minutos si el worker no corre, y nunca se reintenta si no se sabe si salió.
- "Aceptado por LucidBot" no garantiza la entrega: si el cliente no escribe hace más de 24 h, WhatsApp solo entrega plantillas aprobadas por Meta, y Meta puede cobrarlas.

## Clientes por confirmar (29-dic-2026)
- En Logística, Confirmación, cada cliente abre un centro de control (`app/casos/CentroConfirmacion.tsx`). Las reglas están en `apps/web/lib/confirmacion.ts` y salen de lo leído: etapa del CRM («Confirmación Landing», «Pedidos - Landing»), etiquetas, horas y envíos hechos desde ECOMVIAX. Si falta un dato, dice que falta.
- La lectura de Dropi apunta el teléfono de cada pedido por confirmar para buscarlo en LucidBot aunque no esté en el CRM. Si LucidBot no lo conoce, el apunte se borra.
- **Texto de mensajes:** la API de LucidBot no entrega el historial. Se leen solo los campos de `CAMPOS_TEXTO` de los clientes por confirmar (columna `textos`, RLS por empresa) y se borran cuando el pedido deja de estar pendiente. Para ningún otro contacto se guarda texto.

## Mensajes: nexus orbital, filtro y teléfono (29-dic-2026)
- `/mensajes` muestra a todas las personas leídas de LucidBot, unidas a su pedido más reciente de Dropi (90 días) por la huella del teléfono. Reglas en `apps/web/lib/atencion.ts`, sin IA.
- **Atender ya** = el cliente escribió de último y además lleva 7 días o menos, o tiene la etiqueta «Error al responder», o su pedido está en novedad u oficina. Ese número es el del núcleo del nexus.
- **Nexus** (`lib/nexo/nexo.js`, Three.js; lo monta `app/mensajes/Nexus.tsx`): cada punto es una persona, más cerca del núcleo cuanto más urgente. Arriba están los canales (WhatsApp, Messenger, Instagram, otros) y cada uno filtra la lista. Con la animación apagada queda quieto.
- **Canal**: sale de `lucidbot_contactos.canal` (0 Messenger, 5 WhatsApp, 10 Instagram); si falta, se deduce con `canalDe` en `lib/atencion.ts`. El worker acepta el código como número o como texto.
- **Luz de mensaje nuevo**: la página pregunta cada 45 s (`quienEscribio`), pero el dato solo cambia cuando el worker lee LucidBot (unos 10 minutos). El pulso cuenta la actividad de 14 días.
- Un solo filtro desplegable; dentro están también Rendimiento y CRM (`?v=resumen`) y Aprobaciones (`?v=aprobaciones`).
- El teléfono es un celular con marco, flotante sobre la página (también en móvil). Arma la conversación con lo que consta: horas, etapas del CRM, pedidos, plantillas enviadas desde ECOMVIAX y avisos con texto. Un mensaje sin texto se muestra como tal; nunca se inventa.
- Aviso con texto que entiende (formato nuestro, se define en el flujo de LucidBot): `{"event":"mensaje","contact_id":"…","de":"cliente"|"bot","texto":"…"}`. Dos avisos idénticos se guardan una vez, así que conviene incluir la hora o el id del mensaje.

## LucidBot por MCP (29-dic-2026)
- Servidor oficial: `https://panel.lucidbot.co/mcp/` (OAuth con PKCE, permiso único `mcp:tools`, protocolo 2025-11-25). ECOMVIAX se conecta directo, sin Claude, desde Integraciones → Conectar conversaciones.
- El permiso renovable va cifrado a Vault (`lucidbot_oauth`, migración `20261229200000_lucidbot_mcp.sql`). Al conectar se guarda la lista de funciones que ofrece LucidBot; todavía no se ejecuta ninguna.
- Al conectar, LucidBot ofreció 267 funciones (lectura y escritura). Se guarda solo un resumen de cada una (nombre, descripción corta, nombres de campos, si solo lee), porque la lista completa pasa de 500 KB.

## Texto real de las conversaciones (30-dic-2026)
- El worker (`apps/worker/src/lucidbot_mensajes.ts`) usa UNA sola función del MCP: `get_conversation` (solo lectura, "one page of message text and attachment types, newest first"). Cualquier otra función queda bloqueada en el código.
- Corre dentro de `lucidbot.sincronizar` (cada 10 min), después de leer los contactos: pide el texto solo de quienes tuvieron actividad nueva (`lucidbot_contactos.mensajes_hasta`), máx. 40 personas por vuelta, 50 mensajes por persona, últimos 60 días.
- Se guarda en `lucidbot_mensajes` (migración `20261230100000_lucidbot_mensajes.sql`): RLS por empresa, solo el worker escribe, se borra lo de más de 60 días y todo al quitar el permiso. De los adjuntos solo se guarda el tipo, sin enlace.
- El permiso de acceso se pide con el renovable de Vault y el renovable nuevo se guarda de inmediato (`app.lucidbot_refresh_rotar`).
- La forma exacta de la respuesta de `get_conversation` no está documentada: el lector acepta JSON o `structuredContent` y varias claves comunes. Si no la entiende, falla mostrando solo las claves (sin datos de clientes) en Integraciones y en el log.
- El teléfono de Mensajes muestra esos mensajes reales y, entre ellos, los hitos (pedido, envíos, etapas). Sin texto leído sigue como antes.

## Lucid Sales
- API oficial: https://panel.lucidsales.co/b/swagger/ (clave en `Authorization`, sin Bearer). Permite leer productos y crear, cambiar, confirmar o cancelar pedidos. No permite leer pedidos ni enviar plantillas.
- Hoy ECOMVIAX solo comprueba la clave (`LUCIDSALES_API_KEY`, en Vercel) leyendo productos. No crea ni cambia pedidos.
