import { crearClienteServidor } from "@/lib/supabase/server";
import { Menu } from "../_componentes/Menu";
import { conectarSimulado, sincronizarAhora } from "./actions";
import { proponerMensaje } from "../mensajes/actions";
import { AvisoDatos } from "../_componentes/AvisoDatos";
import { Huella } from "../_componentes/Huella";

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

export default async function Pedidos({ searchParams }: { searchParams: Promise<{ estado?: string; error?: string; ok?: string; pagina?: string; q?: string }> }) {
  const { estado, error, ok, pagina, q: qCrudo } = await searchParams;
  const q = (qCrudo ?? "").replace(/[^\p{L}\p{N} .\-_@]/gu, " ").trim().slice(0, 60);   // sin comas ni paréntesis: no pueden alterar el filtro
  const url = (extra: Record<string, string>) => `/pedidos?${new URLSearchParams({ ...(estado ? { estado } : {}), ...(q ? { q } : {}), ...extra })}`;
  const POR_PAGINA = 50;
  const nPagina = Math.max(1, Number.parseInt(pagina ?? "1", 10) || 1);
  const supabase = await crearClienteServidor();
  // Todo con la sesión del usuario: la base (RLS) solo devuelve lo de su empresa. Esta pantalla solo LEE.
  const { data: conexion } = await supabase.from("conexiones").select("proveedor, modo, estado").eq("proveedor", "dropi").maybeSingle();
  const { data: dropiOauth } = await supabase.from("dropi_oauth").select("estado").maybeSingle();
  const dropiConectada = dropiOauth?.estado === "conectada";
  const { data: ultima } = await supabase.from("sincronizaciones")
    .select("estado, iniciada_en, leidos, creados, actualizados, error").order("iniciada_en", { ascending: false }).limit(1).maybeSingle();
  // Conteos exactos por estado (la lista completa pasa de 1.000 filas, el tope de una consulta normal).
  const conteos = await Promise.all(Object.keys(ESTADOS).map(async (k) =>
    [k, (await supabase.from("pedidos").select("id", { count: "exact", head: true }).eq("estado", k)).count ?? 0] as const));
  const conteo = new Map<string, number>(conteos);
  const total = conteos.reduce((a, [, n]) => a + n, 0);

  let consulta = supabase.from("pedidos")
    .select("id, id_externo, estado, estado_externo, transportadora, guia, total, moneda, cliente_nombre, cliente_ciudad, huella_entrega, huella_devolucion, creado_externo, actualizado_externo, pedido_historial(estado_externo, ocurrido_en)")
    .order("creado_externo", { ascending: false }).order("id_externo", { ascending: false })
    .range((nPagina - 1) * POR_PAGINA, nPagina * POR_PAGINA - 1);  // más reciente primero, como en Dropi
  if (estado && ESTADOS[estado]) consulta = consulta.eq("estado", estado);
  if (q) consulta = consulta.or(`id_externo.ilike.%${q}%,cliente_nombre.ilike.%${q}%,guia.ilike.%${q}%,cliente_ciudad.ilike.%${q}%`);
  const { data: pedidos } = await consulta;
  const { data: plantillas } = await supabase.from("plantillas_mensaje").select("id, nombre").eq("activa", true).order("nombre");

  return (
    <div className="app">
      <Menu activo="pedidos" />
      <main className="contenido">
        <div className="cabecera"><h1>Pedidos</h1>{conexion?.modo !== "real" && <p><AvisoDatos modo={conexion?.modo} /> <span className="suave">No se lee ningún pedido real.</span></p>}</div>
        {ok && MENSAJES[ok] && <p role="status">{MENSAJES[ok]}</p>}
        {error && <p role="alert" className="error">No se pudo completar la acción. Solo propietarios y administradores pueden hacerlo.</p>}

        {!conexion ? (
          <section className="tarjeta">
            <h2>Aún no hay pedidos</h2>
            {dropiConectada ? (
              <p className="suave">Dropi ya está conectada. Ve a <a href="/integraciones">Integraciones</a> y pulsa <b>Activar lectura real de pedidos</b>.</p>
            ) : (
              <>
                <p className="suave">Conecta Dropi en <a href="/integraciones">Integraciones</a> para leer tus pedidos reales. También puedes ver cómo se vería con datos ficticios.</p>
                <form action={conectarSimulado}><button type="submit" className="secundario">Activar conexión simulada</button></form>
              </>
            )}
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
              <form action={sincronizarAhora}><button type="submit" className="secundario">Sincronizar ahora</button></form>
            </section>

            <form method="get" action="/pedidos" role="search" className="buscar-pedidos">
              {estado && <input type="hidden" name="estado" value={estado} />}
              <input type="search" name="q" defaultValue={q} placeholder="Buscar por número, nombre, guía o ciudad" aria-label="Buscar pedidos" maxLength={60} />
              <button type="submit">Buscar</button>
              {q && <a href={estado ? `/pedidos?${new URLSearchParams({ estado })}` : "/pedidos"} className="enlace-mes">Quitar búsqueda</a>}
            </form>

            <nav aria-label="Filtrar por estado" className="filtros">
              <a href={q ? `/pedidos?${new URLSearchParams({ q })}` : "/pedidos"} aria-current={!estado ? "page" : undefined}>Todos ({total})</a>
              {Object.entries(ESTADOS).filter(([k]) => conteo.get(k)).map(([k, nombre]) => (
                <a key={k} href={`/pedidos?${new URLSearchParams({ estado: k, ...(q ? { q } : {}) })}`} aria-current={estado === k ? "page" : undefined}>{nombre} ({conteo.get(k)})</a>
              ))}
            </nav>

            {pedidos?.length ? (
              <div className="pedidos-lista" aria-label="Lista de pedidos">
                {pedidos.map((p) => (
                  <details key={p.id} className="pedido-tarjeta">
                    <summary>
                      <span className="pedido-num">{p.id_externo}</span>
                      <span className="pedido-nombre">{p.cliente_nombre}</span>
                      <span className={`pill pill-${p.estado}`}>{ESTADOS[p.estado] ?? p.estado}</span>
                    </summary>
                    <div className="pedido-huella">
                      <Huella entrega={p.huella_entrega} devolucion={p.huella_devolucion} />
                      <span><strong>Huella del cliente</strong>
                        <span className="suave">{p.huella_entrega == null || (!p.huella_entrega && !p.huella_devolucion) ? "Dropi aún no tiene datos" : `Entrega ${p.huella_entrega} % · Devolución ${p.huella_devolucion} %`}</span></span>
                    </div>
                    <dl className="pedido-datos">
                      <div><dt>Transportadora</dt><dd>{p.transportadora ?? "—"}</dd></div>
                      <div><dt>Total</dt><dd>{dinero(Number(p.total), p.moneda)}</dd></div>
                      <div><dt>Ciudad</dt><dd>{p.cliente_ciudad ?? "—"}</dd></div>
                      <div><dt>Fecha del pedido</dt><dd>{fecha(p.creado_externo)}</dd></div>
                      <div><dt>Último cambio</dt><dd>{fecha(p.actualizado_externo)}</dd></div>
                      {p.guia && <div><dt>Guía</dt><dd>{p.guia}</dd></div>}
                    </dl>
                    {(p.pedido_historial?.length ?? 0) > 0 && (
                      <ul className="suave pedido-rastreo" aria-label="Rastreo">
                        {[...(p.pedido_historial ?? [])].sort((a, b) => a.ocurrido_en.localeCompare(b.ocurrido_en))
                          .map((h) => <li key={h.ocurrido_en + h.estado_externo}>{fecha(h.ocurrido_en)} · {h.estado_externo}</li>)}
                      </ul>
                    )}
                    {plantillas?.length ? (
                      <form action={proponerMensaje} className="acciones">
                        <input type="hidden" name="pedido" value={p.id} />
                        <select name="plantilla" aria-label="Plantilla">{plantillas.map((pl) => <option key={pl.id} value={pl.id}>{pl.nombre}</option>)}</select>
                        <button type="submit" className="secundario">Proponer mensaje</button>
                      </form>
                    ) : null}
                  </details>
                ))}
              </div>
            ) : null}

            {pedidos?.length ? (
              <div className="tabla-caja tabla-pc" tabIndex={0} aria-label="Tabla de pedidos">
                <table>
                  <thead><tr><th>Pedido</th><th>Estado</th><th>Cliente</th><th>Transportadora</th><th className="num">Total</th><th>Fecha del pedido</th><th>Último cambio</th><th>Mensaje</th></tr></thead>
                  <tbody>
                    {pedidos.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <details><summary>{p.id_externo}</summary>
                            <ul className="suave">
                              {p.guia && <li>Guía: {p.guia}</li>}
                              {[...(p.pedido_historial ?? [])].sort((a, b) => a.ocurrido_en.localeCompare(b.ocurrido_en))
                                .map((h) => <li key={h.ocurrido_en + h.estado_externo}>{fecha(h.ocurrido_en)} · {h.estado_externo}</li>)}
                            </ul>
                          </details>
                        </td>
                        <td><span className={`pill pill-${p.estado}`}>{ESTADOS[p.estado] ?? p.estado}</span></td>
                        <td><div className="celda-huella"><Huella entrega={p.huella_entrega} devolucion={p.huella_devolucion} /><span>{p.cliente_nombre}<br /><span className="suave">{p.cliente_ciudad}</span></span></div></td>
                        <td>{p.transportadora ?? "—"}</td>
                        <td className="num">{dinero(Number(p.total), p.moneda)}</td>
                        <td>{fecha(p.creado_externo)}</td>
                        <td>{fecha(p.actualizado_externo)}</td>
                        <td>
                          {plantillas?.length ? (
                            <form action={proponerMensaje} className="acciones">
                              <input type="hidden" name="pedido" value={p.id} />
                              <select name="plantilla" aria-label="Plantilla">{plantillas.map((pl) => <option key={pl.id} value={pl.id}>{pl.nombre}</option>)}</select>
                              <button type="submit" className="secundario">Proponer</button>
                            </form>
                          ) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="suave">{q ? `No se encontraron pedidos con “${q}”.` : "No hay pedidos en este estado."}</p>}

            {(nPagina > 1 || (pedidos?.length ?? 0) === POR_PAGINA) && (
              <nav aria-label="Páginas" className="filtros">
                {nPagina > 1 && <a href={url({ pagina: String(nPagina - 1) })}>← Más recientes</a>}
                <span className="suave">Página {nPagina}</span>
                {(pedidos?.length ?? 0) === POR_PAGINA && <a href={url({ pagina: String(nPagina + 1) })}>Más antiguos →</a>}
              </nav>
            )}
          </>
        )}
      </main>
    </div>
  );
}
