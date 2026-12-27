// Revisiones programadas de Logística (reglas fijas, sin IA). Hora de Colombia (UTC-5, sin horario de verano).
export const HORAS_REVISION = [9, 14, 17] as const;
const OFFSET_MS = 5 * 3_600_000;

/** Próxima revisión (9:00, 14:00 o 17:00 de Colombia) estrictamente posterior a `ahora`. */
export function proximaRevision(ahora: Date): Date {
  const col = new Date(ahora.getTime() - OFFSET_MS); // reloj de Colombia leído como UTC
  for (let d = 0; d < 2; d++) {
    for (const h of HORAS_REVISION) {
      const c = Date.UTC(col.getUTCFullYear(), col.getUTCMonth(), col.getUTCDate() + d, h, 0, 0);
      if (c > col.getTime()) return new Date(c + OFFSET_MS);
    }
  }
  throw new Error("proximaRevision: inalcanzable");
}

/** Causa probable de que un pedido de Shopify no esté en Dropi. */
export function causaFaltaEnDropi(i: { tieneTelefono: boolean; hayPedidoDropiMismoTelefono: boolean }): string {
  if (!i.tieneTelefono) return "Sin teléfono en Shopify: no se puede cruzar";
  if (i.hayPedidoDropiMismoTelefono) return "Hay un pedido en Dropi del mismo cliente, pero con otro total";
  return "Aún no se ha subido a Dropi";
}
