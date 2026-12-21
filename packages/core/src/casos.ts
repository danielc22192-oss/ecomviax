// Detección determinista (sin IA) de pedidos que requieren un caso con Dropi. Lógica pura.
import { esFinal, type EstadoPedido } from "./pedidos.ts";

export interface PedidoParaCaso {
  idExterno: string; estado: EstadoPedido; guia: string | null; transportadora: string | null;
  creadoExterno: string; actualizadoExterno: string;
}
export interface CasoSugerido {
  tipo: "novedad" | "retraso";
  urgencia: "media" | "alta";
  horas: number;
  motivo: string;
  solucion: string;
  titulo: string;
}

const INICIALES: readonly EstadoPedido[] = ["pendiente", "confirmado", "en_preparacion"];
const horasDesde = (iso: string, ahora: Date) => Math.floor((ahora.getTime() - new Date(iso).getTime()) / 3_600_000);

/** Umbrales acordados: 24 h (atención) y 72 h (urgente). Devuelve null si el pedido no requiere caso. */
export function sugerirCaso(p: PedidoParaCaso, ahora: Date): CasoSugerido | null {
  if (esFinal(p.estado)) return null;
  if (INICIALES.includes(p.estado) && !p.guia) {
    const h = horasDesde(p.creadoExterno, ahora);
    if (h < 24) return null;
    return {
      tipo: "retraso", urgencia: h >= 72 ? "alta" : "media", horas: h,
      motivo: `El proveedor no ha generado la guía: ${h} h en "${p.estado}".`,
      solucion: "Pedir al proveedor que genere la guía hoy mismo. Si no responde en 24 h, escalar con el asesor de Dropi o cancelar y reponer con otro proveedor.",
      titulo: `Guía sin generar (${h} h) · ${p.idExterno}`,
    };
  }
  const h = horasDesde(p.actualizadoExterno, ahora);
  if (h < 24) return null;
  const guia = p.guia ? ` (guía ${p.guia})` : "";
  const transp = p.transportadora ?? "la transportadora";
  const solucion =
    p.estado === "novedad" ? `Contactar al cliente para resolver la novedad (dirección, ausencia o rechazo) y pedir a ${transp} la reprogramación de la entrega.`
    : p.estado === "en_reparto" ? `Pedir a ${transp} el resultado del intento de entrega${guia} y llamar al cliente para coordinar la recepción.`
    : `Pedir a ${transp} el estado real de la guía${guia} y la nueva fecha de entrega. Si no hay respuesta en 24 h, escalar con el asesor de Dropi.`;
  return {
    tipo: p.estado === "novedad" ? "novedad" : "retraso", urgencia: h >= 72 ? "alta" : "media", horas: h,
    motivo: `Sin movimiento hace ${h} h en "${p.estado}".`, solucion,
    titulo: `Sin movimiento ${h >= 72 ? "72 h+" : "24 h+"} (${h} h) · ${p.idExterno}`,
  };
}
