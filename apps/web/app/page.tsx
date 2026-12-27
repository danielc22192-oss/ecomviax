import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { ventas, type Tarea } from "@/lib/atender";
import { periodoDe } from "@/lib/periodo";
import { nombreDeCorreo } from "@/lib/saludo";
import { diaBogota, sumaDiaria } from "@/lib/serie";
import { AvisoDatos } from "./_componentes/AvisoDatos";
import { CuadroShopify } from "./_componentes/CuadroShopify";
import { datosAtender } from "./_componentes/datosAtender";
import { Grafica } from "./_componentes/Grafica";
import { MapaOperacion, type PuntoMapa } from "./_componentes/MapaOperacion";
import { Menu } from "./_componentes/Menu";
import { datosLucidbot, todas } from "./_componentes/PanelLucidbot";
import { Nube } from "./_componentes/Nube";
import { Periodo } from "./_componentes/Periodo";
import { crearEmpresa } from "./empresa-actions";

export const dynamic = "force-dynamic";

type Pedido = { estado: string; total: string; creado_externo: string; cliente_ciudad: string | null; transportadora: string | null };

const pesos = (n: number) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(n);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const coma = (n: number) => n.toLocaleString("es-CO", { maximumFractionDigits: 1 });
const DIA = 86_400_000;
const ARO = 2 * Math.PI * 23;

const TAREAS: [Tarea, string, string, string][] = [
  ["responder", "Responder", "Clientes esperando respuesta", "M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"],
  ["resolver", "Resolver", "Pedidos con novedad", "M12 3 2 20h20zM12 10v4M12 17.5v.01"],
  ["avisar", "Avisar", "Por recoger en oficina", "M6 16V11a6 6 0 1112 0v5l1.5 2h-15zM10 20.5a2 2 0 004 0"],
];
// Estados de pedido agrupados para la barra y el flujo; el color dice el estado, el texto siempre lo acompaña.
const GRUPOS = [
  { t: "Entregados", e: ["entregado"], c: "#5F8CFF" },
  { t: "En camino", e: ["enviado", "en_transito", "en_reparto"], c: "#2F55C8" },
  { t: "Confirmados", e: ["confirmado", "en_preparacion"], c: "#73DFFF" },
  { t: "Pendientes", e: ["pendiente"], c: "#6B768C" },
  { t: "Novedad", e: ["novedad"], c: "#F2B45A" },
  { t: "Devueltos", e: ["devuelto"], c: "#FF5D6C" },
  { t: "Cancelados", e: ["cancelado"], c: "#3B4559" },
];
const PASOS: [string, string[]][] = [["Pendiente", ["pendiente"]], ["Confirmado", ["confirmado", "en_preparacion"]], ["Enviado", ["enviado", "en_transito"]], ["En reparto", ["en_reparto"]], ["Entregado", ["entregado"]]];
const NOMBRE_ESTADO: Record<string, string> = { pendiente: "pendiente", confirmado: "confirmado", en_preparacion: "en preparación", enviado: "enviado", en_transito: "en tránsito", en_reparto: "en reparto", entregado: "entregado", novedad: "con novedad", devuelto: "devuelto", cancelado: "cancelado" };
const NIVEL = { urgente: ["u", "Urgente"], revisar: ["r", "Revisar"], mejorar: ["m", "Mejorar"] } as const;

