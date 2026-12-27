// Sincronización de pedidos de Shopify (solo LECTURA) y cruce con los pedidos de Dropi.
import { createHash } from "node:crypto";
import { listarPedidosShopify, normalizarTelefono, obtenerTokenShopify, type PedidoShopify } from "@ecomviax/core";
import { conEmpresa, type Pool } from "./db.js";
import type { Manejador, Trabajo } from "./handlers.js";

export const huella = (tel: string): string | null => {
  const n = normalizarTelefono(tel);
  return n ? createHash("sha256").update(n).digest("hex") : null;
};

export interface ResultadoShopify { leidos: number; conTelefono: number; cruzados: number; faltan: number }

/** Guarda los pedidos de Shopify y los cruza con Dropi: mismo teléfono (huella) + mismo total + Dropi creado de 1 h antes a 3 días después. */
export async function sincronizarShopify(pool: Pool, empresa: string, pedidos: PedidoShopify[]): Promise<ResultadoShopify> {
  return conEmpresa(pool, empresa, async (c) => {
    for (const p of pedidos) {
      await c.query(
        `insert into public.pedidos_shopify (company_id, id_externo, numero, creado_externo, cancelado, estado_pago, total, moneda, cliente_nombre, telefono_hash, reclamar_oficina, oficina_transportadora)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         on conflict (company_id, id_externo) do update set cancelado = excluded.cancelado, estado_pago = excluded.estado_pago,
           total = excluded.total, telefono_hash = excluded.telefono_hash,
           reclamar_oficina = excluded.reclamar_oficina, oficina_transportadora = excluded.oficina_transportadora, sincronizado_en = now()`,
        [empresa, p.idExterno, p.numero, p.creadoEn, p.cancelado, p.estadoPago, p.total, p.moneda, p.clienteNombre || null, huella(p.clienteTelefono), p.oficina.oficina, p.oficina.transportadora],
      );
    }
    // Cruce: cada pedido de Dropi se asigna a lo sumo a un pedido de Shopify (el más antiguo sin pareja).
    await c.query(
      `update public.pedidos_shopify s set dropi_pedido_id = (
         select p.id from public.pedidos p
          where p.company_id = s.company_id and p.telefono_hash = s.telefono_hash and p.total = s.total
            and p.creado_externo between s.creado_externo - interval '1 hour' and s.creado_externo + interval '3 days'
            and not exists (select 1 from public.pedidos_shopify o where o.company_id = p.company_id and o.dropi_pedido_id = p.id)
          order by p.creado_externo limit 1)
       where s.dropi_pedido_id is null and not s.cancelado and s.telefono_hash is not null`);
    // Si Shopify dice que el cliente reclama en oficina, el pedido de Dropi ya cruzado lo hereda (Shopify gana).
    await c.query(
      `update public.pedidos p set reclamar_oficina = true, oficina_transportadora = coalesce(s.oficina_transportadora, p.oficina_transportadora)
         from public.pedidos_shopify s
        where s.company_id = p.company_id and s.dropi_pedido_id = p.id and s.reclamar_oficina
          and p.reclamar_oficina is distinct from true`);
    const r = (await c.query<{ n: string; cruzados: string; faltan: string; tel: string }>(
      `select count(*) n, count(*) filter (where dropi_pedido_id is not null) cruzados,
              count(*) filter (where dropi_pedido_id is null and not cancelado) faltan,
              count(*) filter (where telefono_hash is not null) tel
         from public.pedidos_shopify where creado_externo >= now() - interval '60 days'`)).rows[0]!;
    return { leidos: pedidos.length, conTelefono: Number(r.tel), cruzados: Number(r.cruzados), faltan: Number(r.faltan) };
  });
}

/** Cola `shopify.sincronizar`: solo para la empresa dueña de las llaves (SHOPIFY_EMPRESA_ID); se reprograma cada 10 minutos. */
export function manejadoresShopify(
  pool: Pool,
  env: NodeJS.ProcessEnv = process.env,
  leer: (cfg: { dominio: string; clientId: string; clientSecret: string }) => Promise<PedidoShopify[]> = async (cfg) =>
    listarPedidosShopify(cfg, await obtenerTokenShopify(cfg)),
  log: (m: string, e?: Record<string, unknown>) => void = (m, e) => console.log(JSON.stringify({ at: new Date().toISOString(), service: "worker", message: m, ...e })),
): Record<string, Manejador> {
  return {
    "shopify.sincronizar": async (t: Trabajo) => {
      const { SHOPIFY_STORE_DOMAIN: dominio, SHOPIFY_CLIENT_ID: clientId, SHOPIFY_CLIENT_SECRET: clientSecret, SHOPIFY_EMPRESA_ID: dueña } = env;
      if (!dominio || !clientId || !clientSecret) throw new Error("faltan las variables de Shopify en el worker");
      if (!dueña || dueña !== t.company_id) throw new Error("las llaves de Shopify no están asignadas a esta empresa (SHOPIFY_EMPRESA_ID)");
      const pedidos = await leer({ dominio, clientId, clientSecret });
      const r = await sincronizarShopify(pool, t.company_id, pedidos);
      log("shopify sincronizado", { ...r });
      await conEmpresa(pool, t.company_id, (c) => c.query(
        `select app.encolar('shopify.sincronizar', '{}'::jsonb,
                'shopify-auto-' || $1::text || '-' || to_char(now() + interval '10 minutes', 'YYYYMMDDHH24MI'), now() + interval '10 minutes')`, [t.company_id]));
    },
  };
}
