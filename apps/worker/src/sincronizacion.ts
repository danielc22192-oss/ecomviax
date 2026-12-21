// Sincronización de pedidos (solo LECTURA del proveedor). En la Fase 06 el proveedor es siempre el simulado.
import { crearProveedorSimulado, normalizarEstado, type ProveedorPedidos } from "@ecomviax/core";
import { conEmpresa, type Pool } from "./db.js";
import type { Manejador, Trabajo } from "./handlers.js";

export interface ResultadoSync { leidos: number; creados: number; actualizados: number }

/** Lee del proveedor y guarda pedidos + historial dentro de la empresa fijada. Idempotente: repetirla no duplica nada. */
export async function sincronizarPedidos(pool: Pool, empresa: string, proveedor: ProveedorPedidos): Promise<ResultadoSync> {
  if (proveedor.modo !== "simulado") throw new Error("solo se permite el modo simulado hasta que el propietario autorice datos reales");

  const sincId = await conEmpresa(pool, empresa, async (c) => {
    const con = await c.query("select 1 from public.conexiones where proveedor = $1 and estado = 'activa'", [proveedor.nombre]);
    if (!con.rowCount) throw new Error("sin conexión activa");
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
                                       cliente_nombre, cliente_ciudad, creado_externo, actualizado_externo)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           on conflict (company_id, proveedor, id_externo) do update set
             estado = excluded.estado, estado_externo = excluded.estado_externo, transportadora = excluded.transportadora,
             guia = excluded.guia, total = excluded.total, actualizado_externo = excluded.actualizado_externo, sincronizado_en = now()
             where public.pedidos.actualizado_externo < excluded.actualizado_externo
           returning id, (xmax = 0) as creado`,
          [empresa, proveedor.nombre, p.idExterno, estado, p.estadoExterno, p.transportadora, p.guia, p.total, p.moneda,
           p.clienteNombre, p.clienteCiudad, p.creadoEn, p.actualizadoEn],
        );
        const fila = r.rows[0];
        if (fila) { if (fila.creado) creados++; else actualizados++; }
        const id = fila?.id ?? (await c.query<{ id: string }>(
          "select id from public.pedidos where proveedor = $1 and id_externo = $2", [proveedor.nombre, p.idExterno])).rows[0]!.id;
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

/** Manejador de la cola `dropi.sincronizar`. El avance simulado = cuántas sincronizaciones correctas hubo antes. */
export function manejadoresSincronizacion(pool: Pool, crear: (avance: number) => ProveedorPedidos = (a) => crearProveedorSimulado({ avance: () => a })): Record<string, Manejador> {
  return {
    "dropi.sincronizar": async (t: Trabajo) => {
      const avance = await conEmpresa(pool, t.company_id, async (c) =>
        Number((await c.query<{ n: string }>("select count(*) as n from public.sincronizaciones where estado = 'ok'")).rows[0]!.n));
      await sincronizarPedidos(pool, t.company_id, crear(avance));
    },
  };
}
