import type { periodoDe } from "@/lib/periodo";

/** Selector de periodo compartido por Inicio y Mensajes. */
export function Periodo({ p, ruta, extra = {} }: { p: ReturnType<typeof periodoDe>; ruta: string; extra?: Record<string, string> }) {
  const url = (q: Record<string, string>) => { const s = new URLSearchParams({ ...extra, ...q }).toString(); return s ? `${ruta}?${s}` : ruta; };
  return (
    <>
      <div className="segmentos" role="group" aria-label="Periodos rápidos">
        {p.presets.map((x) => <a key={x.t} href={url({ desde: x.d, hasta: x.h })} aria-current={x.d === p.desde && x.h === p.hasta ? "true" : undefined}>{x.t}</a>)}
      </div>
      <form method="get" className="periodo">
        {Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <label>Desde<input type="date" name="desde" defaultValue={p.desde} max={p.hoy} /></label>
        <label>Hasta<input type="date" name="hasta" defaultValue={p.hasta} max={p.hoy} /></label>
        <button type="submit">Aplicar</button>
        {!p.esMesActual && <a href={url({})} className="enlace-mes">Volver al mes actual</a>}
      </form>
    </>
  );
}
