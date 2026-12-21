# Informe de la Fase 06: pedidos y envíos con datos SIMULADOS (sin leer nada real)

Fecha: 21-dic-2026. Estado: **pendiente de revisión de Daniel.** La lectura de pedidos reales de Dropi NO está hecha ni autorizada.

## Qué se construyó
- **Modelo de datos** (migración `20261221240000_pedidos.sql`): `conexiones`, `pedidos`, `pedido_historial` (cambios de estado) y `sincronizaciones` (historial de cada lectura: cuándo, cuántos leyó/creó/actualizó, error). Todas con `company_id`, RLS activo y forzado. Los usuarios solo leen; escribe únicamente el worker con su rol restringido (D04).
- **Candados contra datos reales:** restricciones en la base impiden registrar una conexión con modo distinto de "simulado" y pedidos con `simulado = false`. Para habilitar datos reales habrá que hacer una migración nueva, que requiere tu autorización.
- **Privacidad mínima:** del cliente solo se guarda nombre y ciudad. No hay teléfono, dirección, documento ni correo.
- **Estados por transportadora:** estados internos comunes (pendiente, confirmado, en preparación, enviado, en tránsito, en reparto, entregado, novedad, devuelto, cancelado) y traducción por transportadora. Un estado desconocido pasa a "novedad" para revisión humana; nunca se inventa ni se descarta.
- **Adaptador de Dropi simulado** (`packages/core`): datos ficticios deterministas, de solo lectura. El adaptador "real" existe solo como pieza que falla a propósito.
- **Sincronización en el worker** (`dropi.sincronizar`): lee del proveedor, guarda pedidos e historial, es idempotente (repetir no duplica), registra cada ejecución y, si el proveedor falla, deja la sincronización en "error" y la cola reintenta con espera creciente.
- **Panel `/pedidos`:** lista con filtro por estado, historial de cada pedido, última sincronización, botón "Activar conexión simulada" y "Sincronizar ahora" (solo propietario/admin; máximo una por minuto). Aviso visible de "datos simulados". Se adapta al celular.

## Verificación
- Base de datos: 29 pruebas de aislamiento correctas (8 nuevas de pedidos: el worker no escribe en otra empresa, un usuario de otra empresa no ve nada, nadie escribe desde el navegador, un lector no puede conectar, no se aceptan datos reales).
- Worker: 27 pruebas de integración correctas (9 nuevas: crear, idempotencia, cambio de estado, aislamiento entre empresas, rechazo del proveedor real, fallo con reintento, ejecución por la cola, sin conexión activa).
- Dominio: 6 pruebas (traducción de estados, determinismo, proveedor real bloqueado).
- Navegador automatizado contra Supabase de desarrollo con datos ficticios: lista, filtro, botón de sincronizar y sin desborde en 390 px.
- La migración ya se aplicó en el Supabase de desarrollo.

## Límites y supuestos (importante)
- La **forma de los datos y los estados son un contrato propio de ECOMVIAX**, no la API real de Dropi. Antes de leer datos reales hay que contrastarlos con la documentación oficial y con los estados reales de cada transportadora.
- El worker en Railway necesita redesplegarse con este código para procesar sincronizaciones; ocurre al fusionar.
- Un trabajo de sincronización de prueba quedó en la cola de la empresa demo ficticia; es inofensivo.

## Requisitos ANTES de cualquier dato real (anotados)
1. **Autorización expresa de Daniel** para leer pedidos reales de Dropi, explicando qué datos se leen y cómo se protegen.
2. Reactivar la **confirmación de correo** en Supabase (hoy apagada para desarrollo).
3. **Servicio de correo propio** (el de Supabase solo envía unos pocos por hora). Puede tener costo: se consulta antes.
4. Resolver el **uso comercial de Vercel Hobby** (D19), probablemente pasando a Pro.
5. Plan de copias de seguridad (Supabase Free no las tiene) y revisar el plan de Supabase.
