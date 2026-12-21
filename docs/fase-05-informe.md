# Informe de la Fase 05: registro, acceso y panel inicial para un usuario (solo desarrollo)

Fecha: 21-dic-2026. Estado: **pendiente de aprobación de Daniel.** No se avanzó a la Fase 06.

## Qué se añadió para cerrar la Fase 05
- Registro con correo y contraseña (mínimo 10 caracteres), enlace de confirmación por correo, y **creación de la empresa propia** al entrar por primera vez (`crear_empresa`: una por usuario en esta etapa; la administración multiempresa completa es de la Fase 13).
- Menú de navegación (Inicio, Integraciones, Cerrar sesión) e **Integraciones** con el estado inicial vacío: Dropi, Shopify y Lucid Bot "no conectada".
- Español de Colombia (idioma, fechas en hora de Bogotá) y diseño que se adapta a celular, tableta y computador.

## Verificación (navegador automatizado, Supabase de desarrollo, datos ficticios)
Usuario nuevo sin empresa: ve el formulario "Crea tu empresa" → la crea y queda como propietario → ve su panel → navega a Integraciones → en pantalla de celular (390 px) no hay desborde horizontal. Contraseña corta es rechazada. La prueba de base de datos (`crear_empresa`: una sola vez; anónimo no puede) está en CI.

## Pendiente para el cierre total
- **Registro real con correo:** Supabase solo envía unos pocos correos por hora con su servicio incluido y rechaza dominios ficticios. Falta probarlo con tu correo real. Además, cuando exista la web desplegada hay que registrar su dirección en la configuración de Supabase Auth (URL del sitio y redirecciones).
- Panel todavía no desplegado en Vercel (pendiente confirmar términos de uso comercial de Hobby).
- Sin pruebas automáticas del navegador en CI.
- Datos ficticios en desarrollo: usuarios `demo@ficticio.test` y `nuevo@ficticio.test` con sus empresas.

## Qué se construyó
- Inicio y cierre de sesión con Supabase Auth (correo y contraseña). Quien no inició sesión es enviado a `/login`.
- Panel con la empresa del usuario, su rol, el uso del mes y la actividad reciente (esta última solo para propietario/admin).
- Todo se consulta con la sesión del usuario: la base de datos (RLS) decide qué ve. La web solo usa la clave pública, nunca la de servicio.
- Pendientes de la Fase 03 cerrados: pruebas de la base en la revisión automática (CI, Postgres propio) y prueba del disparador de auditoría. 16 de 16 pruebas correctas en local.

## Verificación real (navegador automatizado contra Supabase de desarrollo, datos ficticios)
Sin sesión redirige a login; contraseña incorrecta muestra error; contraseña correcta muestra la empresa demo, uso (mensajes 12, pedidos 3) y actividad; **no aparece la otra empresa ficticia**; cerrar sesión funciona; `/api/health` responde.

## Datos ficticios que quedan en el proyecto de desarrollo
Usuario `demo@ficticio.test`, empresa demo y otra empresa ficticia, con uso de ejemplo. Se pueden borrar cuando quieras.

## Pendientes (versión anterior)
- La web aún no está desplegada en Vercel (gratis en Hobby, pero falta confirmar términos de uso comercial, ver D19).
- Sin pruebas automáticas del panel en CI (solo verificación manual con navegador).
- Sin creación de usuarios/empresas desde la interfaz; sin roles más allá de ver.
