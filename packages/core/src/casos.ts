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

export const PREFIJO_MENSAJE_CAS = "Mensaje para Dropi";

/** Motivos que se pueden elegir con un clic al preparar el mensaje del CAS. */
export const MOTIVOS_CAS = ["sin_movimiento", "pendiente", "transportadora", "indemnizacion", "devolucion"] as const;
export type MotivoCas = (typeof MOTIVOS_CAS)[number];
export const NOMBRE_MOTIVO: Record<MotivoCas, string> = {
  sin_movimiento: "Sin movimiento", pendiente: "Pendiente muchos días", transportadora: "Problema de transportadora", indemnizacion: "Indemnización", devolucion: "Devolución",
};

/** Motivo recomendado según el pedido: sin guía → pendiente; novedad → transportadora; 10 días o más detenido → indemnización; el resto → sin movimiento. */
export function motivoRecomendado(p: PedidoParaCaso, ahora: Date): MotivoCas {
  if (INICIALES.includes(p.estado) && !p.guia) return "pendiente";
  const h = horasDesde(p.actualizadoExterno, ahora);
  if (h >= 240) return "indemnizacion";
  return p.estado === "novedad" ? "transportadora" : "sin_movimiento";
}

/** Mensaje listo para el CAS de Dropi (reglas fijas, sin IA y sin costo por uso). Nunca inventa datos: usa solo los del pedido. */
export function mensajeCas(motivo: MotivoCas, p: PedidoParaCaso, ahora: Date): string {
  const transp = p.transportadora ?? "la transportadora";
  const guia = p.guia ? ` con guía ${p.guia}` : "";
  const dias = Math.max(1, Math.floor(horasDesde(p.actualizadoExterno, ahora) / 24));
  const diasCreado = Math.max(1, Math.floor(horasDesde(p.creadoExterno, ahora) / 24));
  const ref = `Pedido ${p.idExterno}${guia}`;
  switch (motivo) {
    case "pendiente":
      return `${ref}. Lleva ${diasCreado} día(s) en estado "${p.estado}" sin que se genere la guía. Solicito que el proveedor la genere hoy o me informe el motivo y la fecha exacta de despacho. Si no es posible despachar, pido cancelar el pedido para reponerlo con otro proveedor. Gracias.`;
    case "transportadora":
      return `${ref}, transportadora ${transp}. El pedido presenta una novedad (estado "${p.estado}") hace ${dias} día(s). Solicito que ${transp} informe la causa real, confirme si la novedad fue solucionada y reprograme la entrega con fecha. Si el cliente fue contactado sin respuesta, indíquenme el soporte del intento. Gracias.`;
    case "indemnizacion":
      return `${ref}, transportadora ${transp}. El pedido lleva ${dias} día(s) sin ningún movimiento, superando el tiempo razonable de entrega. Solicito la apertura de la reclamación por pérdida o demora y el trámite de la indemnización correspondiente según las condiciones del servicio. Quedo atento a los soportes que necesiten de mi parte.`;
    case "devolucion":
      return `${ref}, transportadora ${transp}. El pedido figura devuelto (estado "${p.estado}") hace ${dias} día(s). Solicito que me informen el motivo real de la devolución, el último intento de entrega registrado y si la causa es atribuible a la transportadora. Si corresponde, pido abrir la reclamación y el trámite de indemnización o reembolso del flete según las condiciones del servicio. Quedo atento a los soportes que necesiten de mi parte.`;
    default:
      return `${ref}, transportadora ${transp}. El pedido no registra movimiento hace ${dias} día(s) (estado "${p.estado}"). Solicito el estado real de la guía, la ubicación actual del paquete y la nueva fecha de entrega. Si no hay respuesta en 24 horas, pido escalar el caso. Gracias.`;
  }
}

/** Instrucción para pasársela a Claude con el navegador: abre Dropi, crea el CAS con el botón flotante y pega el mensaje, sin enviar sin confirmación. */
export function instruccionClaude(p: PedidoParaCaso, mensaje: string): string {
  return `Con mi navegador, entra a mi sesión de Dropi y busca el pedido ${p.idExterno}${p.guia ? ` (guía ${p.guia})` : ""}. Abre un CAS con el botón flotante y pega exactamente este mensaje:\n\n${mensaje}\n\nAntes de enviarlo muéstrame el formulario y espera mi confirmación.`;
}
