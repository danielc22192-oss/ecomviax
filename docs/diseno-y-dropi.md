# Diseño profesional del panel y estados reales de Dropi

Fecha: 21-dic-2026.

## Diseño (primer sistema de diseño)
- Paleta sobria (azul de marca, neutros, verde/ámbar/rojo para estados), tipografía del sistema, tarjetas y tablas con jerarquía clara, insignias de estado con color, indicadores del Inicio, menú lateral oscuro con iconos, formularios y botones coherentes (primario, secundario, peligro), foco visible para teclado y diseño adaptable a celular sin desborde.
- Todo vive en `apps/web/app/globals.css` (variables CSS al inicio), así que cambiar colores o la marca es editar un solo bloque. Falta: logotipo e identidad definitiva, modo oscuro y revisión de textos con el dueño.

## Dropi
- Se leyó por el conector de Dropi (solo lectura) el **catálogo de estados (207) y transportadoras (10)**: datos de catálogo, no personales. La traducción a estados internos se rehízo con esos nombres reales; lo que no se reconoce pasa a "novedad" para revisión humana. Es **provisional** hasta contrastarla con pedidos reales.
- Se consultaron 2 pedidos solo para ver los campos disponibles: `order_id, status, customer_name, customer_phone, city, total, currency, payment_method, shipping_company, rate_type, created_at, tracking_code`. **No se guardaron en ninguna base ni en el repositorio.** Observación: no trae fecha de última actualización ni historial de estados; habrá que detectar el cambio comparando el estado en cada lectura.
- Para leer pedidos reales de forma permanente hace falta (a) un entorno de PRODUCCIÓN separado, porque D09 prohíbe datos personales reales en desarrollo (los pedidos traen nombre y teléfono), y (b) una credencial de Dropi para el worker, que no puede usar el conector de esta sesión.

## Diseño actual: banca digital (diciembre de 2026)
- Elegido por el propietario en la galería de UI UX Pro Max ("Glassmorphism + Trust & Authority"); reemplaza al negro con luz azul. No se copió código de la skill, solo sus pautas públicas: vidrio translúcido, azul marino y dorado para lo importante. Un único tema oscuro en `apps/web/app/globals.css`, letra IBM Plex Sans (licencia OFL).
- Menú flotante abajo con 4 opciones: Inicio, Pedidos, Mensajes y Más (`/mas`: Resumen completo, Alertas, Casos, Shopify, Integraciones y cerrar sesión). La campana roja queda arriba a la derecha.
- Inicio: arriba, las tareas de hoy (no dependen del periodo) y el aro de mensajes atendidos. Debajo, el periodo (Hoy, 7 días, Este mes, o Desde/Hasta con "Aplicar"; por defecto el mes) que gobierna el aro, ventas, pedidos, entregados, cancelados, devueltos, Shopify contra Dropi y el mapa pequeño de Colombia.
- El mapa y el cuadro de Shopify y Dropi ya no están en `/resumen`.
- El saludo toma el nombre del correo solo si es claro ("ana.perez@…"); si no, dice "Hola." (`lib/saludo.ts`).
- `/atender` abre las listas de Responder (contactos sin respuesta de los últimos 7 días), Resolver (pedidos en novedad) y Avisar (novedad cuyo estado en Dropi menciona "oficina"). Pedido y contacto se unen por la huella del teléfono (`lib/atender.ts`). El envío sigue pidiendo confirmación.
- "Ventas" suma los pedidos de Dropi del periodo, sin cancelados ni devueltos.
