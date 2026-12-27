// "Para atender hoy": qué necesita una acción de la persona. Todo sale de datos leídos; nada se estima.
import { createHash } from "node:crypto";
import { situacion, type Contacto } from "./lucidbot.ts";

export type Tarea = "responder" | "resolver" | "avisar";
export const DIAS_RESPUESTA = 7;
export interface PedidoAtender { id: string; id_externo: string; estado_externo: string | null; cliente_nombre: string | null; cliente_ciudad: string | null; transportadora: string | null; guia: string | null; telefono_hash: string | null; actualizado_externo: string }

/** Contactos con actividad reciente cuyo último mensaje fue del cliente. El que más espera, primero. */
export const sinResponder = (cs: Contacto[], ahora = Date.now()) =>
  cs.filter((c) => situacion(c, ahora) === "sin_respuesta" && ahora - Date.parse(c.ultima_interaccion!) <= DIAS_RESPUESTA * 86_400_000)
    .sort((a, b) => Date.parse(a.ultima_interaccion!) - Date.parse(b.ultima_interaccion!));

const enOficina = (p: PedidoAtender) => /oficina/i.test(p.estado_externo ?? "");
/** Separa los pedidos en novedad: los que esperan en oficina se avisan; el resto se resuelve. */
export const repartir = (ps: PedidoAtender[]) => ({ avisar: ps.filter(enOficina), resolver: ps.filter((p) => !enOficina(p)) });

/** Une pedido y contacto por la huella del teléfono (últimos 10 dígitos), la misma que guarda la sincronización. */
export function contactosPorHuella<T extends { id_externo: string }>(cs: T[]): Map<string, T> {
  const m = new Map<string, T>();
  for (const c of cs) {
    const d = c.id_externo.replace(/\D/g, "");
    if (d.length >= 10) m.set(createHash("sha256").update(d.slice(-10)).digest("hex"), c);
  }
  return m;
}

/** Suma de los pedidos que siguen siendo venta: sin cancelados ni devueltos. */
export const ventas = (ps: { estado: string; total: number | string }[]) =>
  ps.reduce((a, p) => (p.estado === "cancelado" || p.estado === "devuelto" ? a : a + (Number(p.total) || 0)), 0);
