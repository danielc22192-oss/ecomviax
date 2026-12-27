import { CIUDADES, DEPARTAMENTOS, MAPA_ALTO, MAPA_ANCHO } from "@/lib/colombia";

export type PuntoMapa = { ciudad: string; total: number; problemas: number };

const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const ORIGEN = CIUDADES["bogota"]!;

/** Mapa de Colombia: puntos por ciudad con pedidos; en rojo las que tienen problemas de entrega,
 *  con una línea que se dibuja desde el centro de operación y se desvanece (efecto radar). */
export function MapaOperacion({ puntos }: { puntos: PuntoMapa[] }) {
  const ubicados = puntos.flatMap((p) => { const xy = CIUDADES[norm(p.ciudad)]; return xy ? [{ ...p, xy }] : []; });
  const sinUbicar = puntos.length - ubicados.length;
  const malos = ubicados.filter((p) => p.problemas > 0);
  return (
    <figure className="mapa">
      <svg viewBox={`0 0 ${MAPA_ANCHO} ${MAPA_ALTO}`} role="img" aria-label={`Mapa de Colombia con ${ubicados.length} ciudades activas y ${malos.length} con problemas de entrega`}>
        <defs>
          <radialGradient id="halo"><stop offset="0" stopColor="#ff5d5d" stopOpacity=".55" /><stop offset="1" stopColor="#ff5d5d" stopOpacity="0" /></radialGradient>
        </defs>
        <g className="mapa-paises">{DEPARTAMENTOS.map((d, i) => <path key={i} d={d} />)}</g>
        {malos.map((p, i) => (
          <line key={`l${p.ciudad}`} className="mapa-linea" x1={ORIGEN[0]} y1={ORIGEN[1]} x2={p.xy[0]} y2={p.xy[1]} pathLength={1} style={{ animationDelay: `${i * 1.3}s` }} />
        ))}
        {ubicados.map((p) => (
          <g key={p.ciudad} transform={`translate(${p.xy[0]} ${p.xy[1]})`}>
            {p.problemas > 0 ? (<><circle r="34" fill="url(#halo)" className="mapa-halo" /><circle r="6" className="punto-malo" /><circle r="6" className="onda" /></>) : <circle r="4.5" className="punto-ok" />}
            <title>{`${p.ciudad}: ${p.total} pedidos${p.problemas ? `, ${p.problemas} con problemas` : ""}`}</title>
          </g>
        ))}
      </svg>
      <figcaption>
        <span className="leyenda"><i className="punto-ok-l" /> Operando</span>
        <span className="leyenda"><i className="punto-malo-l" /> Problemas de entrega</span>
        {sinUbicar > 0 && <span className="suave"> · {sinUbicar} ciudad(es) sin ubicar</span>}
      </figcaption>
    </figure>
  );
}
