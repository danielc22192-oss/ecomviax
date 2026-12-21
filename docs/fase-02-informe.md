# Informe de cierre de la Fase 02 (solo desarrollo, sin gasto)

Fecha: 21-dic-2026. Estado: **pendiente de aprobación del propietario.** No se avanzó a la Fase 03.

## Resumen
- D04 (rol restringido + contexto por transacción): **verificado, funciona en Supabase.**
- Supabase (plan Free): sirve para desarrollo, pero **pausa proyectos inactivos a los 7 días** y no ofrece copias descargables. No sirve para producción.
- Railway: la cuenta está en **prueba gratuita (US$5 de crédito único, vence a los 30 días)**. Un worker 24/7 consume ese crédito; el plan Free "duerme" servicios inactivos. **No se desplegó nada**, así que D07 queda pendiente de tu decisión.
- Vercel: cuenta lista; no se desplegó nada. La herramienta no confirmó el plan exacto (ver abajo).

## 1. Supabase
Proyectos encontrados: **uno solo** ("ECOMVIAX", us-east-1, Postgres 17, activo, creado hoy, vacío: 0 tablas, 0 usuarios). Organización "ECOMVIAX", plan **free**. La lista no muestra el segundo proyecto que se mencionó ni uno pausado; no lo busqué más ni modifiqué nada.

Prueba de D04, dentro de una transacción que se deshizo (comprobado después: no quedó ningún rol ni tabla):

| Prueba | Resultado |
|---|---|
| Rol creado con NOBYPASSRLS | `rolbypassrls = false` |
| Sin contexto de empresa | 0 filas visibles |
| Contexto empresa A / B (`set_config(..., true)`, por transacción) | cada una ve solo su fila |
| Insertar una fila de otra empresa | bloqueado por la política RLS |
| Contexto vacío | 0 filas |

Se usó `FORCE ROW LEVEL SECURITY`. Falta probar en la Fase 03 el rol con LOGIN real conectado por el pooler de Supabase en modo transacción (el contexto por transacción es compatible, pero no lo probé con una conexión real porque no tengo la cadena de conexión del worker).

Límites del plan Free (documentación de Supabase): 500 MB de base de datos, 5 GB de salida, 50.000 usuarios activos, 2 proyectos gratis, pausa por inactividad a 7 días (restaurable durante 90 días), sin respaldos descargables. El plan Pro evita la pausa (precio no verificado aquí).

## 2. Vercel
Equipo personal "danielc22192-oss' projects". Existe un proyecto anterior, **"messenger-leads-web"**, que no es de ECOMVIAX; no se tocó. La herramienta no devolvió plan ni precios. Por conocimiento general (no verificado aquí): Hobby es gratis solo para uso personal no comercial, así que un SaaS comercial necesitará Pro. Confirmar en vercel.com/pricing antes de producción. Para desarrollo no hace falta desplegar todavía.

## 3. Railway (D07)
Cuenta en **trial**: crédito US$5 (único, 30 días), gasto actual US$0, sin proyectos. Según su documentación, el reinicio por defecto es "en fallo" con máximo 10 reintentos, y el plan Free (US$5/mes, sin tarjeta) pone a dormir los servicios inactivos, lo que **no sirve para un worker permanente**. No verifiqué el precio del plan de pago.
No se probaron continuidad, recuperación ni monitoreo porque requieren dejar un servicio permanente consumiendo crédito. Por diseño (D02/D18), la persistencia de trabajos vive en PostgreSQL y no en Railway: si el worker cae, los trabajos siguen en la base de datos.

## Decisiones pendientes para Daniel
1. ¿Autorizas desplegar el worker de verificación en Railway con el crédito de prueba durante 1–2 días para medir continuidad y recuperación?
2. ¿Confirmas que Supabase Free es solo para desarrollo y que producción irá en plan de pago?
3. Aclarar el segundo proyecto de Supabase (no aparece).

No se cambió ninguna decisión (D01–D18).
