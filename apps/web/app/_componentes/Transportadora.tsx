// Logos de las transportadoras que ya tenemos en /public/transportadoras (íconos de sus sitios oficiales).
// Las demás muestran un círculo con la inicial.
export const LOGOS: Record<string, string> = { COORDINADORA: "coordinadora", INTERRAPIDISIMO: "interrapidisimo", ENVIA: "envia" };

export function Transportadora({ nombre, porcentaje, pedidos, origen, oficina }: { nombre: string; porcentaje?: number; pedidos?: number; origen?: "ciudad" | "general"; oficina?: boolean }) {
  const t = oficina ? `${nombre}: el cliente pidió reclamar en oficina` : `${nombre}: ${porcentaje} % de entrega en ${pedidos} pedidos (${origen === "ciudad" ? "esta ciudad" : "todas las ciudades"})`;
  const logo = LOGOS[nombre.toUpperCase()];
  return (
    <span className="transp" title={t} aria-label={oficina ? t : `Recomendada: ${t}`}>
      {logo ? <img src={`/transportadoras/${logo}.png`} alt="" width={22} height={22} /> : <i aria-hidden="true">{nombre.charAt(0)}</i>}
      <span>{nombre.charAt(0) + nombre.slice(1).toLowerCase()}</span>
      {oficina ? <b className="transp-oficina">Oficina</b> : <b>{porcentaje}%</b>}
    </span>
  );
}
