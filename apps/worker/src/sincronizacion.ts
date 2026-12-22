// Sincronización de pedidos (solo LECTURA del proveedor): simulado o real (Dropi por MCP, con el permiso OAuth de solo lectura).
import { crearClienteMcp, crearProveedorDropiMcp, crearProveedorSimulado, normalizarEstado, type ProveedorPedidos } from "@ecomviax/core";
import { conEmpresa, type Pool } from "./db.js";
import type { Manejador, Trabajo } from "./handlers.js";
import { huella } from "./shopify.js";

export interface ResultadoSync { leidos: number; creados: number; actualizados: number }

/** Lee del proveedor y guarda pedidos + historial dentro de la empresa fijada. Idempotente: repetirla no duplica nada. */
export async function sincronizarPedidos(pool: Pool, empresa: string, proveedor: ProveedorPedidos): Promise<ResultadoSync> {
  const sincId = await conEmpresa(pool, empresa, async (c) => {
    // El modo del proveedor debe coincidir con el de la conexión: lo real solo corre si el propietario lo activó (conectar_dropi_real).
    const con = await c.query("select 1 from public.conexiones where proveedor = $1 and estado = 'activa' and modo = $2", [proveedor.nombre, proveedor.modo]);
    if (!con.rowCount) throw new Error(proveedor.modo === "real" ? "lectura real no autorizada para esta empresa" : "sin conexión activa");
    return (await c.query<{ id: string }>(
      "insert into public.sincronizaciones (company_id, proveedor, modo) values ($1, $2, $3) returning id", [empresa, proveedor.nombre, proveedor.modo],
    )).rows[0]!.id;
  });

  try {
    const pedidos = await proveedor.listarPedidos({});
    return await conEmpresa(pool, empresa, async (c) => {
      let creados = 0, actualizados = 0;
      for (const p of pedidos) {
        const estado = normalizarEstado(p.estadoExterno, p.transportadora);
        const r = await c.query<{ id: string; creado: boolean }>(
          `insert into public.pedidos (company_id, proveedor, id_externo, estado, estado_externo, transportadora, guia, total, moneda,
                                       cliente_nombre, cliente_ciudad, creado_externo, actualizado_externo, simulado)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           on conflict (company_id, proveedor, id_externo) do update set
             estado = excluded.estado, estado_externo = excluded.estado_externo, transportadora = excluded.transportadora,
             guia = excluded.guia, total = excluded.total, actualizado_externo = excluded.actualizado_externo, sincronizado_en = now()
             where public.pedidos.actualizado_externo < excluded.actualizado_externo
               and (public.pedidos.estado_externo, public.pedidos.guia, public.pedidos.transportadora)
                   is distinct from (excluded.estado_externo, excluded.guia, excluded.transportadora)
           returning id, (xmax = 0) as creado`,
          [empresa, proveedor.nombre, p.idExterno, estado, p.estadoExterno, p.transportadora, p.guia, p.total, p.moneda,
           p.clienteNombre, p.clienteCiudad, p.creadoEn, p.actualizadoEn, proveedor.modo === "simulado"],
        );
        const fila = r.rows[0];
        if (fila) { if (fila.creado) creados++; else actualizados++; }
        // La huella del teléfono (nunca el número) sirve para cruzar con Shopify; se completa también en pedidos sin cambios.
        const h = huella(p.clienteTelefono ?? "");
        if (h) await c.query("update public.pedidos set telefono_hash = $1 where company_id = $2 and proveedor = $3 and id_externo = $4 and telefono_hash is distinct from $1", [h, empresa, proveedor.nombre, p.idExterno]);
        if (!fila) continue; // sin cambios: no se toca el historial (así no crece con cada lectura)
        const id = fila.id;
        for (const h of p.historial) {
          await c.query(
            `insert into public.pedido_historial (company_id, pedido_id, estado, estado_externo, ocurrido_en)
             values ($1, $2, $3, $4, $5) on conflict (company_id, pedido_id, estado_externo, ocurrido_en) do nothing`,
            [empresa, id, normalizarEstado(h.estadoExterno, p.transportadora), h.estadoExterno, h.ocurridoEn],
          );
        }
      }
      await c.query(
        "update public.sincronizaciones set estado = 'ok', terminada_en = now(), leidos = $2, creados = $3, actualizados = $4 where id = $1",
        [sincId, pedidos.length, creados, actualizados],
      );
      await c.query("select app.encolar('reglas.evaluar', '{}', $1)", [`reglas-${sincId}`]);   // tras cada lectura se revisan las reglas
      return { leidos: pedidos.length, creados, actualizados };
    });
  } catch (e) {
    await conEmpresa(pool, empresa, (c) => c.query(
      "update public.sincronizaciones set estado = 'error', terminada_en = now(), error = $2 where id = $1", [sincId, String(e).slice(0, 500)],
    ));
    throw e; // la cola reintenta con espera creciente
  }
}

