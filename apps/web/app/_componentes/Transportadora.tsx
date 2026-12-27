// Logos de las transportadoras que ya tenemos en /public/transportadoras (íconos de sus sitios oficiales).
// Las demás muestran un círculo con la inicial.
const LOGOS: Record<string, string> = { COORDINADORA: "coordinadora", INTERRAPIDISIMO: "interrapidisimo", ENVIA: "envia" };

export function Transportadora({ nombre, porcentaje, pedidos, origen }: { nombre: string; porcentaje: number; pedidos: number; origen: "ciudad" | "general" }) {
  const t = `${nombre}: ${porcentaje} % de entrega en ${pedidos} pedidos (${origen === "ciudad" ? "esta ciudad" : "todas las ciudades"})`;
  const logo = LOGOS[nombre.toUpperCase()];
  return (
    <span className="transp" title={t} aria-label={`Recomendada: ${t}`}>
      {logo ? <img src={`/transportadoras/${logo}.png`} alt="" width={22} height={22} /> : <i aria-hidden="true">{nombre.charAt(0)}</i>}
      <span>{nombre.charAt(0) + nombre.slice(1).toLowerCase()}</span>
      <b>{porcentaje}%</b>
    </span>
  );
}
