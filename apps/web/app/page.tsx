import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { crearClienteServidor } from "@/lib/supabase/server";
import { ventas, type Tarea } from "@/lib/atender";
import { periodoDe } from "@/lib/periodo";
import { diaBogota } from "@/lib/serie";
import { AvisoDatos } from "./_componentes/AvisoDatos";
import { datosAtender } from "./_componentes/datosAtender";
import { Menu } from "./_componentes/Menu";
import { datosLucidbot, todas } from "./_componentes/PanelLucidbot";
import { crearEmpresa } from "./empresa-actions";

export const dynamic = "force-dynamic";

const DIA = 86_400_000;
const pesos = (n: number) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(n);
const icono = (d: string): ReactNode => (
  <em aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg></em>
);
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

export default async function Inicio({ searchParams }: { searchParams: Promise<{ error?: string; desde?: string; hasta?: string }> }) {
  const { error, desde: desdeQ, hasta: hastaQ } = await searchParams;
  const p = periodoDe(desdeQ, hastaQ);
  const supabase = await crearClienteServidor();
  // Todo se consulta con la sesión del usuario: la base (RLS) solo devuelve lo de sus empresas.
  const { data: membresias } = await supabase.from("miembros").select("rol").limit(1);
  if (!membresias?.length) {
    return <div className="app"><Menu activo="inicio" /><main className="contenido"><div className="cabecera"><h1>Inicio</h1></div><CrearEmpresa error={Boolean(error)} /></main></div>;
  }
  const semana = new Date(Date.parse(`${p.hoy}T00:00:00Z`) - 6 * DIA).toISOString().slice(0, 10);
  const pedidosDesde = (desde: string, hasta?: string) => todas<{ estado: string; total: string; creado_externo: string }>((a, b) => {
    const q = supabase.from("pedidos").select("estado, total, creado_externo").gte("creado_externo", `${desde}T00:00:00-05:00`);
    return (hasta ? q.lt("creado_externo", `${hasta}T00:00:00-05:00`) : q).order("creado_externo").order("id").range(a, b);
  });
  const [{ data: conexion }, pedidos, recientes, atender, lucid] = await Promise.all([
    supabase.from("conexiones").select("modo").eq("proveedor", "dropi").maybeSingle(),
    pedidosDesde(p.desde, p.limiteSup), pedidosDesde(semana), datosAtender(), datosLucidbot(p.desde, p.limiteSup),
  ]);
  const entregados = pedidos.filter((x) => x.estado === "entregado").length;
  const elegido = p.presets.find((x) => x.d === p.desde && x.h === p.hasta)?.t;
  const deCuando = elegido === "Hoy" ? "de hoy" : elegido === "7 días" ? "de 7 días" : p.esMesActual ? "del mes" : "del periodo";
  const dias = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(`${semana}T00:00:00Z`) + i * DIA).toISOString().slice(0, 10));
  const barras = dias.map((d) => ({ d, n: recientes.filter((x) => diaBogota(x.creado_externo) === d).length }));
  const max = Math.max(...barras.map((b) => b.n)), mejor = max ? barras.findLast((b) => b.n === max)?.d : undefined;

  return (
    <div className="app">
      <Menu activo="inicio" />
      <main className="contenido">
        <div className="cabecera cabecera-inicio">
          <h1>Inicio</h1>
          <nav className="segmentos" aria-label="Periodo">
            {p.presets.map((x) => <Link key={x.t} href={`/?desde=${x.d}&hasta=${x.h}`} aria-current={x.t === elegido ? "true" : undefined}>{x.t}</Link>)}
          </nav>
          {conexion?.modo !== "real" && <AvisoDatos modo={conexion?.modo} />}
        </div>
        <section className="cifras" aria-label="Cifras del periodo">
          <div className="cifra">{icono("M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8")}<div><span>Ventas {deCuando}</span><b>{pesos(ventas(pedidos))}</b><small>sin cancelados ni devueltos</small></div></div>
          <div className="cifra">{icono("M20 6L9 17l-5-5")}<div><span>Entregados</span><b>{pedidos.length ? `${Math.round((entregados / pedidos.length) * 100)} %` : "—"}</b><small>{entregados} de {pedidos.length} pedidos</small></div></div>
          <div className="cifra">{icono("M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z")}<div><span>Atendidos</span><b>{lucid.m.efectividad === null ? "—" : `${lucid.m.efectividad} %`}</b><small>{lucid.m.atendidos} de {lucid.m.contactos} clientes</small></div></div>
        </section>
        <div className="dos">
          <section className="tarjeta" aria-labelledby="t-atender">
            <h2 id="t-atender">Para atender hoy</h2>
            {TAREAS.map(([k, uno, varios, boton]) => {
              const n = atender[k].length;
              return <div key={k} className="tarea"><b>{n}</b><span>{n === 1 ? uno : varios}</span>{n > 0 ? <Link href={`/atender?t=${k}`} className="boton">{boton}</Link> : <small className="suave">Al día</small>}</div>;
            })}
          </section>
          <section className="tarjeta" aria-labelledby="t-dias">
            <h2 id="t-dias">Pedidos por día</h2>
            <div className="barras" role="img" aria-label={`Pedidos de los últimos 7 días: ${barras.map((b) => b.n).join(", ")}`}>
              {barras.map((b) => (
                <div key={b.d}><small>{b.n}</small><i className={b.d === mejor ? "mejor" : undefined} style={{ "--alto": max ? b.n / max : 0 } as CSSProperties} />
                  <span>{new Date(`${b.d}T12:00:00Z`).toLocaleDateString("es-CO", { weekday: "short", timeZone: "UTC" }).slice(0, 3)}</span></div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
