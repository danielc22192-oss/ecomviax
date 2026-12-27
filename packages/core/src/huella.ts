// Huella del comprador según Dropi (herramienta de solo lectura `get_customer_fingerprint_profile`).
// Dropi pide NO ramificar sobre el texto de las etiquetas (buyer_type, risk_label): se muestran tal cual.
// El color se decide solo con los dos porcentajes. Ambos en 0 = sin datos suficientes, nunca "mal comprador".

export interface HuellaCliente {
  tipo: string;
  riesgo: string;
  /** 0 a 100, sobre el total de órdenes de la ventana (las que siguen en tránsito no cuentan en ninguno de los dos). */
  entrega: number;
  devolucion: number;
}

/** Umbrales aprobados por el propietario (27-dic-2026). Se pueden cambiar aquí. */
export const UMBRAL_VERDE_ENTREGA = 80;
export const UMBRAL_ROJO_DEVOLUCION = 30;

export type ColorHuella = "verde" | "ambar" | "rojo" | "gris";

/** `null` = Dropi no encontró huella para ese teléfono. Lanza error si la respuesta no se entiende. */
export function parsearHuella(texto: string): HuellaCliente | null {
  if (/no se encontr/i.test(texto)) return null;
  const campos: Record<string, string> = {};
  for (const l of texto.split(/\r?\n/)) {
    const m = /^\s*([a-z_]+):\s*(.*?)\s*$/.exec(l);
    if (m) campos[m[1]!] = m[2]!;
  }
  const entrega = Number(campos.delivery_probability), devolucion = Number(campos.return_probability);
  if (!Number.isFinite(entrega) || !Number.isFinite(devolucion) || campos.delivery_probability === "" || campos.return_probability === "")
    throw new Error("Dropi devolvió una huella con un formato que no se pudo leer");
  return { tipo: campos.buyer_type ?? "", riesgo: campos.risk_label ?? "", entrega, devolucion };
}

export function colorHuella(entrega: number | null | undefined, devolucion: number | null | undefined): ColorHuella {
  if (entrega == null || devolucion == null) return "gris";
  if (entrega === 0 && devolucion === 0) return "gris";
  if (devolucion >= UMBRAL_ROJO_DEVOLUCION) return "rojo";
  if (entrega >= UMBRAL_VERDE_ENTREGA) return "verde";
  return "ambar";
}
