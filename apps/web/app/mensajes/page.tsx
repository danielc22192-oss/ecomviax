import { crearClienteServidor } from "@/lib/supabase/server";
import { Menu } from "../_componentes/Menu";
import Link from "next/link";
import { decidirMensaje } from "./actions";
import { Barra, PanelLucidbot, datosLucidbot } from "../_componentes/PanelLucidbot";
import { Periodo } from "../_componentes/Periodo";
import { con, GRUPOS, situacion, type Contacto } from "@/lib/lucidbot";
import { periodoDe } from "@/lib/periodo";

export const dynamic = "force-dynamic";

const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" });
const ESTADOS: Record<string, string> = {
  pendiente_aprobacion: "Esperando aprobación", enviado: "Enviado (simulado)", fallido: "Falló", rechazado: "Rechazado", vencido: "Venció",
};

const PESTANAS = [["resumen", "Resumen"], ["alertas", "Alertas"], ["seguimiento", "En seguimiento"], ["tareas", "Tareas realizadas"], ["aprobaciones", "Aprobaciones"]] as const;
const TITULOS: Record<string, string> = { alertas: "Contactos que requieren atención", seguimiento: "Dejaron de contestar (Inactividad 1, 2 y 3)", tareas: "Tareas realizadas por el bot" };
const NIVELES = { urgente: "Urgente", revisar: "Revisar", mejorar: "Mejorar" } as const;
const MAX = 200;

/** Motivos por los que un contacto aparece en una pestaña; vacío = no aparece. */
function motivos(c: Contacto, vista: string): string[] {
  const suyas = (ts: readonly string[]) => c.etiquetas.filter((e) => ts.some((t) => con({ ...c, etiquetas: [e] }, [t])));
  if (vista === "seguimiento") return suyas(GRUPOS.seguimiento);
  if (vista === "tareas") return suyas(GRUPOS.tareas);
  const s = situacion(c), r: string[] = [];
  if (s === "sin_respuesta") r.push("Sin respuesta");
  if (s === "sin_mensaje") r.push("Sin ningún mensaje");
  r.push(...suyas(GRUPOS.fallas));
  if (con(c, ["Novedad"]) && !con(c, ["Novedad solucionada", "Entregado", "Devuelto"])) r.push("Novedad");
  if (con(c, ["Oficina"]) && !con(c, ["Entregado", "Devuelto"])) r.push("Oficina");
  return r;
}

export default async function Mensajes({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string; v?: string; desde?: string; hasta?: string }> }) {
  const { error, ok, v, desde, hasta } = await searchParams;
  const vista: string = PESTANAS.some(([id]) => id === v) ? v! : error || ok ? "aprobaciones" : "resumen";
  const p = periodoDe(desde, hasta);
  const enlace = (id: string) => `/mensajes?v=${id}&desde=${p.desde}&hasta=${p.hasta}`;
  const supabase = await crearClienteServidor();
  const lucid = vista === "aprobaciones" ? null : await datosLucidbot(p.desde, p.limiteSup);
  const filas = lucid && vista !== "resumen" ? lucid.contactos.map((c) => ({ c, m: motivos(c, vista) })).filter((f) => f.m.length) : [];
  const { data: mensajes } = await supabase.from("mensajes")
    .select("id, canal, texto, estado, accion_id, creado_en, enviado_en, pedidos(id_externo)").order("creado_en", { ascending: false }).limit(50);

  return (
    <div className="app">
      <Menu activo="mensajes" />
      <main className="contenido">
        <div className="cabecera"><h1>Mensajes</h1></div>
        <nav className="pestanas" aria-label="Secciones de Mensajes">
          {PESTANAS.map(([id, t]) => <Link key={id} href={enlace(id)} aria-current={vista === id ? "page" : undefined}>{t}</Link>)}
        </nav>
        {lucid && (
          <section aria-label="Periodo">
            <Periodo p={p} ruta="/mensajes" extra={{ v: vista }} />
            {lucid.vinculo?.estado === "error" && <p role="alert" className="error">La última lectura de LucidBot falló; estos datos pueden estar atrasados. Mira el detalle en <Link href="/integraciones">Integraciones</Link>.</p>}
            {lucid.vinculo?.ultima_sincronizacion && <p className="suave">Datos leídos de LucidBot el {fecha(lucid.vinculo.ultima_sincronizacion)}.</p>}
          </section>
        )}
        {lucid && vista === "resumen" && (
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
                  <p style={{ margin: ".25rem 0 0" }}>{x.detalle}{x.vista && <> <Link href={enlace(x.vista)}>Ver contactos</Link></>}</p>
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
        {lucid && vista !== "resumen" && (
          <section aria-label={TITULOS[vista]}>
            <h2>{TITULOS[vista]} <span className="suave">({filas.length})</span></h2>
            {!lucid.vinculo ? <p className="suave">Vincula LucidBot en <Link href="/integraciones">Integraciones</Link>.</p> : filas.length ? filas.slice(0, MAX).map(({ c, m }) => (
              <div key={c.id_externo} className="tarjeta">
                <strong>{c.nombre || `Contacto ${c.id_externo}`}</strong> <span className="suave">· {m.join(", ")}</span>
                <p className="suave" style={{ margin: ".25rem 0 0" }}>Cliente: {c.ultima_interaccion ? fecha(c.ultima_interaccion) : "sin escribir"} · Último enviado: {c.ultimo_enviado ? fecha(c.ultimo_enviado) : "ninguno"}</p>
              </div>
            )) : <p className="suave">Ningún contacto en este periodo.</p>}
            {filas.length > MAX && <p className="suave">Se muestran los {MAX} más recientes. Acorta el periodo para ver el resto.</p>}
          </section>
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
