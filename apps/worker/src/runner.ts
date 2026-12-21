import { conEmpresa, type Pool } from "./db.js";
import type { Manejador, Trabajo } from "./handlers.js";

export interface Opciones {
  workerId: string;
  manejadores: Record<string, Manejador>;
  arriendoSegundos?: number;
  log?: (mensaje: string, extra?: Record<string, unknown>) => void;
}

/** Procesa los trabajos listos de una empresa hasta vaciarla (o hasta el límite de concurrencia). */
export async function procesarEmpresa(pool: Pool, empresa: string, o: Opciones): Promise<number> {
  const arriendo = `${o.arriendoSegundos ?? 300} seconds`;
  await conEmpresa(pool, empresa, async (c) => {
    await c.query("select app.ejecutar_programaciones()");
    await c.query("select app.mantener_acciones()");
  });
  let hechos = 0;
  for (;;) {
    const trabajo = await conEmpresa(pool, empresa, async (c) =>
      (await c.query<Trabajo>("select * from app.reclamar_trabajo($1, $2::interval)", [o.workerId, arriendo])).rows[0]);
    if (!trabajo) return hechos;
    const manejador = o.manejadores[trabajo.tipo];
    try {
      if (!manejador) throw new Error(`sin manejador para ${trabajo.tipo}`);
      await manejador(trabajo);
      const ok = await conEmpresa(pool, empresa, async (c) =>
        (await c.query<{ ok: boolean }>("select app.completar_trabajo($1, $2) as ok", [trabajo.id, o.workerId])).rows[0]!.ok);
      o.log?.(ok ? "trabajo completado" : "trabajo perdido (arriendo vencido)", { id: trabajo.id });
    } catch (e) {
      const estado = await conEmpresa(pool, empresa, async (c) =>
        (await c.query<{ s: string | null }>("select app.fallar_trabajo($1, $2, $3) as s", [trabajo.id, o.workerId, String(e)])).rows[0]!.s);
      o.log?.("trabajo fallido", { id: trabajo.id, nuevoEstado: estado });
    }
    hechos++;
  }
}

/** Un ciclo: latido + todas las empresas con trabajo listo. */
export async function ciclo(pool: Pool, o: Opciones): Promise<number> {
  await pool.query("select app.latido($1, $2)", [o.workerId, JSON.stringify({ version: "fase-04" })]);
  const { rows } = await pool.query<{ id: string }>("select app.empresas_con_trabajo() as id");
  let total = 0;
  for (const { id } of rows) total += await procesarEmpresa(pool, id, o);
  return total;
}
