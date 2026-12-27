import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { ventas, type Tarea } from "@/lib/atender";
import { periodoDe } from "@/lib/periodo";
import { nombreDeCorreo } from "@/lib/saludo";
import { sumaDiaria } from "@/lib/serie";
import { AvisoDatos } from "./_componentes/AvisoDatos";
import { CuadroShopify } from "./_componentes/CuadroShopify";
import { datosAtender } from "./_componentes/datosAtender";
import { Grafica } from "./_componentes/Grafica";
import { MapaOperacion, type PuntoMapa } from "./_componentes/MapaOperacion";
import { Menu } from "./_componentes/Menu";
import { datosLucidbot, todas } from "./_componentes/PanelLucidbot";
import { Periodo } from "./_componentes/Periodo";
import { crearEmpresa } from "./empresa-actions";

export const dynamic = "force-dynamic";

const pesos = (n: number) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(n);
const DIA = 86_400_000;
const ARO = 2 * Math.PI * 78;
const TAREAS: [Tarea, string, string, string][] = [
  ["responder", "cliente espera respuesta", "clientes esperan respuesta", "Responder"],
  ["resolver", "pedido con novedad", "pedidos con novedad", "Resolver"],
  ["avisar", "por recoger en oficina", "por recoger en oficina", "Avisar"],
];

const ESTADOS = [
  ["entregado", "Entregados", "#4ade9b"],
  ["cancelado", "Cancelados", "#8893a6"],
  ["devuelto", "Devueltos", "#ff5470"],
] as const;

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
  const [{ data: conexion }, pedidos, atender, lucid] = await Promise.all([
    supabase.from("conexiones").select("modo").eq("proveedor", "dropi").maybeSingle(),
    todas<{ estado: string; total: string; creado_externo: string; cliente_ciudad: string | null }>((a, b) => supabase.from("pedidos").select("estado, total, creado_externo, cliente_ciudad")
      .gte("creado_externo", `${p.desde}T00:00:00-05:00`).lt("creado_externo", `${p.limiteSup}T00:00:00-05:00`).order("creado_externo").order("id").range(a, b)),
    datosAtender(), datosLucidbot(p.desde, p.limiteSup),
  ]);
  const atendidos = lucid.m.efectividad;
  const elegido = p.presets.find((x) => x.d === p.desde && x.h === p.hasta)?.t;
  const cuando = elegido === "Hoy" ? "de hoy" : elegido === "7 días" ? "de 7 días" : p.esMesActual ? "del mes" : "del periodo";
  const conLinea = Date.parse(p.hasta) - Date.parse(p.desde) <= 366 * DIA;   // más de un año no se dibuja día por día
  const serie = (ps: typeof pedidos, valor: (x: (typeof pedidos)[number]) => number) =>
    conLinea ? sumaDiaria(ps.map((x) => ({ fecha: x.creado_externo, valor: valor(x) })), p.desde, p.hasta) : [];
  const estados = ESTADOS.map(([estado, titulo, color]) => ({ estado, titulo, color, ps: pedidos.filter((x) => x.estado === estado) }));
  const ciudades = new Map<string, PuntoMapa>();
  for (const x of pedidos) {
    if (!x.cliente_ciudad) continue;
    const c = ciudades.get(x.cliente_ciudad) ?? { ciudad: x.cliente_ciudad, total: 0, problemas: 0 };
    c.total++; if (x.estado === "novedad" || x.estado === "devuelto") c.problemas++;
    ciudades.set(x.cliente_ciudad, c);
  }
  const principal = TAREAS.find(([k]) => atender[k].length > 0)?.[0];

  return (
    <div className="app">
      <Menu activo="inicio" />
      <main className="contenido">
        <div className="cabecera">
          <h1>{nombre ? `Hola, ${nombre}.` : "Hola."}<br />Esto es lo de hoy</h1>
          {conexion?.modo !== "real" && <AvisoDatos modo={conexion?.modo} />}
        </div>
        <div className="mosaico">
          <section className="cuadro cuadro-tareas" aria-label="Para atender hoy">
            {TAREAS.map(([k, uno, varios, boton]) => {
              const n = atender[k].length;
              return <div key={k} className="tarea"><b>{n}</b><span>{n === 1 ? uno : varios}</span>{n > 0 ? <Link href={`/atender?t=${k}`} className={k === principal ? "boton" : "boton gris"}>{boton}</Link> : <small className="suave">Al día</small>}</div>;
            })}
          </section>
          <section className="cuadro cuadro-aro" aria-label={`Mensajes atendidos ${cuando}`}>
            <div className="aro">
              <svg viewBox="0 0 180 180" aria-hidden="true">
                <circle cx="90" cy="90" r="78" />
                {!!atendidos && <circle className="aro-valor" cx="90" cy="90" r="78" strokeDasharray={`${(ARO * atendidos) / 100} ${ARO}`} transform="rotate(-90 90 90)" />}
              </svg>
              <strong>{atendidos === null ? "—" : `${atendidos} %`}</strong>
            </div>
            <span className="suave">mensajes atendidos {cuando}</span>
          </section>
        </div>
        <section id="periodo" className="linea-periodo" aria-label="Periodo de las cifras"><Periodo p={p} ruta="/" ancla="#periodo" /></section>
        <div className="numeros">
          <section className="cuadro"><span className="suave">Ventas {cuando}</span><b>{pesos(ventas(pedidos))}</b>
            <Grafica id="g-ventas" color="#2f7bff" texto="Ventas por día" datos={serie(pedidos, (x) => ventas([x]))} /></section>
          <section className="cuadro"><span className="suave">Pedidos</span><b>{pedidos.length}</b>
            <Grafica id="g-pedidos" color="#8fb6ff" texto="Pedidos por día" datos={serie(pedidos, () => 1)} /></section>
          {estados.map((e) => (
            <section key={e.estado} className="cuadro"><span className="suave">{e.titulo}</span>
              <b>{e.ps.length}{pedidos.length > 0 && <small>{Math.round((e.ps.length / pedidos.length) * 100)} %</small>}</b>
              <Grafica id={`g-${e.estado}`} color={e.color} texto={`${e.titulo}, por día de compra`} datos={serie(e.ps, () => 1)} /></section>
          ))}
        </div>
        <div className="mosaico">
          <CuadroShopify desde={p.desde} limiteSup={p.limiteSup} pedidosDropi={pedidos.length} />
          <section className="cuadro-mapa" aria-label="Mapa del periodo"><MapaOperacion puntos={[...ciudades.values()]} /></section>
        </div>
      </main>
    </div>
  );
}
