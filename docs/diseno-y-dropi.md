# Diseño profesional del panel y estados reales de Dropi

Fecha: 21-dic-2026.

## Diseño (primer sistema de diseño)
- Paleta sobria (azul de marca, neutros, verde/ámbar/rojo para estados), tipografía del sistema, tarjetas y tablas con jerarquía clara, insignias de estado con color, indicadores del Inicio, menú lateral oscuro con iconos, formularios y botones coherentes (primario, secundario, peligro), foco visible para teclado y diseño adaptable a celular sin desborde.
- Todo vive en `apps/web/app/globals.css` (variables CSS al inicio), así que cambiar colores o la marca es editar un solo bloque. Falta: logotipo e identidad definitiva, modo oscuro y revisión de textos con el dueño.

## Dropi
- Se leyó por el conector de Dropi (solo lectura) el **catálogo de estados (207) y transportadoras (10)**: datos de catálogo, no personales. La traducción a estados internos se rehízo con esos nombres reales; lo que no se reconoce pasa a "novedad" para revisión humana. Es **provisional** hasta contrastarla con pedidos reales.
- Se consultaron 2 pedidos solo para ver los campos disponibles: `order_id, status, customer_name, customer_phone, city, total, currency, payment_method, shipping_company, rate_type, created_at, tracking_code`. **No se guardaron en ninguna base ni en el repositorio.** Observación: no trae fecha de última actualización ni historial de estados; habrá que detectar el cambio comparando el estado en cada lectura.
- Para leer pedidos reales de forma permanente hace falta (a) un entorno de PRODUCCIÓN separado, porque D09 prohíbe datos personales reales en desarrollo (los pedidos traen nombre y teléfono), y (b) una credencial de Dropi para el worker, que no puede usar el conector de esta sesión.

## Diseño actual: negro con luz azul (diciembre de 2026)
- Elegido por el propietario; reemplaza al estilo Horizon, que estuvo publicado unos minutos por error. Un único tema oscuro en `apps/web/app/globals.css`, letra Bricolage Grotesque (licencia OFL).
- Menú flotante abajo con 4 opciones: Inicio, Pedidos, Mensajes y Más (`/mas`: Resumen completo, Alertas, Casos, Shopify, Integraciones y cerrar sesión). La campana roja queda arriba a la derecha.
- Inicio: arriba, las tareas de hoy (no dependen del periodo) y el aro de mensajes atendidos. Debajo, el periodo (Hoy, 7 días, Este mes, o Desde/Hasta con "Aplicar"; por defecto el mes) que gobierna el aro, ventas, pedidos, entregados, cancelados, devueltos, Shopify contra Dropi y el mapa pequeño de Colombia.
- El mapa y el cuadro de Shopify y Dropi ya no están en `/resumen`.
- El saludo toma el nombre del correo solo si es claro ("ana.perez@…"); si no, dice "Hola." (`lib/saludo.ts`).
- `/atender` abre las listas de Responder (contactos sin respuesta de los últimos 7 días), Resolver (pedidos en novedad) y Avisar (novedad cuyo estado en Dropi menciona "oficina"). Pedido y contacto se unen por la huella del teléfono (`lib/atender.ts`). El envío sigue pidiendo confirmación.
- "Ventas" suma los pedidos de Dropi del periodo, sin cancelados ni devueltos.

## Diseño actual: ECOMVIA Orbital Intelligence (diciembre de 2026)

Reemplaza a "negro con luz azul". Aprobado por el propietario tras ver el prototipo (con el morado cambiado a azul grisáceo).

- **Universo 3D** (`apps/web/lib/universo/universo.js`, Three.js 0.188): planeta con relieve, nubes con sombra, luces nocturnas y halo; tres órbitas con lunas y puntos de luz; nebulosa y estrellas. El relieve, las nubes y la nebulosa se calculan una vez en texturas, por partes, para no trabar la entrada. Lo monta `_componentes/Universo.tsx` desde el layout y Three.js se descarga aparte, solo en el navegador.
- **Rendimiento y accesibilidad**: máximo 30 cuadros por segundo (15 si el planeta ya no se ve), resolución limitada, menos estrellas y texturas más pequeñas en celular, pausa con la pestaña oculta, baja la resolución o se detiene solo si el equipo no alcanza. Con "reducir movimiento" queda quieto; sin WebGL queda un degradado. Botón "Animación" (se recuerda en el navegador).
- **Dónde va el planeta**: en el elemento `[data-planeta]` del Dashboard; en las demás páginas se asoma pequeño por una esquina.
- **Paleta**: fondo #131823, cristal rgba(22,28,40,.62), acento azul grisáceo #8EA9CC / #A9C1E0, botón #4F6A92; rojo solo para alertas (la campana sigue titilando). Letra Geist.
- **Menú**: lateral de 9 secciones en computador; cada una lleva a una página que ya existía (Logística → /casos, Confirmaciones → /mensajes, Automatizaciones → /alertas, Mensajes → /mensajes (antes «Inteligencia artificial»), Analítica → /resumen, Configuración → /mas). En celular, barra abajo con Inicio, Pedidos, Confirmar, IA y Más.
- **Dashboard**: todo con datos reales de la sesión (RLS). Encabezado con saludo, cuántas cosas atender y los botones Responder, Resolver y Avisar; indicadores (pedidos, confirmados, tasa de devolución y cancelación, ventas, rendimiento logístico = entregados sobre entregados más devueltos); estado de pedidos, ventas por día, flujo logístico y transportadoras, alertas (alertas abiertas y consejos de LucidBot), Shopify contra Dropi, mapa, automatizaciones (con estado vacío honesto) y actividad reciente sin datos personales.
- No cambia conexiones, APIs ni base de datos.

