// Despacho de mensajes aprobados. Reutiliza el ejecutor de acciones (D05): aprobación de un solo uso, atada al contenido.
import { crearMensajeriaSimulada, type ProveedorMensajes } from "@ecomviax/core";
import { conEmpresa, type Pool } from "./db.js";
import { ejecutarAccion } from "./ejecutor.js";
import type { Manejador, Trabajo } from "./handlers.js";

interface Fila { id: string; accion_id: string; canal: "whatsapp" | "messenger"; texto: string; accion_estado: string }

export async function despacharMensajes(pool: Pool, empresa: string, proveedor: ProveedorMensajes): Promise<{ enviados: number; cerrados: number }> {
  if (proveedor.modo !== "simulado") throw new Error("solo se permite mensajería simulada hasta que el propietario autorice envíos reales");
  const filas = await conEmpresa(pool, empresa, async (c) => (await c.query<Fila>(
    `select m.id, m.accion_id, m.canal, m.texto, a.estado as accion_estado
       from public.mensajes m join public.acciones a on a.company_id = m.company_id and a.id = m.accion_id
      where m.estado = 'pendiente_aprobacion'`)).rows);
  let enviados = 0, cerrados = 0;
  const marcar = (id: string, estado: string, extra: { error?: string; enviado?: boolean } = {}) => conEmpresa(pool, empresa, (c) => c.query(
    "update public.mensajes set estado = $2, error = $3, enviado_en = case when $4 then now() end where id = $1",
    [id, estado, extra.error ?? null, extra.enviado ?? false]));
  for (const f of filas) {
    if (f.accion_estado === "rechazada") { await marcar(f.id, "rechazado"); cerrados++; continue; }
    if (f.accion_estado === "vencida") { await marcar(f.id, "vencido"); cerrados++; continue; }
    if (f.accion_estado !== "aprobada") continue;   // sigue esperando a una persona
    const r = await ejecutarAccion(pool, empresa, f.accion_id, async () => {
      const x = await proveedor.enviar({ canal: f.canal, texto: f.texto, referencia: f.id });
      return { idExterno: x.idExterno, modo: proveedor.modo };
    });
    if (r.resultado === "ejecutada") { await marcar(f.id, "enviado", { enviado: true }); enviados++; }
    else if (r.resultado === "no_ejecutada") { if (r.motivo === "vencida") { await marcar(f.id, "vencido"); cerrados++; } }
    else { await marcar(f.id, "fallido", { error: r.resultado }); cerrados++; }
  }
  return { enviados, cerrados };
}

export function manejadoresMensajeria(pool: Pool, proveedor: ProveedorMensajes = crearMensajeriaSimulada()): Record<string, Manejador> {
  return { "mensajes.despachar": async (t: Trabajo) => { await despacharMensajes(pool, t.company_id, proveedor); } };
}
