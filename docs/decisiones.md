# Decisiones de arquitectura (D01 a D18)

Todas están **aprobadas provisionalmente** por el propietario (21-dic-2026), con las condiciones indicadas.

| Código | Decisión | Condiciones |
|---|---|---|
| D01 | Monolito modular con workers independientes. | |
| D02 | Cola de trabajos en PostgreSQL. | |
| D03 | Monorepo con pnpm y Turborepo. | |
| D04 | Los workers usan un rol de PostgreSQL restringido, sin BYPASSRLS, con contexto de empresa por transacción. | Verificar viabilidad en Supabase en la Fase 02. Si hay limitaciones, no cambiar ni implementar alternativas sin consultar. |
| D05 | Aprobación humana para toda acción que modifique datos o ejecute operaciones externas. Aprobaciones de un solo uso, atadas a una acción concreta, vencen a las 24 h y se auditan. | Única excepción futura: plantillas aprobadas por el propietario, con límites, vigencia, registro y revocación inmediata. Sin ejecuciones automáticas por cuenta propia. |
| D06 | Web en Vercel. | Arquitectura portable. Costos y planes por verificar antes de contratar. |
| D07 | Workers en Railway. | Verificar en la Fase 02 costos, continuidad, recuperación, monitoreo y persistencia de trabajos. Workers portables. |
| D08 | IA: tope de US$30 al mes en total y US$10 por agente en pruebas. Modelos económicos para tareas simples. Reserva de costo antes de cada llamada. | Al llegar al tope se bloquean las llamadas de IA; siguen reglas y alertas. Aumentos solo con autorización explícita y auditados. |
| D09 | Dos entornos: desarrollo (datos ficticios) y producción. Staging antes de abrir a clientes externos. | Migraciones probadas en desarrollo y aplicadas a producción por procedimiento controlado. Sin datos personales reales en desarrollo. Credenciales separadas por entorno. |
| D10 | Interfaz en español y Colombia como primer país. | Arquitectura lista para Guatemala, Ecuador y otros; sin lógica multipaís completa al inicio. |
| D11 | Lucid Bot como canal inicial de WhatsApp. | Condicionado a verificar capacidades, conexión, envío y recepción, estabilidad, seguridad y condiciones de uso. Si no cumple, consultar antes de evaluar otra alternativa. |
| D12 | Lucid Sales, Chatea Pro y EcomFly se investigan más adelante. | La investigación inicial se concentra en Dropi, Lucid Bot y Shopify. |
| D13 | Modelo comercial aplazado. | Medir por empresa pedidos, mensajes, IA, almacenamiento y procesamiento. |
| D14 | Alcance de la Fase 01: documentación y consultas de solo lectura (herramientas, estados, transportadoras, departamentos, categorías, ciudades y productos de Dropi; documentación de Lucid Bot y Shopify). | Sin pedidos reales ni datos personales de clientes. |
| D15 | Los agentes empiezan solo con alertas. | El propietario decide cuándo suben de nivel; 30 días sin errores es un criterio, no una autorización. |
| D16 | Orden: base de datos y seguridad, panel, reglas y alertas, mensajería, automatizaciones, agentes, asistente y analítica. | |
| D17 | Messenger queda para una etapa futura. | La arquitectura debe permitir añadirlo. |
| D18 | Motor de automatizaciones propio sobre PostgreSQL. | Debe incluir reintentos, prevención de duplicados, esperas y tareas programadas, registro de ejecuciones, recuperación tras caídas y control de concurrencia. |
| D19 | Costo mínimo para uso personal 24/7 (opción B): Supabase Free + Vercel Hobby + Railway Hobby (≈US$5/mes), prueba de un mes. | Aprobada provisionalmente el 21-dic-2026 ("listo empecemos"). Respaldo manual semanal gratuito de la base. Confirmar términos de uso comercial de Vercel Hobby. No se contrata Hobby sin confirmación expresa de Daniel. Migrar a plan profesional cuando haya clientes. No cambia D04 ni D07. |

## Principio transversal

Aunque se use inicialmente con una empresa y un usuario, la base de datos, el aislamiento de información y la seguridad son multiempresa desde el inicio. Solo se pospone completar la interfaz y las funciones de administración multiempresa, usuarios y suscripciones.
