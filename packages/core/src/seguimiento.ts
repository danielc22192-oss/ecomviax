// Seguimiento: qué pedidos necesitan intervención y de qué tipo. Reglas fijas, sin IA, solo con lo que Dropi ya entregó.
// Dropi NO informa el motivo de una devolución ni de quién fue la culpa: aquí solo se propone una "posible causa" deducida del
// historial, siempre marcada como no confirmada. Nada de esto afirma que una indemnización proceda: la decide la transportadora.
import { esFinal, type EstadoPedido } from "./pedidos.ts";
import { sugerirCaso, type MotivoCas, type PedidoParaCaso } from "./casos.ts";

export type TipoSeguimiento = "indemnizacion" | "devolucion" | "proveedor" | "transportadora";
export interface PasoHistorial { estado_externo: string; ocurrido_en: string }
export interface ItemSeguimiento {
  tipo: TipoSeguimiento;
  /** Tipo del caso interno (casos.tipo). */
  tipoCaso: "novedad" | "devolucion" | "retraso";
  motivoCas: MotivoCas;
  horas: number;
  /** Tiempo detenido en corto: "30 h" o "11 d". */
  etiqueta: string;
  critico: boolean;
  titulo: string;
  queOcurre: string;
  queHacer: string;
  /** Solo para devoluciones; siempre es una deducción, nunca un dato confirmado por Dropi. */
  posibleCausa: string | null;
}

export const DEVUELTO_VIGENTE_H = 24 * 30;   // una devolución se revisa durante 30 días
export const INDEMNIZACION_H = 24 * 10;      // 10 días sin movimiento: posible pérdida o demora grave

const horasDesde = (iso: string, ahora: Date) => Math.max(0, Math.floor((ahora.getTime() - new Date(iso).getTime()) / 3_600_000));
export const etiquetaTiempo = (h: number) => (h < 48 ? `${h} h` : `${Math.floor(h / 24)} d`);

const RE_RECHAZO = /RECHAZ|REHUS|SE NEG|NO QUIERE|NO RECIBE|NO ACEPT|DESISTI|CLIENTE NO DESEA/;
/** El historial dice que el destinatario no quiso recibir: ese pedido no es culpa de la transportadora y no genera caso. */
export const rechazoDelDestinatario = (historial: PasoHistorial[]) => historial.some((h) => RE_RECHAZO.test(h.estado_externo.toUpperCase()));

/** Deduce, del historial de Dropi, qué pudo pasar antes de la devolución. Devuelve null si no hay pistas. */
export function posibleCausaDevolucion(historial: PasoHistorial[]): string | null {
  const textos = historial.map((h) => h.estado_externo.toUpperCase());
  const hay = (re: RegExp) => textos.some((t) => re.test(t));
  if (hay(/RECHAZ|NO QUIERE|DESISTI/)) return "En el historial aparece un rechazo del cliente.";
  if (hay(/DIRECCION|DIRECCIÓN/)) return "En el historial aparece un problema con la dirección.";
  if (hay(/INTENTO|NO HAY QUIEN|AUSENTE/)) return "Hubo un intento de entrega fallido antes de la devolución: puede que nadie recibiera.";
  if (hay(/NOVEDAD/)) return "Hubo una novedad antes de la devolución, pero Dropi no dice cuál.";
  return null;
}

export function clasificarSeguimiento(p: PedidoParaCaso & { estadoExterno?: string | null }, historial: PasoHistorial[], ahora: Date): ItemSeguimiento | null {
  if (p.estado === "cancelado" || p.estado === "entregado") return null;
  if (rechazoDelDestinatario(historial)) return null;
  if (p.estado === "devuelto") {
    const horas = horasDesde(p.actualizadoExterno, ahora);
    if (horas > DEVUELTO_VIGENTE_H) return null;
    return {
      tipo: "devolucion", tipoCaso: "devolucion", motivoCas: "devolucion", horas, etiqueta: etiquetaTiempo(horas), critico: true,
      titulo: `Pedido devuelto · ${p.idExterno}`,
      queOcurre: `El pedido volvió a la bodega hace ${etiquetaTiempo(horas)}. Dropi no informa por qué se devolvió.`,
      queHacer: `Pedir a ${p.transportadora ?? "la transportadora"} el motivo real y el último intento de entrega. Si la causa fue de ella, reclamar el reembolso del flete.`,
      posibleCausa: posibleCausaDevolucion(historial),
    };
  }
  if (esFinal(p.estado as EstadoPedido)) return null;
  const s = sugerirCaso(p, ahora);
  if (!s) return null;
  const base = { horas: s.horas, etiqueta: etiquetaTiempo(s.horas), critico: s.urgencia === "alta", titulo: s.titulo, queOcurre: s.motivo, queHacer: s.solucion, posibleCausa: null };
  if (p.estado === "pendiente" || p.estado === "confirmado" || p.estado === "en_preparacion") {
    // Solo cuentan los demorados por la transportadora: sin guía todavía no es de ella (proveedor), así que no genera caso.
    if (!p.guia) return null;
  }
  if (s.horas >= INDEMNIZACION_H)
    return { ...base, tipo: "indemnizacion", tipoCaso: "retraso", motivoCas: "indemnizacion", critico: true,
      queOcurre: `Sin movimiento hace ${etiquetaTiempo(s.horas)} en "${p.estado}". Supera lo razonable para una entrega nacional.`,
      queHacer: `Pedir a ${p.transportadora ?? "la transportadora"} la ubicación real de la guía. Si no aparece, abrir la reclamación por pérdida o demora.` };
  return { ...base, tipo: "transportadora", tipoCaso: s.tipo === "novedad" ? "novedad" : "retraso", motivoCas: p.estado === "novedad" ? "transportadora" : "sin_movimiento" };
}

const PESO: Record<TipoSeguimiento, number> = { indemnizacion: 3, devolucion: 2, transportadora: 1, proveedor: 0 };
/** Más graves primero: críticos, luego tipo y luego más tiempo detenido. */
export function ordenarSeguimiento<T extends ItemSeguimiento>(items: T[]): T[] {
  return [...items].sort((a, b) => Number(b.critico) - Number(a.critico) || PESO[b.tipo] - PESO[a.tipo] || b.horas - a.horas);
}
