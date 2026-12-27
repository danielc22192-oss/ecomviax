import { colorHuella } from "@ecomviax/core";

/** Anillo de color con el porcentaje de entrega del comprador según Dropi. Gris = Dropi aún no tiene datos. */
export function Huella({ entrega, devolucion }: { entrega: number | null; devolucion: number | null }) {
  const c = colorHuella(entrega, devolucion);
  const sinDatos = c === "gris";
  const n = sinDatos ? 0 : (entrega ?? 0);
  const etiqueta = sinDatos ? "Sin datos de Dropi" : `Entrega ${entrega} %, devolución ${devolucion} %`;
  return (
    <span className={`huella huella-${c}`} role="img" aria-label={etiqueta} title={etiqueta}>
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15" className="huella-pista" />
        {n > 0 && <circle cx="18" cy="18" r="15" className="huella-arco" strokeDasharray={`${(n / 100) * 94.2} 94.2`} transform="rotate(-90 18 18)" />}
      </svg>
      <b>{sinDatos ? "–" : n}</b>
    </span>
  );
}
