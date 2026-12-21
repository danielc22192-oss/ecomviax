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
  creadoEn: string;
  actualizadoEn: string;
  historial: EventoEstado[];
}

/** Lo que un proveedor (real o simulado) debe saber hacer: solo LEER. Sin escrituras hacia el proveedor. */
export interface ProveedorPedidos {
  readonly nombre: "dropi";
  readonly modo: "simulado" | "real";
  listarPedidos(opciones: { desde?: string; limite?: number }): Promise<PedidoExterno[]>;
}

// Traducción de estados externos a internos. Hay una tabla general y excepciones por transportadora.
const GENERAL: Record<string, EstadoPedido> = {
  PENDIENTE: "pendiente",
  CONFIRMADO: "confirmado",
  EN_PREPARACION: "en_preparacion",
  GUIA_GENERADA: "enviado",
  EN_TRANSITO: "en_transito",
  EN_REPARTO: "en_reparto",
  ENTREGADO: "entregado",
  NOVEDAD: "novedad",
  DEVUELTO: "devuelto",
  CANCELADO: "cancelado",
};
const POR_TRANSPORTADORA: Record<string, Record<string, EstadoPedido>> = {
  // Ejemplo ficticio: una transportadora que llama "EN_CENTRO_DE_ACOPIO" a lo que otra llama tránsito.
  "TRANSPORTADORA A": { EN_CENTRO_DE_ACOPIO: "en_transito", INTENTO_FALLIDO: "novedad" },
  "TRANSPORTADORA B": { EN_RUTA: "en_reparto", RECHAZADO: "devuelto" },
};

/** Estados desconocidos NO se descartan ni se inventan: pasan a "novedad" para que una persona los revise. */
export function normalizarEstado(estadoExterno: string, transportadora: string | null): EstadoPedido {
  const clave = estadoExterno.trim().toUpperCase().replace(/\s+/g, "_");
  const propia = transportadora ? POR_TRANSPORTADORA[transportadora.trim().toUpperCase()]?.[clave] : undefined;
  return propia ?? GENERAL[clave] ?? "novedad";
}

export function esFinal(e: EstadoPedido): boolean {
  return ESTADOS_FINALES.includes(e);
}