const DROPI_TOKEN = "https://mcp.dropi.co/oauth/token";

/** Obtiene un permiso de acceso de corta duración a partir del permiso renovable guardado cifrado (Vault) y lo rota si Dropi entrega uno nuevo. */
export async function crearProveedorRealParaEmpresa(pool: Pool, empresa: string, f: typeof fetch = fetch): Promise<ProveedorPedidos> {
  const cred = await conEmpresa(pool, empresa, async (c) =>
    (await c.query<{ client_id: string; refresh: string }>("select client_id, refresh from app.dropi_credenciales()")).rows[0]);
  if (!cred) throw new Error("Dropi no está conectada (falta volver a conectar)");
  const r = await f(DROPI_TOKEN, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: cred.refresh, client_id: cred.client_id }).toString(),
  });
  if (!r.ok) throw new Error(`Dropi rechazó renovar el permiso (${r.status}); hay que volver a conectar Dropi`);
  const j = (await r.json()) as { access_token?: string; refresh_token?: string };
  if (!j.access_token) throw new Error("Dropi no entregó permiso de acceso");
  // Se guarda de inmediato el permiso renovable nuevo: si no, se perdería la conexión.
  if (j.refresh_token && j.refresh_token !== cred.refresh)
    await conEmpresa(pool, empresa, (c) => c.query("select app.dropi_refresh_rotar($1)", [j.refresh_token]));
  return crearProveedorDropiMcp({ llamar: crearClienteMcp({ token: j.access_token, fetch: f }).llamar });
}

/** Manejador de la cola `dropi.sincronizar`. Simulado: el avance = cuántas sincronizaciones correctas hubo antes.
 *  Real: lee Dropi (solo lectura) y se reprograma sola cada 10 minutos. */
export function manejadoresSincronizacion(
  pool: Pool,
  crear: (avance: number) => ProveedorPedidos = (a) => crearProveedorSimulado({ avance: () => a }),
  crearReal: (empresa: string) => Promise<ProveedorPedidos> = (e) => crearProveedorRealParaEmpresa(pool, e),
): Record<string, Manejador> {
  return {
    "dropi.sincronizar": async (t: Trabajo) => {
      if (t.payload.modo === "real") {
        await sincronizarPedidos(pool, t.company_id, await crearReal(t.company_id));
        await conEmpresa(pool, t.company_id, (c) => c.query(
          `select app.encolar('dropi.sincronizar', '{"modo":"real"}'::jsonb,
                  'dropi-real-auto-' || $1::text || '-' || to_char(now() + interval '10 minutes', 'YYYYMMDDHH24MI'), now() + interval '10 minutes')`, [t.company_id]));
        return;
      }
      const avance = await conEmpresa(pool, t.company_id, async (c) =>
        Number((await c.query<{ n: string }>("select count(*) as n from public.sincronizaciones where estado = 'ok'")).rows[0]!.n));
      await sincronizarPedidos(pool, t.company_id, crear(avance));
    },
  };
}