### Ajuste del 27 de diciembre: globo de puntos y saludo en nube
- El planeta realista se cambió por un **globo digital de puntos** (los continentes salen del mismo mapa calculado al inicio), tenue y fijo en el centro del área de contenido: gira solo y no se mueve al bajar la página ni con el mouse. En el Dashboard se ve un poco más; en las demás páginas queda muy tenue.
- Fondo nuevo: **obsidiana** (#0B0F15) con nebulosa petróleo y añil muy suave.
- El saludo va en una **nube** (`_componentes/Nube.tsx`): se ve 4 segundos y se recoge en un botón pequeño; con un clic se abre otra vez.
- Responder, Resolver y Avisar tienen ahora su icono, el número y un **botón** propio.

## Ajuste del 27 de diciembre: color azul zafiro

Daniel eligió entre cuatro opciones (azul zafiro, cian, esmeralda y oro) el azul zafiro sobre fondo casi negro. Solo cambian colores: fondo `#050607`, acento claro `#9dbaff`, acento medio `#5f8cff`, botones `#2f55c8`, y los tonos del globo, la nebulosa y las órbitas en `lib/universo/universo.js`. No cambia ninguna conexión, dato ni funcionalidad.

## Ajuste del 27 de diciembre: Tierra de noche

El planeta del fondo pasó de ser solo puntos a una Tierra de noche más real: océanos, continentes con relieve, nubes, atmósfera azul zafiro y luces de ciudades en el lado oscuro, con la malla de puntos muy fina encima. Es decoración generada en el navegador, no muestra datos. Sigue centrado, gira solo y no se mueve al bajar la página. Está más transparente (más en celular) para no estorbar la lectura. Archivo: `apps/web/lib/universo/universo.js`.

## Ajuste del 27 de diciembre: nuevo Dashboard y página Operación

Orden del Dashboard (`/`): saludo en nube y estado en línea, rendimiento comercial, las tres acciones (Responder, Resolver, Avisar), tasas de devolución y cancelación, Shopify contra Dropi, flujo logístico y el mapa de Colombia (grande, con puntos azules más grandes para las ciudades que operan y rojos más pequeños para las que tienen problemas). Todo lo demás que tenía el Dashboard (indicadores completos, estado de pedidos, alertas, automatizaciones, actividad reciente) pasó a la página nueva **Operación** (`/operacion`). Menú del celular: Inicio, Operación, Pedidos, Mensajes y Más. Solo cambia la organización y el diseño: no se tocó ninguna conexión, tabla ni dato.

### Novedades (29 de diciembre de 2026)
- Página `/novedades`, en el menú justo encima de "Mensajes" (en celular, dentro de Más, encima de Mensajes). "Analítica" sale del menú; la página `/resumen` sigue existiendo, sin enlace.
- **Orbi** (`app/novedades/Orbi.tsx`) es un personaje propio en 3D (astronauta blanco, `lib/orbi/orbi3d.js`, Three.js y sin modelos ni imágenes externas). Un solo lienzo se muda entre la portada y el mapa. Si el equipo es lento baja la calidad y luego se queda quieto; si no hay WebGL se ve el dibujo SVG. Saluda con el total y, al abrir una novedad, vuela hasta el mapa (View Transitions) y lo proyecta. No usa IA: sus textos son reglas fijas. Con "reducir movimiento" o la animación apagada queda quieto.
- **Lista**: pedidos en estado `novedad`, del más viejo al más nuevo según la fecha del pedido (máximo 300).
- **Causa** (`lib/novedades.ts`): si el estado de Dropi la dice, se muestra como "Causa"; si se deduce del recorrido, como "Posible causa". Con "NOVEDAD" a secas Dropi no entrega el motivo.
- **Mapa** (`lib/ubicar.ts`, `lib/municipios.ts`): municipios de GeoNames (CC BY 4.0), proyectados al mapa del Dashboard. Si el nombre existe en varios departamentos no se adivina: se marcan todos los posibles sin rellenar.
- **Huella**: pedidos, entregas y devoluciones se cuentan en la propia tienda con el hash del teléfono. Los porcentajes son los de Dropi, que no entrega cantidades.
- **Rastrear** (`lib/rastreo.ts`, `app/novedades/actions.ts`): API oficial de 17TRACK v2.4, que lee Envía, Interrapidísimo, Coordinadora, Veloces y TCC. La clave va solo en la variable secreta `RASTREO_17TRACK_KEY` del servicio web (Vercel). Salen únicamente la guía y el código de la transportadora. Se consulta solo al tocar el botón: registrar una guía gasta 1 cupo, una vez; volver a consultarla no. Las cuentas nuevas reciben 200 cupos gratis una sola vez (regla de 17TRACK desde el 7-ene-2026).
- **Sin la clave**, el botón abre la página pública de la transportadora: Coordinadora con la guía puesta; en Envía e Interrapidísimo se copia para pegarla.

## Modo claro (29-dic-2026)
- Botón de sol y luna junto a la campana (y en el inicio de sesión). La elección se guarda en el navegador (`ecomvia-tema`) y un guion corto en el `<head>` la aplica antes de pintar, sin destello. Oscuro sigue siendo el predeterminado.
- Los colores se escriben `light-dark(claro, oscuro)`; el tema lo decide `color-scheme` (`:root[data-tema="claro"]`). Lógica en `apps/web/lib/tema.ts` y `_componentes/Tema.tsx`.
- Las escenas 3D (fondo y nexus) están pintadas sobre negro: en claro se invierten y se les devuelve el tono con un filtro, así no hubo que duplicar los shaders. El celular de las conversaciones usa los colores claros de WhatsApp.
