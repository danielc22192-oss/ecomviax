import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { consejos, metricas, porPipeline, type Consejo, type Contacto, type Metricas, type Oportunidad, type ResumenPipeline } from "@/lib/lucidbot";

export interface DatosLucid {
  vinculo: { estado: string; ultima_sincronizacion: string | null; contactos: number; contactos_pendientes: number } | null;
  contactos: Contacto[]; m: Metricas; pipelines: ResumenPipeline[]; consejos: Consejo[];
}

/** Supabase entrega máximo 1000 filas por consulta: se leen todas las páginas. */
export async function todas<T>(pagina: (a: number, b: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await pagina(i, i + 999);
    if (error) throw new Error("no se pudieron leer los datos de LucidBot");
    out.push(...((data ?? []) as T[]));
    if ((data ?? []).length < 1000) return out;
  }
}

/** Contactos con actividad en el periodo (hora de Bogotá), con la sesión del usuario: RLS solo deja ver los de su empresa. */
export async function datosLucidbot(desde: string, limiteSup: string): Promise<DatosLucid> {
  const supabase = await crearClienteServidor();
  const [{ data: vinculo }, contactos, ops] = await Promise.all([
    supabase.from("lucidbot_vinculo").select("estado, ultima_sincronizacion, contactos, contactos_pendientes").maybeSingle(),
    todas<Contacto>((a, b) => supabase.from("lucidbot_contactos").select("id_externo, nombre, etiquetas, ultimo_enviado, ultima_interaccion, actividad_en")
      .gte("actividad_en", `${desde}T00:00:00-05:00`).lt("actividad_en", `${limiteSup}T00:00:00-05:00`)
      .order("actividad_en", { ascending: false }).order("id_externo").range(a, b)),
    todas<Oportunidad>((a, b) => supabase.from("lucidbot_oportunidades").select("pipeline, etapa, contacto_id").order("id_externo").range(a, b)),
  ]);
  const pipelines = porPipeline(ops, contactos);
  return { vinculo, contactos, m: metricas(contactos), pipelines, consejos: consejos(contactos, pipelines) };
}

export const Barra = ({ valor }: { valor: number | null }) => (
  <div className="barra-pct" role="img" aria-label={valor === null ? "sin datos" : `${valor} %`}><span style={{ width: `${valor ?? 0}%` }} /></div>
);
const pct = (v: number | null) => (v === null ? "—" : `${v} %`);

export function PanelLucidbot({ d }: { d: DatosLucid }) {
  const { m, vinculo } = d;
  if (!vinculo) return <p className="suave">LucidBot aún no está vinculado. Vincúlalo en <Link href="/integraciones">Integraciones</Link>.</p>;
  return (
    <>
      {vinculo.contactos === 0 && <p className="suave">Aún no se han leído contactos de LucidBot. Pulsa “Sincronizar ahora” en <Link href="/integraciones">Integraciones</Link>.</p>}
      {vinculo.contactos_pendientes > 0 && <p className="suave">Lectura en curso: faltan {vinculo.contactos_pendientes} contactos; los números cambiarán en unos minutos.</p>}
      <div className="kpis kpis-4">
        <div className="kpi kpi-brillo"><div className="etiqueta">Efectividad de mensajes</div><div className="valor valor-grad">{pct(m.efectividad)}</div>
          <Barra valor={m.efectividad} /><div className="detalle">{m.atendidos} atendidos de {m.contactos}</div></div>
        <div className={`kpi${m.sinRespuesta ? " kpi-malo" : ""}`}><div className="etiqueta">Sin respuesta</div><div className="valor">{m.sinRespuesta}</div><div className="detalle">el cliente escribió de último</div></div>
        <div className={`kpi${m.sinMensaje ? " kpi-malo" : ""}`}><div className="etiqueta">Sin ningún mensaje</div><div className="valor">{m.sinMensaje}</div><div className="detalle">nadie debe quedar así</div></div>
        <div className={`kpi${m.fallas ? " kpi-malo" : ""}`}><div className="etiqueta">Fallas del bot</div><div className="valor">{m.fallas}</div><div className="detalle">con etiqueta de error</div></div>
      </div>
    </>
  );
}
