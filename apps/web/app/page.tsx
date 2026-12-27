import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { ventas, type Tarea } from "@/lib/atender";
import { periodoDe } from "@/lib/periodo";
import { nombreDeCorreo } from "@/lib/saludo";
import { sumaDiaria } from "@/lib/serie";
import { AvisoDatos } from "./_componentes/AvisoDatos";
import { datosAtender } from "./_componentes/datosAtender";
import { Grafica } from "./_componentes/Grafica";
import { Menu } from "./_componentes/Menu";
import { datosLucidbot, todas } from "./_componentes/PanelLucidbot";
import { crearEmpresa } from "./empresa-actions";

export const dynamic = "force-dynamic";

const pesos = (n: number) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(n);
const ARO = 2 * Math.PI * 78;
const TAREAS: [Tarea, string, string, string][] = [
  ["responder", "cliente espera respuesta", "clientes esperan respuesta", "Responder"],
  ["resolver", "pedido con novedad", "pedidos con novedad", "Resolver"],
  ["avisar", "por recoger en oficina", "por recoger en oficina", "Avisar"],
];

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

export default async function Inicio({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const p = periodoDe();   // el mes en curso; para otros periodos está Resumen completo
  const supabase = await crearClienteServidor();
  // Todo se consulta con la sesión del usuario: la base (RLS) solo devuelve lo de sus empresas.
  const [{ data: membresias }, { data: sesion }] = await Promise.all([supabase.from("miembros").select("rol").limit(1), supabase.auth.getUser()]);
  const nombre = nombreDeCorreo(sesion.user?.email);
  if (!membresias?.length) {
    return <div className="app"><Menu activo="inicio" /><main className="contenido"><div className="cabecera"><h1>Inicio</h1></div><CrearEmpresa error={Boolean(error)} /></main></div>;
  }
  const [{ data: conexion }, pedidos, atender, lucid] = await Promise.all([
    supabase.from("conexiones").select("modo").eq("proveedor", "dropi").maybeSingle(),
    todas<{ estado: string; total: string; creado_externo: string }>((a, b) => supabase.from("pedidos").select("estado, total, creado_externo")
      .gte("creado_externo", `${p.desde}T00:00:00-05:00`).order("creado_externo").order("id").range(a, b)),
    datosAtender(), datosLucidbot(p.desde, p.limiteSup),
  ]);
  const entregados = pedidos.filter((x) => x.estado === "entregado"), atendidos = lucid.m.efectividad;
  const serie = (ps: typeof pedidos, valor: (x: (typeof pedidos)[number]) => number) => sumaDiaria(ps.map((x) => ({ fecha: x.creado_externo, valor: valor(x) })), p.desde, p.hoy);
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
          <section className="cuadro cuadro-aro" aria-label="Mensajes atendidos este mes">
            <div className="aro">
              <svg viewBox="0 0 180 180" aria-hidden="true">
                <circle cx="90" cy="90" r="78" />
                {!!atendidos && <circle className="aro-valor" cx="90" cy="90" r="78" strokeDasharray={`${(ARO * atendidos) / 100} ${ARO}`} transform="rotate(-90 90 90)" />}
              </svg>
              <strong>{atendidos === null ? "—" : `${atendidos} %`}</strong>
            </div>
            <span className="suave">mensajes atendidos</span>
          </section>
          <section className="cuadro cuadro-ventas"><span className="suave">Ventas del mes</span><b>{pesos(ventas(pedidos))}</b>
            <Grafica id="g-ventas" color="#2f7bff" texto="Ventas por día del mes" datos={serie(pedidos, (x) => ventas([x]))} /></section>
          <section className="cuadro"><span className="suave">Pedidos</span><b>{pedidos.length}</b>
            <Grafica id="g-pedidos" color="#8fb6ff" texto="Pedidos por día del mes" datos={serie(pedidos, () => 1)} /></section>
          <section className="cuadro"><span className="suave">Entregados</span><b>{pedidos.length ? `${Math.round((entregados.length / pedidos.length) * 100)} %` : "—"}</b>
            <Grafica id="g-entregados" color="#8fb6ff" texto="Pedidos entregados, por día de compra" datos={serie(entregados, () => 1)} /></section>
        </div>
      </main>
    </div>
  );
}