function hace(iso: string | null | undefined): string {
  if (!iso) return "";
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  return min < 1 ? "hace un momento" : min < 60 ? `hace ${min} min` : min < 1440 ? `hace ${Math.round(min / 60)} h` : `hace ${Math.round(min / 1440)} d`;
}
function saludo(): string {
  const h = new Date(Date.now() - 5 * 3600_000).getUTCHours();
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

function CrearEmpresa({ error }: { error: boolean }) {
  return (
    <section className="tarjeta" aria-label="Crear empresa">
      <h2>Crea tu empresa</h2>
      <p className="suave">Es el espacio donde vivirán tus pedidos, clientes y automatizaciones.</p>
      <form action={crearEmpresa} className="formulario">
        <label>Nombre de la empresa<input name="nombre" required minLength={2} maxLength={80} /></label>
        <button type="submit">Crear empresa</button>
      </form>
      {error && <p role="alert" className="error">No se pudo crear la empresa. Revisa el nombre.</p>}
    </section>
  );
}

export default async function Inicio({ searchParams }: { searchParams: Promise<{ error?: string; desde?: string; hasta?: string }> }) {
  const { error, desde, hasta } = await searchParams;
  const p = periodoDe(desde, hasta);
  const supabase = await crearClienteServidor();
  // Todo se consulta con la sesión del usuario: la base (RLS) solo devuelve lo de sus empresas.
  const [{ data: membresias }, { data: sesion }] = await Promise.all([supabase.from("miembros").select("rol").limit(1), supabase.auth.getUser()]);
  const nombre = nombreDeCorreo(sesion.user?.email);
  if (!membresias?.length) {
    return <div className="app"><Menu activo="inicio" /><main className="contenido"><div className="cabecera"><h1>Inicio</h1></div><CrearEmpresa error={Boolean(error)} /></main></div>;
  }
  const hoy = diaBogota(new Date().toISOString());
  const [{ data: conexion }, pedidos, atender, lucid, deHoy, enReparto, { data: autos }, { data: reglas }, { data: alertas }, { data: recientes }] = await Promise.all([
    supabase.from("conexiones").select("modo").eq("proveedor", "dropi").maybeSingle(),
    todas<Pedido>((a, b) => supabase.from("pedidos").select("estado, total, creado_externo, cliente_ciudad, transportadora")
      .gte("creado_externo", `${p.desde}T00:00:00-05:00`).lt("creado_externo", `${p.limiteSup}T00:00:00-05:00`).order("creado_externo").order("id").range(a, b)),
    datosAtender(), datosLucidbot(p.desde, p.limiteSup),
    supabase.from("pedidos").select("id", { count: "exact", head: true }).gte("creado_externo", `${hoy}T00:00:00-05:00`),
    supabase.from("pedidos").select("id", { count: "exact", head: true }).eq("estado", "en_reparto"),
    supabase.from("automatizaciones").select("id, nombre, activa").order("creada_en"),
    supabase.from("reglas").select("id, nombre, activa, horas").order("creada_en"),
    supabase.from("alertas").select("id, mensaje, severidad, creada_en").eq("estado", "abierta").order("creada_en", { ascending: false }).limit(3),
    supabase.from("pedidos").select("id, id_externo, estado, cliente_ciudad, transportadora, actualizado_externo").order("actualizado_externo", { ascending: false, nullsFirst: false }).limit(6),
  ]);

  const total = pedidos.length;
  const cuenta = (estados: string[]) => pedidos.filter((x) => estados.includes(x.estado)).length;
  const entregados = cuenta(["entregado"]), devueltos = cuenta(["devuelto"]), cancelados = cuenta(["cancelado"]);
  const confirmados = total - cuenta(["pendiente", "cancelado"]);
  const efectivas = entregados + devueltos ? pct(entregados, entregados + devueltos) : null;
  const atendidos = lucid.m.efectividad;
  const elegido = p.presets.find((x) => x.d === p.desde && x.h === p.hasta)?.t;
  const cuando = elegido === "Hoy" ? "de hoy" : elegido === "7 días" ? "de 7 días" : p.esMesActual ? "del mes" : "del periodo";
  const conLinea = Date.parse(p.hasta) - Date.parse(p.desde) <= 366 * DIA;   // más de un año no se dibuja día por día
  const serie = (ps: Pedido[], valor: (x: Pedido) => number) => conLinea ? sumaDiaria(ps.map((x) => ({ fecha: x.creado_externo, valor: valor(x) })), p.desde, p.hasta) : [];
  const deEstado = (e: string[]) => pedidos.filter((x) => e.includes(x.estado));
  const totalVentas = ventas(pedidos);

  const pendientes = TAREAS.filter(([k]) => atender[k].length > 0);
  const principal = pendientes[0]?.[0];
  const titulo = pendientes.length === 0 ? "Todo está al día." : pendientes.length === 1 ? "Hoy hay 1 cosa que requiere tu atención." : `Hoy hay ${pendientes.length} cosas que requieren tu atención.`;
  const grupos = GRUPOS.map((g) => ({ ...g, n: cuenta(g.e) })).filter((g) => g.n > 0);

  const trans = new Map<string, { n: number; ok: number }>();
  for (const x of pedidos) { if (!x.transportadora) continue; const t = trans.get(x.transportadora) ?? { n: 0, ok: 0 }; t.n++; if (x.estado === "entregado") t.ok++; trans.set(x.transportadora, t); }
  const transportadoras = [...trans].sort((a, b) => b[1].n - a[1].n).slice(0, 4);
  const ciudades = new Map<string, PuntoMapa>();
  for (const x of pedidos) {
    if (!x.cliente_ciudad) continue;
    const c = ciudades.get(x.cliente_ciudad) ?? { ciudad: x.cliente_ciudad, total: 0, problemas: 0 };
    c.total++; if (x.estado === "novedad" || x.estado === "devuelto") c.problemas++;
    ciudades.set(x.cliente_ciudad, c);
  }
  const avisos = [
    ...(alertas ?? []).map((a) => ({ k: `a${a.id}`, nivel: a.severidad === "alta" ? "urgente" : "revisar", titulo: a.mensaje as string, detalle: `Alerta automática · ${hace(a.creada_en)}`, href: "/alertas" })),
    ...lucid.consejos.map((c, i) => ({ k: `c${i}`, nivel: c.nivel, titulo: c.titulo, detalle: c.detalle, href: c.vista ? `/mensajes?v=${c.vista}` : "/mensajes" })),
  ].slice(0, 4) as { k: string; nivel: keyof typeof NIVEL; titulo: string; detalle: string; href: string }[];
  const encendidas = [...(autos ?? []), ...(reglas ?? [])].filter((x) => x.activa).length;

  const kpis = [
    { t: "Pedidos totales", v: total.toLocaleString("es-CO"), d: `${deHoy.count ?? 0} hoy`, s: serie(pedidos, () => 1) },
    { t: "Pedidos confirmados", v: confirmados.toLocaleString("es-CO"), d: total ? `${coma(pct(confirmados, total))} % del total` : "Sin pedidos", s: serie(pedidos.filter((x) => x.estado !== "pendiente" && x.estado !== "cancelado"), () => 1) },
    { t: "Tasa de devolución", v: `${coma(pct(devueltos, total))} %`, d: `${devueltos} devueltos`, s: serie(deEstado(["devuelto"]), () => 1), malo: devueltos > 0 },
    { t: "Tasa de cancelación", v: `${coma(pct(cancelados, total))} %`, d: `${cancelados} cancelados`, s: serie(deEstado(["cancelado"]), () => 1), malo: cancelados > 0 },
    { t: `Ventas ${cuando}`, v: pesos(totalVentas), d: entregados ? `${entregados} entregados` : "Sin entregas aún", s: serie(pedidos, (x) => ventas([x])) },
  ];

  return (
    <div className="app">
      <Menu activo="inicio" />
      <main className="contenido contenido-ancho">
        <section className="heroe" aria-label="Resumen de hoy" data-planeta>
          <h1 className="oculto">Dashboard</h1>
          <div className="heroe-arriba">
            <Nube saludo={`${saludo()}${nombre ? `, ${nombre}` : ""}`} titulo={titulo}>
              <p className="nube-detalle">{total ? `En el periodo llevas ${total} pedidos: ${entregados} entregados, ${devueltos} devueltos y ${cancelados} cancelados.` : "Aún no hay pedidos en este periodo."}</p>
            </Nube>
            <span className="estado"><span className="pulso" />{lucid.vinculo?.ultima_sincronizacion ? `En línea · LucidBot leído ${hace(lucid.vinculo.ultima_sincronizacion)}` : "Operación en línea"}</span>
            {conexion?.modo !== "real" && <AvisoDatos modo={conexion?.modo} />}
          </div>
          <div className="heroe-abajo">
            <div className="actividad">
              <span><b>{deHoy.count ?? 0}</b> pedidos hoy</span><span><b>{enReparto.count ?? 0}</b> en reparto ahora</span>
              <span><b>{atender.resolver.length}</b> novedades abiertas</span>{atendidos !== null && <span><b>{atendidos} %</b> clientes atendidos por el bot</span>}
            </div>
            <div className="acciones-heroe">
              {TAREAS.map(([k, boton, texto, d]) => {
                const n = atender[k].length;
                return (
                  <div key={k} className={k === principal ? "accion urge" : "accion"}>
                    <span className="accion-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg></span>
                    <span className="accion-t"><em>{n}</em><small>{n ? texto : "Al día"}</small></span>
                    {n > 0 ? <Link href={`/atender?t=${k}`} className={k === principal ? "boton" : "boton gris"}>{boton}</Link> : <span className="boton gris" aria-disabled="true">{boton}</span>}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section id="periodo" className="linea-periodo" aria-label="Periodo de las cifras"><span className="suave">Periodo de los indicadores</span><Periodo p={p} ruta="/" ancla="#periodo" /></section>

        <section className="panel kpis-orb aparece" style={{ ["--i" as string]: 5 }} aria-label="Indicadores operativos">
          {kpis.map((k, i) => (
            <div key={k.t} className="kpi-orb"><span>{k.t}</span><strong>{k.v}</strong><em className={k.malo ? "malo" : undefined}>{k.d}</em>
              <Grafica id={`k${i}`} color="#5F8CFF" texto={`${k.t} por día`} datos={k.s} /></div>
          ))}
          <div className="kpi-orb"><span>Rendimiento logístico</span>
            <div className="aro-orb">
              <svg viewBox="0 0 54 54" aria-hidden="true"><circle cx="27" cy="27" r="23" className="pista" />{efectivas !== null && <circle cx="27" cy="27" r="23" className="valor" strokeDasharray={`${(ARO * efectivas) / 100} ${ARO}`} transform="rotate(-90 27 27)" />}</svg>
              <strong>{efectivas === null ? "—" : `${coma(efectivas)} %`}</strong>
            </div>
            <em>entregados de los que ya cerraron</em>
          </div>
        </section>

        <div className="rejilla">
          <section className="panel c5" aria-labelledby="h-est">
            <h2 id="h-est">Estado de pedidos <small>{total} en el periodo</small></h2>
            {total ? (
              <>
                <div className="barra-seg" role="img" aria-label={grupos.map((g) => `${g.t} ${g.n}`).join(", ")}>
                  {grupos.map((g, i) => <i key={g.t} style={{ width: `${(g.n / total) * 100}%`, background: g.c, ["--i" as string]: i }} title={`${g.t}: ${g.n}`} />)}
                </div>
                <div className="estados">{grupos.map((g) => <div key={g.t}><i className="dot" style={{ background: g.c }} />{g.t}<b>{g.n}</b><small>{Math.round((g.n / total) * 100)} %</small></div>)}</div>
              </>
            ) : <p className="vacio">No hay pedidos en este periodo. Cambia las fechas arriba.</p>}
          </section>

          <section className="panel c7" aria-labelledby="h-com">
            <h2 id="h-com">Rendimiento comercial <small>Ventas por día</small></h2>
            <div className="cifra-g"><strong>{pesos(totalVentas)}</strong><span className="suave">{total ? `Ticket promedio ${pesos(Math.round(totalVentas / Math.max(1, total - cancelados)))}` : ""}</span></div>
            <div className="grafico-orb"><Grafica id="g-ventas" color="#9DBAFF" texto="Ventas por día" datos={serie(pedidos, (x) => ventas([x]))} /></div>
            <p className="suave pie-graf">{conLinea ? `Del ${p.desde} al ${p.hasta}, por fecha de compra.` : "Periodo de más de un año: elige uno más corto para ver la línea."}</p>
          </section>

          <section className="panel c7" aria-labelledby="h-log">
            <h2 id="h-log">Flujo logístico <small>Del pedido a la entrega</small></h2>
            <div className="flujo"><span className="viaje" />
              {PASOS.map(([t, e]) => <div key={t} className={t === "En reparto" ? "paso vivo" : "paso"}><div className="nodo">{cuenta(e)}</div><small>{t}</small></div>)}
            </div>
            {transportadoras.length > 0 && <>
              <div className="suave sub">Entregados por transportadora</div>
              <div className="filas">{transportadoras.map(([t, v], i) => (
                <div key={t} className="fila"><span>{t}</span><div className="pista"><i style={{ width: `${(v.ok / v.n) * 100}%`, ["--i" as string]: i }} /></div><b>{Math.round((v.ok / v.n) * 100)} % <small>{v.ok}/{v.n}</small></b></div>
              ))}</div>
            </>}
          </section>

          <section className="panel c5" aria-labelledby="h-ale">
            <h2 id="h-ale">{avisos.length > 0 && <span className="pulso rojo" />}Alertas operativas <small>{avisos.length ? `${avisos.length} para revisar` : "Sin alertas"}</small></h2>
            {avisos.length ? (
              <div className="lista">{avisos.map((a) => (
                <Link key={a.k} href={a.href} className="item"><span className={`ic ${NIVEL[a.nivel][0]}`} aria-hidden="true">!</span><span className="item-t"><b>{a.titulo}</b><small>{a.detalle}</small></span><span className={`nivel ${NIVEL[a.nivel][0]}`}>{NIVEL[a.nivel][1]}</span></Link>
              ))}</div>
            ) : <p className="vacio">Todo en orden. Cuando el bot o tus pedidos necesiten algo, aparece aquí.</p>}
          </section>

          <section className="panel c4" aria-label="Shopify y Dropi"><h2>Shopify contra Dropi <small>en el periodo</small></h2>
            <CuadroShopify desde={p.desde} limiteSup={p.limiteSup} pedidosDropi={total} /></section>

          <section className="panel c4 panel-mapa" aria-label="Mapa del periodo"><h2>Mapa del periodo</h2><MapaOperacion puntos={[...ciudades.values()]} /></section>

          <section className="panel c4" aria-labelledby="h-aut">
            <h2 id="h-aut">Automatizaciones activas <small>{encendidas} encendidas</small></h2>
            {[...(autos ?? []), ...(reglas ?? [])].length ? (
              <div className="lista">{[...(autos ?? []), ...(reglas ?? [])].slice(0, 4).map((a) => (
                <div key={a.id} className="item"><span className="item-t"><b>{a.nombre}</b><small>{"horas" in a ? `Regla de alerta · ${a.horas} h` : "Mensaje automático"}</small></span><span className={a.activa ? "estado-auto on" : "estado-auto"}>{a.activa ? "Encendida" : "Apagada"}</span></div>
              ))}</div>
            ) : <p className="vacio">Aún no tienes automatizaciones. Créalas en <Link href="/alertas">Automatizaciones</Link>; las que escriben a clientes siempre piden tu confirmación.</p>}
          </section>

          <section className="panel c12" aria-labelledby="h-act">
            <h2 id="h-act">Actividad reciente <small><Link href="/pedidos">Ver pedidos</Link></small></h2>
            {recientes?.length ? (
              <div className="lista dos">{recientes.map((r) => (
                <Link key={r.id} href="/pedidos" className="item"><span className="ic m" aria-hidden="true">●</span><span className="item-t"><b>Pedido {r.id_externo} {NOMBRE_ESTADO[r.estado] ?? r.estado}</b><small>{[r.transportadora, r.cliente_ciudad].filter(Boolean).join(" · ")}</small></span><time>{hace(r.actualizado_externo)}</time></Link>
              ))}</div>
            ) : <p className="vacio">Todavía no hay movimientos de pedidos.</p>}
          </section>
        </div>
      </main>
    </div>
  );
}
