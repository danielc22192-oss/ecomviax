# Avance de la Fase 05: registro, acceso y panel inicial (en curso; antes rotulado por error como Fase 04)

Fecha: 21-dic-2026. Estado: **pendiente de aprobación de Daniel.** No se avanzó a la Fase 05.
Nota: este trabajo se entregó primero con la numeración equivocada; corresponde a la Fase 05 del plan. Pendiente para cerrarla: probar el registro real con correo (Supabase limita los envíos) y revisar en celular.

## Qué se construyó
- Inicio y cierre de sesión con Supabase Auth (correo y contraseña). Quien no inició sesión es enviado a `/login`.
- Panel con la empresa del usuario, su rol, el uso del mes y la actividad reciente (esta última solo para propietario/admin).
- Todo se consulta con la sesión del usuario: la base de datos (RLS) decide qué ve. La web solo usa la clave pública, nunca la de servicio.
- Pendientes de la Fase 03 cerrados: pruebas de la base en la revisión automática (CI, Postgres propio) y prueba del disparador de auditoría. 16 de 16 pruebas correctas en local.

## Verificación real (navegador automatizado contra Supabase de desarrollo, datos ficticios)
Sin sesión redirige a login; contraseña incorrecta muestra error; contraseña correcta muestra la empresa demo, uso (mensajes 12, pedidos 3) y actividad; **no aparece la otra empresa ficticia**; cerrar sesión funciona; `/api/health` responde.

## Datos ficticios que quedan en el proyecto de desarrollo
Usuario `demo@ficticio.test`, empresa demo y otra empresa ficticia, con uso de ejemplo. Se pueden borrar cuando quieras.

## Pendientes
- La web aún no está desplegada en Vercel (gratis en Hobby, pero falta confirmar términos de uso comercial, ver D19).
- Sin pruebas automáticas del panel en CI (solo verificación manual con navegador).
- Sin creación de usuarios/empresas desde la interfaz; sin roles más allá de ver.
