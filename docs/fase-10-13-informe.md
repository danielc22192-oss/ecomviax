# Informe de las Fases 10 a 13: lo que se pudo hacer sin claves ni dinero

Fecha: 21-dic-2026. Autorizado por Daniel ("sigue sola hasta el final del plan"). **Estas fases quedan PARCIALES a propósito:** lo que falta necesita claves, pagos o decisiones tuyas.

## Hecho
- **Fase 11 (casos):** casos de seguimiento (novedad, devolución, retraso) con notas y estados; los cambios quedan auditados. Pantalla `/casos`. Solo operador, admin y propietario escriben; un lector solo mira.
- **Fase 12 (analítica, sin IA):** resumen de la operación en el Inicio: pedidos, tasa de entrega, tiempo promedio de entrega, valor en curso, alertas abiertas, casos abiertos y mensajes por aprobar. Se calcula con los permisos del propio usuario (SECURITY INVOKER), así que nunca mezcla empresas.
- **Fase 10 (control de costo de IA, D08):** topes de US$30 al mes y US$10 por agente, con **reserva antes de cada llamada** (si no cabe, no se llama y siguen las reglas y alertas), confirmación con el costo real y liberación si la llamada no ocurre. Todavía no se llama a ningún modelo.
- **Fase 13 (endurecimiento parcial):** revisión de seguridad de Supabase (solo quedan avisos esperados), y **se encontró y corrigió un fallo real de la Fase 08**: `proponer_mensaje` dejaba proponer a un usuario que no pertenece a la empresa (un `NOT IN` con valor nulo no rechazaba). La corrección está en la migración de este bloque y hay prueba de regresión. Se revisaron las demás funciones: no tienen ese patrón.

## Verificación
29 pruebas de aislamiento de base, 55 del worker (8 nuevas: resumen por empresa, casos y permisos, auditoría, topes de IA mensual y por agente, liberación y costo real, el worker no escribe consumo directo), 10 del dominio. Migración aplicada en desarrollo.

## Falta (necesita algo tuyo)
1. **Agentes y asistente con IA (Fases 10 y 12):** necesito una clave de API de un proveedor de IA y tu confirmación del tope mensual. El control de costo ya está listo.
2. **Mensajes reales (Fase 08):** credenciales de WhatsApp/Messenger o Lucid Bot, y tu autorización de envío.
3. **Datos reales de Dropi (Fase 06):** sigue sin leerse nada real. Antes: tu autorización con el detalle de qué datos se leen y cómo se protegen, confirmación de correo reactivada, correo propio y resolver el uso comercial de Vercel (D19).
4. **Endurecimiento para producción (Fase 13):** activar "leaked password protection" en Supabase (en el panel, puede requerir plan de pago), copias de seguridad (Supabase Free no las tiene), plan de Vercel para uso comercial, entorno de producción separado de desarrollo (D09), pruebas de navegador en CI y una prueba de carga. Nada de esto se contrató ni se cambió.
