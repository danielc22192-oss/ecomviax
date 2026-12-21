import { crearClienteServidor } from "@/lib/supabase/server";
import { Menu } from "./_componentes/Menu";
import { MapaOperacion, type PuntoMapa } from "./_componentes/MapaOperacion";
import { crearEmpresa } from "./empresa-actions";
import { cerrarSesion } from "./login/actions";

export const dynamic = "force-dynamic";

const ETIQUETAS: Record<string, string> = {
  pedidos: "Pedidos", mensajes: "Mensajes", ia: "Uso de IA", almacenamiento: "Almacenamiento", procesamiento: "Procesamiento",
};

export default async function Panel({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const supabase = await crearClienteServidor();
  // Todo se consulta con la sesión del usuario: la base (RLS) solo devuelve lo de sus empresas.
  const { data: membresias } = await supabase.from("miembros").select("rol, empresas(id, nombre)");
  const periodo = new Date().toISOString().slice(0, 7) + "-01";
  const { data: uso } = await supabase.from("uso_empresa").select("empresa_id, metrica, cantidad").eq("periodo", periodo);
  const { data: auditoria } = await supabase
    .from("auditoria").select("id, empresa_id, accion, tabla, creada_en").order("creada_en", { ascending: false }).limit(10);

  const { data: resumen } = membresias?.length ? await supabase.rpc("resumen_operacion") : { data: null };
  const r = resumen as { pedidos_total: number; entregados: number; tasa_entrega: number | null; horas_promedio_entrega: number | null; valor_en_curso: number; alertas_abiertas: number; casos_abiertos: number; mensajes_pendientes: number } | null;

  const { data: filas } = membresias?.length ? await supabase.from("pedidos").select("cliente_ciudad, estado").limit(1000) : { data: null };
  const porCiudad = new Map<string, PuntoMapa>();
  for (const f of filas ?? []) {
    const ciudad = (f.cliente_ciudad as string | null) ?? "";
    if (!ciudad) continue;
    const p = porCiudad.get(ciudad) ?? { ciudad, total: 0, problemas: 0 };
    p.total++; if (f.estado === "novedad" || f.estado === "devuelto") p.problemas++;
    porCiudad.set(ciudad, p);
  }
  const puntos = [...porCiudad.values()];

  return (
    <div className="app">
      <Menu activo="inicio" />
      <main className="contenido">
        <div className="cabecera"><h1>Inicio</h1><p>Vista general de tu operación.</p></div>
        {!membresias?.length && (
          <section className="tarjeta" aria-label="Crear empresa">
            <h2>Crea tu empresa</h2>
            <p className="suave">Es el espacio donde vivirán tus pedidos, clientes y automatizaciones.</p>
            <form action={crearEmpresa} className="formulario">
              <label>Nombre de la empresa<input name="nombre" required minLength={2} maxLength={80} /></label>
              <button type="submit">Crear empresa</button>
            </form>
            {error && <p role="alert" className="error">No se pudo crear la empresa. Revisa el nombre.</p>}
          </section>
        )}
        {r && (
          <section aria-label="Resumen de la operación">
            <h2>Resumen de la operación <span className="aviso-simulado">Datos simulados</span></h2>
            {r.pedidos_total === 0 ? <p className="suave">Aún no hay pedidos. Activa la conexión simulada en Pedidos.</p> : (
              <div className="kpis">
                <div className="kpi"><div className="valor">{r.pedidos_total}</div><div className="etiqueta">Pedidos ({r.entregados} entregados)</div></div>
                <div className="kpi"><div className="valor">{r.tasa_entrega === null ? "—" : `${r.tasa_entrega} %`}</div><div className="etiqueta">Tasa de entrega</div></div>
                <div className="kpi"><div className="valor">{r.horas_promedio_entrega === null ? "—" : `${r.horas_promedio_entrega} h`}</div><div className="etiqueta">Tiempo promedio de entrega</div></div>
                <div className="kpi"><div className="valor">{new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(Number(r.valor_en_curso))}</div><div className="etiqueta">Valor de pedidos en curso</div></div>
                <div className="kpi"><div className="valor">{r.alertas_abiertas}</div><div className="etiqueta">Alertas abiertas</div></div>
                <div className="kpi"><div className="valor">{r.casos_abiertos}</div><div className="etiqueta">Casos abiertos</div></div>
                <div className="kpi"><div className="valor">{r.mensajes_pendientes}</div><div className="etiqueta">Mensajes por aprobar</div></div>
              </div>
            )}
          </section>
        )}
        {puntos.length > 0 && (
          <section aria-label="Mapa de la operación">
            <h2>Mapa de la operación <span className="aviso-simulado">Datos simulados</span></h2>
            <MapaOperacion puntos={puntos} />
          </section>
        )}
        {membresias?.map((m) => {
          const empresa = Array.isArray(m.empresas) ? m.empresas[0] : m.empresas;
          if (!empresa) return null;
          const usoEmpresa = (uso ?? []).filter((u) => u.empresa_id === empresa.id);
          const eventos = (auditoria ?? []).filter((a) => a.empresa_id === empresa.id);
          return (
            <section key={empresa.id} className="tarjeta" aria-label={empresa.nombre}>
              <h2>{empresa.nombre} <small className="suave">({m.rol})</small></h2>
              <h3>Uso de este mes</h3>
              {usoEmpresa.length ? (
                <ul>{usoEmpresa.map((u) => <li key={u.metrica}>{ETIQUETAS[u.metrica] ?? u.metrica}: {u.cantidad}</li>)}</ul>
              ) : <p className="suave">Sin uso registrado todavía.</p>}
              {eventos.length > 0 && (
                <>
                  <h3>Actividad reciente</h3>
                  <ul>{eventos.map((a) => <li key={a.id}>{new Date(a.creada_en).toLocaleString("es-CO", { timeZone: "America/Bogota" })} · {a.accion} en {a.tabla}</li>)}</ul>
                </>
              )}
            </section>
          );
        })}
        <form action={cerrarSesion} className="solo-movil"><button type="submit" className="secundario">Cerrar sesión</button></form>
      </main>
    </div>
  );
}
