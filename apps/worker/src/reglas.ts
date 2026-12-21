// Evaluación de reglas y alertas (determinista, sin IA). Idempotente: evaluar varias veces no duplica alertas.
import { evaluarRegla, type EstadoPedido, type Regla } from "@ecomviax/core";
import { conEmpresa, type Pool } from "./db.js";
import type { Manejador, Trabajo } from "./handlers.js";

export interface ResultadoReglas { creadas: number; resueltas: number }

export async function evaluarReglas(pool: Pool, empresa: string, ahora: Date = new Date()): Promise<ResultadoReglas> {
  return conEmpresa(pool, empresa, async (c) => {
    const reglas = (await c.query<{ id: string; tipo: Regla["tipo"]; nombre: string; horas: number; severidad: Regla["severidad"] }>(
      "select id, tipo, nombre, horas, severidad from public.reglas where activa")).rows;
    const pedidos = (await c.query<{ id: string; id_externo: string; estado: EstadoPedido; creado_externo: Date; actualizado_externo: Date }>(
      "select id, id_externo, estado, creado_externo, actualizado_externo from public.pedidos")).rows;
    const vivas = (await c.query<{ id: string; regla_id: string; pedido_id: string }>(
      "select id, regla_id, pedido_id from public.alertas where estado <> 'resuelta'")).rows;

    const incumplen = new Set<string>();
    let creadas = 0;
    for (const r of reglas) {
      for (const p of pedidos) {
        const mensaje = evaluarRegla(r, {
          idExterno: p.id_externo, estado: p.estado,
          creadoExterno: p.creado_externo.toISOString(), actualizadoExterno: p.actualizado_externo.toISOString(),
        }, ahora);
        if (!mensaje) continue;
        incumplen.add(`${r.id}|${p.id}`);
        const res = await c.query(
          `insert into public.alertas (company_id, regla_id, pedido_id, severidad, mensaje) values ($1,$2,$3,$4,$5)
           on conflict (company_id, regla_id, pedido_id) where estado <> 'resuelta' do nothing`,
          [empresa, r.id, p.id, r.severidad, mensaje]);
        creadas += res.rowCount ?? 0;
      }
    }
    // Se resuelven solas las alertas cuya condición ya no se cumple (o cuya regla se pausó).
    let resueltas = 0;
    for (const a of vivas) {
      if (incumplen.has(`${a.regla_id}|${a.pedido_id}`)) continue;
      resueltas += (await c.query("update public.alertas set estado = 'resuelta', resuelta_en = now() where id = $1", [a.id])).rowCount ?? 0;
    }
    return { creadas, resueltas };
  });
}

export function manejadoresReglas(pool: Pool): Record<string, Manejador> {
  return { "reglas.evaluar": async (t: Trabajo) => { await evaluarReglas(pool, t.company_id); } };
}
