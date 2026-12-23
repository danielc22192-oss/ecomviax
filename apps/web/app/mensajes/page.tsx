import { crearClienteServidor } from "@/lib/supabase/server";
import { Menu } from "../_componentes/Menu";
import Link from "next/link";
import { decidirMensaje } from "./actions";
import { PanelLucidbot, datosLucidbot } from "../_componentes/PanelLucidbot";
import { filasDe, type Grupo } from "@/lib/lucidbot";

export const dynamic = "force-dynamic";

const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" });
const ESTADOS: Record<string, string> = {
  pendiente_aprobacion: "Esperando aprobación", enviado: "Enviado (simulado)", fallido: "Falló", rechazado: "Rechazado", vencido: "Venció",
};

const PESTANAS = [["resumen", "Resumen"], ["alertas", "Alertas"], ["seguimiento", "En seguimiento"], ["tareas", "Tareas realizadas"], ["aprobaciones", "Aprobaciones"]] as const;
const TITULOS: Record<string, string> = { alertas: "Fallas del bot y casos que requieren atención", seguimiento: "Contactos sin respuesta (Inactividad 3)", tareas: "Tareas realizadas" };

export default async function Mensajes({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string; v?: string }> }) {
  const { error, ok, v } = await searchParams;
  const vista = PESTANAS.some(([id]) => id === v) ? v! : "resumen";
  const supabase = await crearClienteServidor();
  const lucid = vista === "aprobaciones" ? null : await datosLucidbot();
  const grupos: Grupo[] = vista === "alertas" ? ["fallas", "atencion"] : vista === "seguimiento" ? ["seguimiento"] : vista === "tareas" ? ["tareas"] : [];
  const filas = lucid ? grupos.flatMap((g) => filasDe(lucid.eventos, g)).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 100) : [];
  const { data: mensajes } = await supabase.from("mensajes")
    .select("id, canal, texto, estado, accion_id, creado_en, enviado_en, pedidos(id_externo)").order("creado_en", { ascending: false }).limit(50);

  return (
    <div className="app">
      <Menu activo="mensajes" />
      <main className="contenido">
        <div className="cabecera"><h1>Mensajes</h1></div>
        <nav className="pestanas" aria-label="Secciones de Mensajes">
          {PESTANAS.map(([id, t]) => <Link key={id} href={`/mensajes?v=${id}`} aria-current={vista === id ? "page" : undefined}>{t}</Link>)}
        </nav>
        {lucid && vista === "resumen" && (
          <section aria-label="Resumen de LucidBot">
            <h2>Cómo va LucidBot</h2>
            <PanelLucidbot d={lucid} />
            <p className="suave" style={{ marginTop: ".75rem" }}>Los botones para enviar flujos llegan en la siguiente etapa, con tu aprobación en cada envío. Ahora todo es solo lectura.</p>
          </section>
        )}
        {lucid && vista !== "resumen" && (
          <section aria-label={TITULOS[vista]}>
            <h2>{TITULOS[vista]}</h2>
            {!lucid.vinculado ? <p className="suave">Vincula LucidBot en <Link href="/integraciones">Integraciones</Link>.</p> : filas.length ? filas.map((f, i) => (
              <section key={i} className="tarjeta">
                <strong>{f.etiquetas.join(", ")}</strong> <span className="suave">· contacto {f.contacto} · {fecha(f.fecha)}</span>
              </section>
            )) : <p className="suave">Sin avisos en los últimos 30 días.</p>}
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
