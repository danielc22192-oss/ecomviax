import { colorHuella } from "@ecomviax/core";

const TEXTO = { verde: "Buena huella", ambar: "Huella media", rojo: "Mala huella", gris: "Sin datos" } as const;

/** Círculo de color con la huella del comprador según Dropi. Las etiquetas de Dropi se muestran tal cual, sin interpretarlas. */
export function Huella({ entrega, devolucion, tipo, riesgo }: { entrega: number | null; devolucion: number | null; tipo?: string | null; riesgo?: string | null }) {
  const c = colorHuella(entrega, devolucion);
  const detalle = entrega == null || devolucion == null ? "Dropi no tiene datos de este comprador todavía"
    : `Entrega ${entrega} % · Devolución ${devolucion} %${tipo ? ` · ${tipo}` : ""}${riesgo ? ` · ${riesgo}` : ""}`;
  return <span className={`huella huella-${c}`} title={detalle} aria-label={`${TEXTO[c]}. ${detalle}`}><i aria-hidden="true" />{TEXTO[c]}</span>;
}
