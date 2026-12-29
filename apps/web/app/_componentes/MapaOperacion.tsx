import { CIUDADES, DEPARTAMENTOS, MAPA_ALTO, MAPA_ANCHO } from "@/lib/colombia";

export type PuntoMapa = { ciudad: string; total: number; problemas: number; entregados?: number; casos?: number };

const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const ORIGEN = CIUDADES["bogota"]!;

/** Mapa de Colombia con puntos por ciudad: en azul las que operan con normalidad (más grandes según sus pedidos) y en rojo,
 *  más pequeños, las que tienen novedades o devoluciones. Una ruta sale del centro de operación a cada ciudad.
 *  Con `grande` ocupa el ancho del panel, con nombres de las ciudades principales y resumen al lado. */
export function MapaOperacion({ puntos, grande = false }: { puntos: PuntoMapa[]; grande?: boolean }) {
  const ubicados = puntos.flatMap((p) => { const xy = CIUDADES[norm(p.ciudad)]; return xy ? [{ ...p, xy }] : []; });
  const sinUbicar = puntos.length - ubicados.length;
  const malos = ubicados.filter((p) => p.problemas > 0);
  const buenos = ubicados.filter((p) => p.problemas === 0);
  const nombres = new Set([...ubicados].sort((a, b) => b.total - a.total).slice(0, grande ? 7 : 0).map((p) => p.ciudad));
  const pedidos = ubicados.reduce((s, p) => s + p.total, 0);
  const arco = (x: number, y: number) => { const mx = (ORIGEN[0] + x) / 2, my = (ORIGEN[1] + y) / 2, d = Math.hypot(x - ORIGEN[0], y - ORIGEN[1]); return `M${ORIGEN[0]} ${ORIGEN[1]} Q${mx} ${my - d * 0.18} ${x} ${y}`; };
  const svg = (
    <svg viewBox={`-30 -10 ${MAPA_ANCHO + 60} ${MAPA_ALTO + 20}`} role="img" aria-label={`Mapa de Colombia con ${buenos.length} ciudades operando y ${malos.length} con problemas de entrega`}>
      <defs>
        <radialGradient id="halo-azul"><stop offset="0" stopColor="#5f8cff" stopOpacity=".6" /><stop offset="1" stopColor="#5f8cff" stopOpacity="0" /></radialGradient>
        <radialGradient id="halo"><stop offset="0" stopColor="#ff5d5d" stopOpacity=".55" /><stop offset="1" stopColor="#ff5d5d" stopOpacity="0" /></radialGradient>
        <linearGradient id="relleno" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--linea)" stopOpacity=".16" /><stop offset="1" stopColor="#2f55c8" stopOpacity=".05" /></linearGradient>
        <pattern id="trama" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.1" fill="var(--linea)" fillOpacity=".34" /></pattern>
        <filter id="brillo" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="7" /></filter>
      </defs>
      <g className="mapa-brillo" filter="url(#brillo)">{DEPARTAMENTOS.map((d, i) => <path key={i} d={d} />)}</g>
      <g className="mapa-paises">{DEPARTAMENTOS.map((d, i) => <path key={i} d={d} />)}</g>
      <g className="mapa-trama">{DEPARTAMENTOS.map((d, i) => <path key={i} d={d} />)}</g>
      {buenos.map((p, i) => <path key={`r${p.ciudad}`} className="mapa-ruta" d={arco(p.xy[0], p.xy[1])} style={{ animationDelay: `${(i % 6) * -1.1}s` }} />)}
      {malos.map((p, i) => <line key={`l${p.ciudad}`} className="mapa-linea" x1={ORIGEN[0]} y1={ORIGEN[1]} x2={p.xy[0]} y2={p.xy[1]} pathLength={1} style={{ animationDelay: `${i * 1.3}s` }} />)}
      {buenos.sort((a, b) => b.total - a.total).slice(0, 12).map((p, i) => (
        <circle key={`c${p.ciudad}`} r="2.6" className="mapa-cometa" style={{ offsetPath: `path("${arco(p.xy[0], p.xy[1])}")`, animationDuration: `${9 + (i % 5) * 1.7}s`, animationDelay: `${i * -1.3}s` }} />
      ))}
      {ubicados.map((p) => {
        const azul = p.problemas === 0, r = azul ? Math.min(13, 6.5 + Math.sqrt(p.total) * 1.1) : 4;
        return (
          <g key={p.ciudad} transform={`translate(${p.xy[0]} ${p.xy[1]})`}>
            {azul ? (<><circle r={r * 3.4} fill="url(#halo-azul)" className="mapa-halo" /><circle r={r} className="punto-ok" /><circle r={r} className="onda onda-azul" /></>)
              : (<><circle r="26" fill="url(#halo)" className="mapa-halo" /><circle r={r} className="punto-malo" /><circle r={r} className="onda" /></>)}
            {(p.entregados ?? 0) > 0 && <path className="mapa-estrella" d="M10 -16 L12 -10 L18 -8 L12 -6 L10 0 L8 -6 L2 -8 L8 -10Z" style={{ animationDelay: `${(p.ciudad.length % 5) * -0.7}s` }} />}
            {(p.casos ?? 0) > 0 && <path className="mapa-grieta" d="M-3 -11 L1 -5 L-2 -2 L3 4 L0 8 L4 13" />}
            {nombres.has(p.ciudad) && <text x={r + 8} y="5" className="mapa-nombre">{p.ciudad}</text>}
            <title>{`${p.ciudad}: ${p.total} pedidos${p.entregados ? `, ${p.entregados} entregados` : ""}${p.problemas ? `, ${p.problemas} con problemas` : ""}${p.casos ? `, ${p.casos} caso(s) abierto(s)` : ""}`}</title>
          </g>
        );
      })}
    </svg>
  );
  const leyenda = (
    <figcaption>
      <span className="leyenda"><i className="punto-ok-l" /> Operando</span>
      <span className="leyenda"><i className="punto-malo-l" /> Problemas de entrega</span>
      <span className="leyenda"><i className="estrella-l" /> Entregas</span>
      <span className="leyenda"><i className="grieta-l" /> Caso abierto</span>
      {sinUbicar > 0 && <span className="suave"> · {sinUbicar} ciudad(es) sin ubicar</span>}
    </figcaption>
  );
  if (!grande) return <figure className="mapa">{svg}{leyenda}</figure>;
  return (
    <figure className="mapa mapa-grande">
      <div className="mapa-resumen">
        <div><b>{ubicados.length}</b><span>ciudades con pedidos</span></div>
        <div><b>{pedidos}</b><span>pedidos en el mapa</span></div>
        <div className={malos.length ? "malo" : undefined}><b>{malos.length}</b><span>{malos.length === 1 ? "ciudad con problemas" : "ciudades con problemas"}</span></div>
        {leyenda}
      </div>
      {svg}
    </figure>
  );
}
