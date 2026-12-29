import { crearClienteServidor } from "@/lib/supabase/server";
import { Menu } from "../_componentes/Menu";
import Link from "next/link";
import { decidirMensaje } from "./actions";
import { Barra, PanelLucidbot, datosLucidbot } from "../_componentes/PanelLucidbot";
import { Periodo } from "../_componentes/Periodo";
import { TEMAS } from "@/lib/atencion";
import { CentroMensajes, type Filtro } from "./CentroMensajes";
import { datosMensajes } from "./datos";
import { periodoDe } from "@/lib/periodo";

export const dynamic = "force-dynamic";

const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" });
const ESTADOS: Record<string, string> = {
  pendiente_aprobacion: "Esperando aprobación", enviado: "Enviado (simulado)", fallido: "Falló", rechazado: "Rechazado", vencido: "Venció",
};

const NIVELES = { urgente: "Urgente", revisar: "Revisar", mejorar: "Mejorar" } as const;
// Direcciones de antes que siguen funcionando: cada una abre el filtro equivalente.
const FILTROS: Record<string, Filtro> = { alertas: "responder", seguimiento: "inactivo", ...Object.fromEntries(Object.keys(TEMAS).map((t) => [t, t as Filtro])) };

export default async function Mensajes({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string; v?: string; desde?: string; hasta?: string }> }) {
  const { error, ok, v, desde, hasta } = await searchParams;
  const vista = v === "aprobaciones" || (!v && (error || ok)) ? "aprobaciones" : v === "resumen" || (!v && desde) ? "resumen" : "personas";
  const p = periodoDe(desde, hasta);
  const supabase = await crearClienteServidor();
  const lucid = vista === "resumen" ? await datosLucidbot(p.desde, p.limiteSup) : null;
  const centro = vista === "personas" ? await datosMensajes() : null;
  const { data: mensajes } = vista === "aprobaciones" ? await supabase.from("mensajes")
    .select("id, canal, texto, estado, accion_id, creado_en, enviado_en, pedidos(id_externo)").order("creado_en", { ascending: false }).limit(50) : { data: null };
  const vinculo = centro?.vinculo ?? lucid?.vinculo;

  return (
    <div className="app">
      <Menu activo="mensajes" />
      <main className="contenido">
        <div className="cabecera"><h1>{vista === "resumen" ? "Rendimiento y CRM" : vista === "aprobaciones" ? "Aprobaciones" : "Mensajes"}</h1>
          {vista !== "personas" && <p><Link href="/mensajes">Volver a Mensajes</Link></p>}</div>
        {vinculo?.estado === "error" && <p role="alert" className="error">La última lectura de LucidBot falló; estos datos pueden estar atrasados. Mira el detalle en <Link href="/integraciones">Integraciones</Link>.</p>}
        {centro && (centro.vinculo ? <CentroMensajes gente={centro.gente} plantillas={centro.plantillas} inicial={FILTROS[v ?? ""] ?? "todas"} pulso={centro.pulso} hasta={centro.hasta} leido={centro.vinculo.ultima_sincronizacion ? fecha(centro.vinculo.ultima_sincronizacion) : null} /> : <p className="suave">Vincula LucidBot en <Link href="/integraciones">Integraciones</Link>.</p>)}
        {lucid && <section aria-label="Periodo"><Periodo p={p} ruta="/mensajes" extra={{ v: vista }} /></section>}
        {lucid && vinculo?.ultima_sincronizacion && <p className="suave" style={{ marginTop: "1.2rem" }}>Datos leídos de LucidBot el {fecha(vinculo.ultima_sincronizacion)}.</p>}
        {lucid && (
          <>
            <section aria-label="Resumen de LucidBot">
              <PanelLucidbot d={lucid} />
              <p className="suave" style={{ marginTop: ".5rem" }}>Efectividad: de los contactos con actividad en el periodo, cuántos no tienen un mensaje del cliente esperando respuesta. Un “gracias” final también cuenta como pendiente. Solo incluye contactos que están en tu CRM de LucidBot.</p>
            </section>
            <section aria-label="Agente de mensajes">
              <h2>Agente de mensajes: qué hacer</h2>
              {lucid.consejos.length ? lucid.consejos.map((x) => (
                <div key={x.titulo} className="tarjeta">
                  <strong>{x.titulo}</strong> <span className="suave">· {NIVELES[x.nivel]}</span>
                  <p style={{ margin: ".25rem 0 0" }}>{x.detalle}{x.vista && <> <Link href={`/mensajes?v=${x.vista}`}>Ver personas</Link></>}</p>
                </div>
              )) : <p className="suave">{lucid.contactos.length ? "Nada pendiente en este periodo." : "Sin contactos en este periodo."}</p>}
            </section>
            {lucid.pipelines.length > 0 && (
              <section aria-label="CRM de LucidBot">
                <h2>Tu CRM por etapas</h2>
                {lucid.pipelines.map((x) => (
                  <div key={x.pipeline} className="tarjeta">
                    <strong>{x.pipeline}</strong> <span className="suave">· {x.total} oportunidades{x.efectividad !== null && ` · ${x.efectividad} % atendidos`}</span>
                    {x.etapas.map((e) => (
                      <div key={e.etapa} style={{ marginTop: ".5rem" }}>{e.etapa}: <b>{e.n}</b> <span className="suave">({Math.round((e.n / x.total) * 100)} %)</span><Barra valor={Math.round((e.n / x.total) * 100)} /></div>
                    ))}
                  </div>
                ))}
              </section>
            )}
          </>
        )}
        {vista === "aprobaciones" && <>
        <div className="cabecera"><p className="suave">Cada mensaje necesita la aprobación de un propietario o administrador. <span className="aviso-simulado">Envío simulado: no sale nada a clientes</span></p></div>
        {ok && <p role="status">Mensaje propuesto. Falta que un propietario o administrador lo apruebe.</p>}
        {error && <p role="alert" className="error">No se pudo completar la acción. Revisa tu rol.</p>}
        {mensajes?.length ? mensajes.map((m) => {
          const pedido = Array.isArray(m.pedidos) ? m.pedidos[0] : m.pedidos;
          return (
            <section key={m.id} className="tarjeta">
              <strong>{pedido?.id_externo}</strong> <span className="suave">· {m.canal} · {fecha(m.creado_en)} · {ESTADOS[m.estado] ?? m.estado}</span>
              <p style={{ margin: ".25rem 0" }}>{m.texto}</p>
              {m.estado === "pendiente_aprobacion" && m.accion_id && (
                <div className="acciones">
                  <form action={decidirMensaje}><input type="hidden" name="accion" value={m.accion_id} /><input type="hidden" name="aprobar" value="true" /><button type="submit">Aprobar</button></form>
                  <form action={decidirMensaje}><input type="hidden" name="accion" value={m.accion_id} /><input type="hidden" name="aprobar" value="false" /><button type="submit" className="peligro">Rechazar</button></form>
                </div>
              )}
            </section>
          );
        }) : <p className="suave">Aún no hay mensajes. Propón uno desde un pedido en <a href="/pedidos">Pedidos</a>.</p>}
        </>}
      </main>
    </div>
  );
}
