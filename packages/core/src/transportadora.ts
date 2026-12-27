// Recomendación de transportadora con reglas fijas (sin IA), a partir de los pedidos ya finalizados de la empresa.
// Porcentaje de entrega = entregados / (entregados + devueltos). Los cancelados y los que siguen en curso no cuentan.

export interface PedidoFinalizado { transportadora: string | null; ciudad: string | null; entregado: boolean }

export interface Recomendacion {
  transportadora: string;
  /** 0 a 100 */
  porcentaje: number;
  /** Pedidos finalizados que respaldan el porcentaje. */
  pedidos: number;
  origen: "ciudad" | "general";
}

export const MIN_PEDIDOS_CIUDAD = 3;
export const MIN_PEDIDOS_GENERAL = 20;

export const normalizarCiudad = (c: string | null | undefined): string =>
  (c ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

function mejor(hist: PedidoFinalizado[], minimo: number): Omit<Recomendacion, "origen"> | null {
  const por = new Map<string, { e: number; n: number }>();
  for (const p of hist) {
    if (!p.transportadora) continue;
    const t = por.get(p.transportadora) ?? { e: 0, n: 0 };
    t.n++; if (p.entregado) t.e++;
    por.set(p.transportadora, t);
  }
  let top: Omit<Recomendacion, "origen"> | null = null;
  for (const [transportadora, { e, n }] of por) {
    if (n < minimo) continue;
    const porcentaje = Math.round((e / n) * 100);
    if (!top || porcentaje > top.porcentaje || (porcentaje === top.porcentaje && n > top.pedidos)) top = { transportadora, porcentaje, pedidos: n };
  }
  return top;
}

/** Mejor transportadora para la ciudad si hay historial suficiente; si no, la mejor en general; si tampoco, null. */
export function recomendarTransportadora(historial: PedidoFinalizado[], ciudad: string | null | undefined): Recomendacion | null {
  const c = normalizarCiudad(ciudad);
  const local = c ? mejor(historial.filter((p) => normalizarCiudad(p.ciudad) === c), MIN_PEDIDOS_CIUDAD) : null;
  if (local) return { ...local, origen: "ciudad" };
  const general = mejor(historial, MIN_PEDIDOS_GENERAL);
  return general ? { ...general, origen: "general" } : null;
}
