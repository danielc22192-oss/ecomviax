import { conEmpresa, type Pool } from "./db.js";
import { ResultadoDesconocido } from "./handlers.js";

export type ResultadoAccion = "ejecutada" | "fallida" | "resultado_desconocido" | "no_ejecutada";

/** Único camino para ejecutar una acción con efecto: reserva (aprobación de un solo uso) -> ejecuta -> registra resultado. */
export async function ejecutarAccion(
  pool: Pool, empresa: string, accionId: string, efecto: () => Promise<Record<string, unknown> | void>,
): Promise<{ resultado: ResultadoAccion; motivo?: string }> {
  const reserva = await conEmpresa(pool, empresa, async (c) =>
    (await c.query<{ r: string }>("select app.reservar_ejecucion($1) as r", [accionId])).rows[0]!.r);
  if (reserva !== "ok") return { resultado: "no_ejecutada", motivo: reserva };
  let estado: "ejecutada" | "fallida" | "resultado_desconocido" = "ejecutada";
  let detalle: Record<string, unknown> = {};
  try {
    detalle = (await efecto()) ?? {};
  } catch (e) {
    estado = e instanceof ResultadoDesconocido ? "resultado_desconocido" : "fallida";
    detalle = { error: String(e instanceof Error ? e.message : e) };
  }
  await conEmpresa(pool, empresa, (c) =>
    c.query("select app.registrar_resultado($1, $2, $3)", [accionId, estado, JSON.stringify(detalle)]));
  return { resultado: estado };
}
