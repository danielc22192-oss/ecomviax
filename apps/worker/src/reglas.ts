// Evaluación de reglas y alertas (determinista, sin IA). Idempotente: evaluar varias veces no duplica alertas.
import { evaluarRegla, type EstadoPedido, type Regla } from "@ecomviax/core";
import { conEmpresa, type Pool } from "./db.js";
import type { Manejador, Trabajo } from "./handlers.js";

export interface ResultadoReglas { creadas: number; resueltas: number; propuestos: number }
const MAX_PROPUESTAS_POR_EVALUACION = 50;

export async function evaluarReglas(pool: Pool, empresa: string, ahora: Date = new Date()): Promise<ResultadoReglas> {
  return conEmpresa(pool, empresa, async (c) => {
    const reglas = (await c.query<{ id: string; tipo: Regla["tipo"]; nombre: string; horas: number; severidad: Regla["severidad"] }>(
      "select id, tipo, nombre, horas, severidad from public.reglas where activa")).rows;
    const pedidos = (await c.query<{ id: string; id_externo: string; estado: EstadoPedido; creado_externo: Date; actualizado_externo: Date }>(
      "select id, id_externo, estado, creado_externo, actualizado_externo from public.pedidos")).rows;
    const vivas = (await c.query<{ id: string; regla_id: string; pedido_id: string }>(
      "select id, regla_id, pedido_id from public.alertas where estado <> 'resuelta'")).rows;

    const automatizaciones = new Map((await c.query<{ regla_tipo: string; plantilla_id: string }>(
      "select regla_tipo, plantilla_id from public.automatizaciones where activa")).rows.map((a) => [a.regla_tipo, a.plantilla_id]));
    const incumplen = new Set<string>();
    let creadas = 0, propuestos = 0;
    for (const r of reglas) {
      for (const p of pedidos) {
        const mensaje = evaluarRegla(r, {
          idExterno: p.id_externo, estado: p.estado,
          creadoExterno: p.creado_externo.toISOString(), actualizadoExterno: p.actualizado_externo.toISOString(),
        }, ahora);
        if (!mensaje) continue;
        incumplen.add(`${r.id}|${p.id}`);
        const res = await c.query<{ id: string }>(
          `insert into public.alertas (company_id, regla_id, pedido_id, severidad, mensaje) values ($1,$2,$3,$4,$5)
           on conflict (company_id, regla_id, pedido_id) where estado <> 'resuelta' do nothing returning id`,
          [empresa, r.id, p.id, r.severidad, mensaje]);
        creadas += res.rowCount ?? 0;
        // Automatización: solo PROPONE un mensaje (queda pendiente de aprobación humana) y solo para alertas nuevas.
        const plantilla = automatizaciones.get(r.tipo);
        if (res.rows[0] && plantilla && propuestos < MAX_PROPUESTAS_POR_EVALUACION) {
          const m = await c.query<{ id: string | null }>("select app.proponer_mensaje_auto($1, $2, $3) as id", [p.id, plantilla, res.rows[0].id]);
          if (m.rows[0]?.id) propuestos++;
        }
      }
    }
    // Se resuelven solas las alertas cuya condición ya no se cumple (o cuya regla se pausó).
    let resueltas = 0;
    for (const a of vivas) {
      if (incumplen.has(`${a.regla_id}|${a.pedido_id}`)) continue;
      resueltas += (await c.query("update public.alertas set estado = 'resuelta', resuelta_en = now() where id = $1", [a.id])).rowCount ?? 0;
    }
    return { creadas, resueltas, propuestos };
  });
}

export function manejadoresReglas(pool: Pool): Record<string, Manejador> {
  return { "reglas.evaluar": async (t: Trabajo) => { await evaluarReglas(pool, t.company_id); } };
}
