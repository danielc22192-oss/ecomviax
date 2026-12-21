// Reglas deterministas sobre pedidos (sin IA). Lógica pura: recibe datos y devuelve si hay que alertar.
import { esFinal, type EstadoPedido } from "./pedidos.ts";

export type TipoRegla = "sin_movimiento" | "novedad" | "pendiente_antiguo";
export interface Regla { tipo: TipoRegla; horas: number; severidad: "baja" | "media" | "alta"; nombre: string }
export interface PedidoParaRegla { idExterno: string; estado: EstadoPedido; creadoExterno: string; actualizadoExterno: string }

const horasDesde = (iso: string, ahora: Date) => (ahora.getTime() - new Date(iso).getTime()) / 3_600_000;
const INICIALES: readonly EstadoPedido[] = ["pendiente", "confirmado", "en_preparacion"];

/** Devuelve el mensaje de la alerta, o null si el pedido no incumple la regla. */
export function evaluarRegla(r: Regla, p: PedidoParaRegla, ahora: Date): string | null {
  if (esFinal(p.estado)) return null;
  switch (r.tipo) {
    case "sin_movimiento": {
      const h = horasDesde(p.actualizadoExterno, ahora);
      return h >= r.horas ? `El pedido ${p.idExterno} lleva ${Math.floor(h)} h sin cambiar de estado.` : null;
    }
    case "novedad": {
      const h = horasDesde(p.actualizadoExterno, ahora);
      return p.estado === "novedad" && h >= r.horas ? `El pedido ${p.idExterno} tiene una novedad sin resolver hace ${Math.floor(h)} h.` : null;
    }
    case "pendiente_antiguo": {
      const h = horasDesde(p.creadoExterno, ahora);
      return INICIALES.includes(p.estado) && h >= r.horas ? `El pedido ${p.idExterno} sigue en "${p.estado}" tras ${Math.floor(h)} h.` : null;
    }
  }
}
