import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { TODAS, metricas, type EventoLb, type Metricas } from "@/lib/lucidbot";

export interface DatosLucid { vinculado: boolean; eventos: EventoLb[]; conocidas: string[]; m: Metricas }

/** Lee (solo lectura, con RLS) los avisos de los últimos 30 días y las etiquetas sincronizadas de LucidBot. */
export async function datosLucidbot(): Promise<DatosLucid> {
  const supabase = await crearClienteServidor();
  const { data: v } = await supabase.from("lucidbot_vinculo").select("company_id").maybeSingle();
  const desde = new Date(Date.now() - 30 * 864e5).toISOString();
  const { data: ev } = await supabase.from("lucidbot_eventos").select("recibido_en, contacto_id, payload")
    .gte("recibido_en", desde).order("recibido_en", { ascending: false }).limit(3000);
  const { data: cat } = await supabase.from("lucidbot_catalogo").select("nombre").eq("tipo", "etiqueta");
  const conocidas = [...new Set([...TODAS, ...(cat ?? []).map((c) => c.nombre as string)])];
  const eventos = (ev ?? []) as EventoLb[];
  return { vinculado: Boolean(v), eventos, conocidas, m: metricas(eventos, TODAS) };
}

const Barra = ({ valor, malo }: { valor: number | null; malo?: boolean }) => (
  <div className="barra-pct" role="img" aria-label={valor === null ? "sin datos" : `${valor}%`}>
    <span className={malo ? "malo" : undefined} style={{ width: `${valor ?? 0}%` }} />
  </div>
);
const Pct = ({ v }: { v: number | null }) => <>{v === null ? "—" : `${v}%`}</>;

export function PanelLucidbot({ d, enlace }: { d: DatosLucid; enlace?: boolean }) {
  const { m } = d;
  if (!d.vinculado) return <p className="suave">LucidBot aún no está vinculado. Vincúlalo en <Link href="/integraciones">Integraciones</Link>.</p>;
  return (
    <>
      {d.eventos.length === 0 && <p className="suave">Todavía no llegan avisos de LucidBot (últimos 30 días). Los porcentajes aparecerán cuando lleguen.</p>}
      <div className="kpis kpis-4">
        <div className="kpi kpi-brillo"><div className="etiqueta">Efectividad de mensajes</div><div className="valor valor-grad"><Pct v={m.efectividad} /></div>
          <Barra valor={m.efectividad} /><div className="detalle">Contactos sin falla del bot ni Inactividad 3</div></div>
        <div className="kpi"><div className="etiqueta">Novedades resueltas</div><div className="valor"><Pct v={m.pctNovedades} /></div>
          <Barra valor={m.pctNovedades} /><div className="detalle">{m.solucionadas} de {Math.max(m.novedades, m.solucionadas)}</div></div>
        <div className={`kpi${m.fallas ? " kpi-malo" : ""}`}><div className="etiqueta">Fallas del bot</div><div className="valor">{m.fallas}</div>
          <div className="detalle">contactos con error</div></div>
        <div className={`kpi${m.sinRespuesta ? " kpi-malo" : ""}`}><div className="etiqueta">Sin respuesta (Inactividad 3)</div><div className="valor">{m.sinRespuesta}</div>
          <div className="detalle">nadie debe quedar sin mensaje</div></div>
      </div>
      <p className="suave" style={{ margin: ".5rem 0 0" }}>
        Últimos 30 días · {m.contactos} contactos con avisos · Entrega: <b><Pct v={m.pctEntrega} /></b> ({m.entregados} entregados, {m.devueltos} devueltos)
        {enlace && <> · <Link href="/mensajes">Ver Mensajes</Link></>}
      </p>
    </>
  );
}
