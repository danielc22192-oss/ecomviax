# ECOMVIAX

Plataforma SaaS multiempresa para centralizar y automatizar operaciones de e-commerce y dropshipping.

**Estado:** Fase 02 (infraestructura base) en curso. Aún no hay funciones de negocio.

## Estructura

| Ruta | Contenido |
|---|---|
| `apps/web` | Aplicación web (Next.js). Hoy solo una página y `/api/health` de verificación. |
| `apps/worker` | Procesos en segundo plano. Hoy solo un latido de verificación. |
| `packages/core` | Dominio (lógica pura). |
| `packages/db`, `connectors`, `agents`, `automations`, `ui` | Reservados para fases posteriores. |
| `supabase/` | Migraciones versionadas y pruebas de base de datos (aún vacío). |
| `docs/` | Arquitectura, decisiones e informes de fase. |

## Comandos

```
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

Requiere Node 22 o superior y pnpm 10. Las variables de entorno se describen en `.env.example`; nunca se guardan valores reales en el repositorio.

## Reglas del proyecto

- Cada fase se construye y se cierra con aprobación del propietario antes de pasar a la siguiente.
- Ninguna capacidad de un proveedor externo se da por cierta hasta verificarla (ver `docs/fase-01-informe.md`).
- Decisiones de arquitectura: `docs/decisiones.md`.
