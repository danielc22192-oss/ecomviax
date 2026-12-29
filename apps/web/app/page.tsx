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
import { SonidoInicio } from "./_componentes/SonidoInicio";
import { Periodo } from "./_componentes/Periodo";
import { casosPorCiudad } from "./_componentes/casosPorCiudad";
import { crearEmpresa } from "./empresa-actions";

export const dynamic = "force-dynamic";

type Pedido = { estado: string; total: string; creado_externo: string; cliente_ciudad: string | null; transportadora: string | null };

const pesos = (n: number) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(n);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const coma = (n: number) => n.toLocaleString("es-CO", { maximumFractionDigits: 1 });
const DIA = 86_400_000;

const TAREAS: [Tarea, string, string, string][] = [
  ["responder", "Responder", "Clientes esperando respuesta", "M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"],
  ["resolver", "Resolver", "Pedidos con novedad", "M12 3 2 20h20zM12 10v4M12 17.5v.01"],
  ["avisar", "Avisar", "Por recoger en oficina", "M6 16V11a6 6 0 1112 0v5l1.5 2h-15zM10 20.5a2 2 0 004 0"],
];
const PASOS: [string, string[]][] = [["Pendiente", ["pendiente"]], ["Confirmado", ["confirmado", "en_preparacion"]], ["Enviado", ["enviado", "en_transito"]], ["En reparto", ["en_reparto"]], ["Entregado", ["entregado"]]];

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
  const desdeS = `${p.desde}T00:00:00-05:00`, hastaS = `${p.limiteSup}T00:00:00-05:00`;
  const [{ data: conexion }, pedidos, atender, lucid, shopify, casosCiudad] = await Promise.all([
    supabase.from("conexiones").select("modo").eq("proveedor", "dropi").maybeSingle(),
    todas<Pedido>((a, b) => supabase.from("pedidos").select("estado, total, creado_externo, cliente_ciudad, transportadora")
      .gte("creado_externo", `${p.desde}T00:00:00-05:00`).lt("creado_externo", `${p.limiteSup}T00:00:00-05:00`).order("creado_externo").order("id").range(a, b)),
    datosAtender(), datosLucidbot(p.desde, p.limiteSup),
    // Antes esperaba en fila a las demás consultas; ahora corre al mismo tiempo.
    todas<{ total: string }>((a, b) => supabase.from("pedidos_shopify").select("total")
      .gte("creado_externo", desdeS).lt("creado_externo", hastaS).eq("cancelado", false).order("id").range(a, b)),
    casosPorCiudad(),
  ]);
  const vendidoShopify = shopify.reduce((a, x) => a + (Number(x.total) || 0), 0);
  // Vendido en Dropi = todo lo subido menos lo cancelado (los devueltos sí cuentan como vendidos).
  const vendidoDropi = pedidos.reduce((a, x) => (x.estado === "cancelado" ? a : a + (Number(x.total) || 0)), 0);

  const total = pedidos.length;
  const cuenta = (estados: string[]) => pedidos.filter((x) => estados.includes(x.estado)).length;
  const entregados = cuenta(["entregado"]), devueltos = cuenta(["devuelto"]), cancelados = cuenta(["cancelado"]);
  const conLinea = Date.parse(p.hasta) - Date.parse(p.desde) <= 366 * DIA;   // más de un año no se dibuja día por día
  const serie = (ps: Pedido[], valor: (x: Pedido) => number) => conLinea ? sumaDiaria(ps.map((x) => ({ fecha: x.creado_externo, valor: valor(x) })), p.desde, p.hasta) : [];
  const deEstado = (e: string[]) => pedidos.filter((x) => e.includes(x.estado));
  const totalVentas = ventas(pedidos);

  const pendientes = TAREAS.filter(([k]) => atender[k].length > 0);
  const principal = pendientes[0]?.[0];
  const titulo = pendientes.length === 0 ? "Todo está al día." : pendientes.length === 1 ? "Hoy hay 1 cosa que requiere tu atención." : `Hoy hay ${pendientes.length} cosas que requieren tu atención.`;

  const trans = new Map<string, { n: number; ok: number }>();
  for (const x of pedidos) { if (!x.transportadora) continue; const t = trans.get(x.transportadora) ?? { n: 0, ok: 0 }; t.n++; if (x.estado === "entregado") t.ok++; trans.set(x.transportadora, t); }
  const transportadoras = [...trans].sort((a, b) => b[1].n - a[1].n).slice(0, 4);
  const ciudades = new Map<string, PuntoMapa>();
  for (const x of pedidos) {
    if (!x.cliente_ciudad) continue;
    const c = ciudades.get(x.cliente_ciudad) ?? { ciudad: x.cliente_ciudad, total: 0, problemas: 0, entregados: 0, casos: 0 };
    c.total++; if (x.estado === "entregado") c.entregados = (c.entregados ?? 0) + 1; if (x.estado === "novedad" || x.estado === "devuelto") c.problemas++;
    c.casos = casosCiudad.get(x.cliente_ciudad) ?? 0;
    ciudades.set(x.cliente_ciudad, c);
  }
  const tasas = [
    { t: "Tasa de devolución", v: `${coma(pct(devueltos, total))} %`, d: `${devueltos} devueltos de ${total}`, s: serie(deEstado(["devuelto"]), () => 1), malo: devueltos > 0 },
    { t: "Tasa de cancelación", v: `${coma(pct(cancelados, total))} %`, d: `${cancelados} cancelados de ${total}`, s: serie(deEstado(["cancelado"]), () => 1), malo: cancelados > 0 },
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
            <SonidoInicio />
            <span className="estado"><span className="pulso" />{lucid.vinculo?.ultima_sincronizacion ? `En línea · LucidBot leído ${hace(lucid.vinculo.ultima_sincronizacion)}` : "Operación en línea"}</span>
            {conexion?.modo !== "real" && <AvisoDatos modo={conexion?.modo} />}
          </div>
        </section>

        <section id="periodo" className="linea-periodo" aria-label="Periodo de las cifras"><span className="suave">Periodo de los indicadores</span><Periodo p={p} ruta="/" ancla="#periodo" /></section>

        <section className="panel aparece" style={{ ["--i" as string]: 2 }} aria-labelledby="h-com">
          <h2 id="h-com">Rendimiento comercial <small>Ventas por día</small></h2>
          <div className="cifras-vendido">
            <div className="cifra-g"><span className="suave">Vendido en Shopify</span><strong>{pesos(vendidoShopify)}</strong><span className="suave">{shopify.length} pedidos</span></div>
            <div className="cifra-g"><span className="suave">Vendido en Dropi</span><strong>{pesos(vendidoDropi)}</strong><span className="suave">{total - cancelados} pedidos</span></div>
          </div>
          <p className="suave">{total ? `Efectivo (sin devueltos ni cancelados): ${pesos(totalVentas)} · Ticket promedio ${pesos(Math.round(vendidoDropi / Math.max(1, total - cancelados)))}` : ""}</p>
          <div className="grafico-orb"><Grafica id="g-ventas" color="var(--linea)" texto="Ventas por día" datos={serie(pedidos, (x) => ventas([x]))} /></div>
          <p className="suave pie-graf">{conLinea ? `Del ${p.desde} al ${p.hasta}, por fecha de compra.` : "Periodo de más de un año: elige uno más corto para ver la línea."}</p>
        </section>

        <section className="acciones-bloque aparece" style={{ ["--i" as string]: 3 }} aria-label="Lo que requiere tu atención">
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
        </section>

        <section className="panel kpis-orb kpis-dos aparece" style={{ ["--i" as string]: 4 }} aria-label="Cancelación y devolución">
          {tasas.map((k, i) => (
            <div key={k.t} className="kpi-orb"><span>{k.t}</span><strong>{k.v}</strong><em className={k.malo ? "malo" : undefined}>{k.d}</em>
              <Grafica id={`k${i}`} color="var(--linea-2)" texto={`${k.t} por día`} datos={k.s} /></div>
          ))}
        </section>

        <div className="rejilla">
          <section className="panel c5" aria-label="Shopify y Dropi"><h2>Shopify contra Dropi <small>en el periodo</small></h2>
            <CuadroShopify desde={p.desde} limiteSup={p.limiteSup} pedidosDropi={total} /></section>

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

          <section className="panel c12 panel-mapa-grande" aria-label="Mapa de Colombia"><h2>Mapa de Colombia <small>pedidos del periodo por ciudad</small></h2><MapaOperacion puntos={[...ciudades.values()]} grande /></section>
        </div>
      </main>
    </div>
  );
}
