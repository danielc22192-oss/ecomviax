/** Insignia de transportadora: círculo con la inicial hasta tener los logos oficiales (Dropi solo entrega el nombre). */
export function Transportadora({ nombre, porcentaje, pedidos, origen }: { nombre: string; porcentaje: number; pedidos: number; origen: "ciudad" | "general" }) {
  const t = `${nombre}: ${porcentaje} % de entrega en ${pedidos} pedidos (${origen === "ciudad" ? "esta ciudad" : "todas las ciudades"})`;
  return (
    <span className="transp" title={t} aria-label={`Recomendada: ${t}`}>
      <i aria-hidden="true">{nombre.charAt(0)}</i>
      <span>{nombre.charAt(0) + nombre.slice(1).toLowerCase()}</span>
      <b>{porcentaje}%</b>
    </span>
  );
}
