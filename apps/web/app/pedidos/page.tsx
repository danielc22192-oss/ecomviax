import { crearClienteServidor } from "@/lib/supabase/server";
import { Menu } from "../_componentes/Menu";
import { conectarSimulado, sincronizarAhora } from "./actions";
import { proponerMensaje } from "../mensajes/actions";

export const dynamic = "force-dynamic";

const ESTADOS: Record<string, string> = {
  pendiente: "Pendiente", confirmado: "Confirmado", en_preparacion: "En preparación", enviado: "Enviado",
  en_transito: "En tránsito", en_reparto: "En reparto", entregado: "Entregado", novedad: "Novedad",
  devuelto: "Devuelto", cancelado: "Cancelado",
};
const MENSAJES: Record<string, string> = {
  conectado: "Conexión simulada activada. En unos segundos aparecerán los pedidos de prueba.",
  sincronizando: "Sincronización pedida. Recarga la página en unos segundos.",
};
const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" });
const dinero = (n: number, moneda: string) => new Intl.NumberFormat("es-CO", { style: "currency", currency: moneda, maximumFractionDigits: 0 }).format(n);

export default async function Pedidos({ searchParams }: { searchParams: Promise<{ estado?: string; error?: string; ok?: string }> }) {
  const { estado, error, ok } = await searchParams;
  const supabase = await crearClienteServidor();
  // Todo con la sesión del usuario: la base (RLS) solo devuelve lo de su empresa. Esta pantalla solo LEE.
  const { data: conexion } = await supabase.from("conexiones").select("proveedor, modo, estado").eq("proveedor", "dropi").maybeSingle();
  const { data: ultima } = await supabase.from("sincronizaciones")
    .select("estado, iniciada_en, leidos, creados, actualizados, error").order("iniciada_en", { ascending: false }).limit(1).maybeSingle();
  const { data: todos } = await supabase.from("pedidos").select("estado");
  const conteo = new Map<string, number>();
  for (const p of todos ?? []) conteo.set(p.estado, (conteo.get(p.estado) ?? 0) + 1);

  let consulta = supabase.from("pedidos")
    .select("id, id_externo, estado, estado_externo, transportadora, guia, total, moneda, cliente_nombre, cliente_ciudad, actualizado_externo, pedido_historial(estado_externo, ocurrido_en)")
    .order("actualizado_externo", { ascending: false }).limit(50);
  if (estado && ESTADOS[estado]) consulta = consulta.eq("estado", estado);
  const { data: pedidos } = await consulta;
  const { data: plantillas } = await supabase.from("plantillas_mensaje").select("id, nombre").eq("activa", true).order("nombre");

  return (
    <div className="app">
      <Menu activo="pedidos" />
      <main className="contenido">
        <h1>Pedidos</h1>
        <p className="suave" role="note">Datos simulados de prueba. No se lee ningún pedido real.</p>
        {ok && MENSAJES[ok] && <p role="status">{MENSAJES[ok]}</p>}
        {error && <p role="alert" className="error">No se pudo completar la acción. Solo propietarios y administradores pueden hacerlo.</p>}

        {!conexion ? (
          <section className="tarjeta">
            <h2>Aún no hay pedidos</h2>
            <p className="suave">Activa la conexión simulada de Dropi para ver cómo se verán tus pedidos con datos ficticios.</p>
            <form action={conectarSimulado}><button type="submit">Activar conexión simulada</button></form>
          </section>
        ) : (
          <>
            <section className="tarjeta" aria-label="Sincronización">
              <strong>Dropi</strong> <span className="suave">· conexión {conexion.modo}</span>
              <p style={{ margin: ".25rem 0" }}>
                {ultima
                  ? `Última sincronización: ${fecha(ultima.iniciada_en)} · ${ultima.estado === "ok" ? `${ultima.leidos} leídos, ${ultima.creados} nuevos, ${ultima.actualizados} actualizados` : ultima.estado === "error" ? "con error, se reintenta sola" : "en curso"}`
                  : "Sin sincronizaciones todavía."}
              </p>
              <form action={sincronizarAhora}><button type="submit">Sincronizar ahora</button></form>
            </section>

            <nav aria-label="Filtrar por estado" style={{ display: "flex", flexWrap: "wrap", gap: ".5rem", margin: ".75rem 0" }}>
              <a href="/pedidos" aria-current={!estado ? "page" : undefined}>Todos ({todos?.length ?? 0})</a>
              {Object.entries(ESTADOS).filter(([k]) => conteo.get(k)).map(([k, nombre]) => (
                <a key={k} href={`/pedidos?estado=${k}`} aria-current={estado === k ? "page" : undefined}>{nombre} ({conteo.get(k)})</a>
              ))}
            </nav>

            {pedidos?.length ? (
              <div style={{ overflowX: "auto" }} tabIndex={0} aria-label="Tabla de pedidos">
                <table style={{ width: "100%", minWidth: 860, borderCollapse: "collapse" }}>
                  <thead><tr><th align="left">Pedido</th><th align="left">Estado</th><th align="left">Cliente</th><th align="left">Transportadora</th><th align="right">Total</th><th align="left">Actualizado</th><th align="left">Mensaje</th></tr></thead>
                  <tbody>
                    {pedidos.map((p) => (
                      <tr key={p.id} style={{ borderTop: "1px solid var(--borde)" }}>
                        <td>
                          <details><summary>{p.id_externo}</summary>
                            <ul className="suave">
                              {p.guia && <li>Guía: {p.guia}</li>}
                              {[...(p.pedido_historial ?? [])].sort((a, b) => a.ocurrido_en.localeCompare(b.ocurrido_en))
                                .map((h) => <li key={h.ocurrido_en + h.estado_externo}>{fecha(h.ocurrido_en)} · {h.estado_externo}</li>)}
                            </ul>
                          </details>
                        </td>
                        <td>{ESTADOS[p.estado] ?? p.estado}</td>
                        <td>{p.cliente_nombre}<br /><span className="suave">{p.cliente_ciudad}</span></td>
                        <td>{p.transportadora ?? "—"}</td>
                        <td align="right">{dinero(Number(p.total), p.moneda)}</td>
                        <td>{fecha(p.actualizado_externo)}</td>
                        <td>
                          {plantillas?.length ? (
                            <form action={proponerMensaje} style={{ display: "flex", gap: ".25rem" }}>
                              <input type="hidden" name="pedido" value={p.id} />
                              <select name="plantilla" aria-label="Plantilla">{plantillas.map((pl) => <option key={pl.id} value={pl.id}>{pl.nombre}</option>)}</select>
                              <button type="submit">Proponer</button>
                            </form>
                          ) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="suave">No hay pedidos en este estado.</p>}
          </>
        )}
      </main>
    </div>
  );
}
