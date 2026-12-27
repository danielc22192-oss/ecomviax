// Dominio de pedidos (lógica pura, sin proveedores ni base de datos).
// IMPORTANTE: la forma de `PedidoExterno` y los estados de abajo son un contrato PROPIO de ECOMVIAX usado con datos
// simulados. No describen la API real de Dropi: antes de leer datos reales hay que contrastarlos con su documentación oficial.

export const ESTADOS_PEDIDO = [
  "pendiente", "confirmado", "en_preparacion", "enviado", "en_transito", "en_reparto",
  "entregado", "novedad", "devuelto", "cancelado",
] as const;
export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];

export const ESTADOS_FINALES: readonly EstadoPedido[] = ["entregado", "devuelto", "cancelado"];

export interface EventoEstado {
  estadoExterno: string;
  ocurridoEn: string; // ISO
}

export interface PedidoExterno {
  idExterno: string;
  estadoExterno: string;
  transportadora: string | null;
  guia: string | null;
  total: number;
  moneda: string;
  clienteNombre: string;
  clienteCiudad: string;
  /** Solo para cruzar con otras tiendas; el worker guarda únicamente su huella (hash), nunca el número. */
  clienteTelefono?: string;
  creadoEn: string;
  actualizadoEn: string;
  historial: EventoEstado[];
}

/** Lo que un proveedor (real o simulado) debe saber hacer: solo LEER. Sin escrituras hacia el proveedor. */
export interface ProveedorPedidos {
  readonly nombre: "dropi";
  readonly modo: "simulado" | "real";
  listarPedidos(opciones: { desde?: string; limite?: number }): Promise<PedidoExterno[]>;
  /** Opcional, solo lectura: huella del comprador según el proveedor (null = no encontrada). */
  /** Opcional, solo lectura: dirección del pedido (texto), para detectar "reclamar en oficina". No se guarda. */
  direccionDe?(idExterno: string): Promise<string | null>;
  huellaDe?(telefono: string): Promise<import("./huella.ts").HuellaCliente | null>;
}

// Traducción de estados de Dropi a estados internos. Los 207 estados reales se leyeron del catálogo de Dropi (21-dic-2026):
// 22 genéricos de Dropi (tabla exacta) y los de cada transportadora (reglas por palabras clave, en orden). Lo que no se
// reconoce NO se descarta ni se inventa: pasa a "novedad" para que una persona lo revise. La tabla es PROVISIONAL hasta
// contrastarla con pedidos reales de la cuenta.
const GENERAL: Record<string, EstadoPedido> = {
  "PENDIENTE CONFIRMACION": "pendiente", PENDIENTE: "pendiente",
  GENERANDO_GUIA: "confirmado", ERROR_GENERANDO_GUIA: "novedad", GUIA_GENERADA: "enviado",
  GUIA_ANULADA: "cancelado", CANCELADO: "cancelado", RECHAZADO: "cancelado",
  ENTREGADO: "entregado", DEVOLUCION: "devuelto", "DEVOLUCION EN TRANSITO": "devuelto",
  "NOVEDAD SOLUCIONADA": "en_transito", "PREPARADO PARA TRANSPORTADORA": "en_preparacion",
  "INDEMNIZADA POR DROPI": "cancelado", "ENTREGADO A TRANSPORTADORA": "enviado",
  "EN BODEGA DROPI": "en_preparacion", "RECOGIDO POR DROPI": "en_preparacion", "RECIBIDO PAU": "en_preparacion",
  "RECIBIDO POR DROPI": "en_preparacion", "FINALIZADO POR RETENCION": "cancelado", "PROCESO FINALIZADO": "cancelado",
};
const REGLAS_TRANSPORTADORA: ReadonlyArray<readonly [RegExp, EstadoPedido]> = [
  [/ENTREGADA A CONEXIONES|ENTREGADO A TRANSPORTADORA/, "en_transito"],
  [/NOVEDAD|INCIDENCIA|INTENTO|REZAGO|SINIESTRO|INCAUTAD|RETENID|INVESTIGACION|NO ENTREGADO|NO LLEGO|FISICO NO RECIBIDO|NO HAY QUIEN|PROBLEMAS DE|CIERRE DE VIAS|NO SE CUBRE|MAL ZONIFICADO|CLIMATOLOG|STAND BY|NO TRANSMITIDA|GUIA NO EXISTE|RECLAM|ENTREGADA PARCIALMENTE|REAGENDADO|NUEVO INTENTO|CONFIRMACION TELEFONICA|ESPERA DE/, "novedad"],
  [/DEVOLUC|DEVUELT|DEV |REMITENTE|BOOMERANG|REEXPEDICION|REENVIO/, "devuelto"],
  [/ANULAD|CANCELAD|INDEMNIZ|COMPENSACION|DESTRUCCION|DISPOSICION FINAL|NOTA CREDITO/, "cancelado"],
  [/ENTREGAD|ENTREGA EXITOSA|ENTREGA VERIFICADA|DESPACHO EFECTIVO|^ENTREGA$|ENTREGA DIGITALIZADA|CASO CERRADO/, "entregado"],
  [/REPARTO|DISTRIBUCION|EN RUTA$|EN CAMINO|ASIGNADO A COURIER|ASIGNADO A ZONA/, "en_reparto"],
  [/TRANSIT|TRANSPORTE|TRASLADO|VIAJANDO|TERMINAL|BODEGA|CENTRO|DESPACHAD|ACOPIO|SALIO A|LLEGO A|AEROLINEA|ADUANERA|NACIONALIZADA|RECEPCION|CARGADO EN BASE|ZONA/, "en_transito"],
  [/GENERAD|ADMITID|RECOGID|RECOLECCION|DIGITADA|CARGADA|ALISTAMIENTO|AGENDADO|FACTURADO|PRODUCIDA|EN PROCESO/, "enviado"],
];

/** Quita tildes y espacios dobles, y pone mayúsculas: "En distribución" y "EN DISTRIBUCION" son lo mismo. */
export function normalizarTexto(t: string): string {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
}

/** Estados desconocidos NO se descartan ni se inventan: pasan a "novedad" para que una persona los revise. */
export function normalizarEstado(estadoExterno: string, transportadora: string | null): EstadoPedido {
  const clave = normalizarTexto(estadoExterno).replace(/_/g, " ");
  const exacta = GENERAL[normalizarTexto(estadoExterno)] ?? GENERAL[clave.replace(/ /g, "_")] ?? GENERAL[clave];
  if (exacta) return exacta;
  if (!transportadora) return "novedad";
  for (const [patron, estado] of REGLAS_TRANSPORTADORA) if (patron.test(clave)) return estado;
  return "novedad";
}

export function esFinal(e: EstadoPedido): boolean {
  return ESTADOS_FINALES.includes(e);
}
