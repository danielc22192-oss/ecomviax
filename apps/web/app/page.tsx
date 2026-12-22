import { crearClienteServidor } from "@/lib/supabase/server";
import { AvisoDatos } from "./_componentes/AvisoDatos";
import { Menu } from "./_componentes/Menu";
import { ResumenShopify } from "./_componentes/ResumenShopify";
import { MapaOperacion, type PuntoMapa } from "./_componentes/MapaOperacion";
import { crearEmpresa } from "./empresa-actions";
import { cerrarSesion } from "./login/actions";

export const dynamic = "force-dynamic";

const ETIQUETAS: Record<string, string> = {
  pedidos: "Pedidos", mensajes: "Mensajes", ia: "Uso de IA", almacenamiento: "Almacenamiento", procesamiento: "Procesamiento",
};

export default async function Panel({ searchParams }: { searchParams: Promise<{ error?: string; desde?: string; hasta?: string }> }) {
  const { error, desde: desdeQ, hasta: hastaQ } = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: conexionDatos } = await supabase.from("conexiones").select("modo").eq("proveedor", "dropi").maybeSingle();
  const modoDatos = conexionDatos?.modo;
  // Periodo del tablero: por defecto el mes en curso (Bogotá, UTC-5); el corte reinicia cada mes. Las alertas NO dependen del periodo.
  const hoyBogota = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
  const esFecha = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
  let desde = esFecha(desdeQ) ? desdeQ! : hoyBogota.slice(0, 8) + "01";
  let hasta = esFecha(hastaQ) ? hastaQ! : hoyBogota;
  if (desde > hasta) [desde, hasta] = [hasta, desde];
  const limiteSup = new Date(Date.parse(hasta + "T00:00:00Z") + 86_400_000).toISOString().slice(0, 10);
  const dia = (n: number) => new Date(Date.parse(hoyBogota + "T00:00:00Z") - n * 86_400_000).toISOString().slice(0, 10);
  const presets = [
    { t: "Hoy", d: hoyBogota, h: hoyBogota }, { t: "7 días", d: dia(6), h: hoyBogota }, { t: "Este mes", d: hoyBogota.slice(0, 8) + "01", h: hoyBogota },
  ];
  const esMesActual = desde === hoyBogota.slice(0, 8) + "01" && hasta === hoyBogota;
  // Todo se consulta con la sesión del usuario: la base (RLS) solo devuelve lo de sus empresas.
  const { data: membresias } = await supabase.from("miembros").select("rol, empresas(id, nombre)");
  const periodo = new Date().toISOString().slice(0, 7) + "-01";
  const { data: uso } = await supabase.from("uso_empresa").select("empresa_id, metrica, cantidad").eq("periodo", periodo);
  const { data: auditoria } = await supabase
    .from("auditoria").select("id, empresa_id, accion, tabla, creada_en").order("creada_en", { ascending: false }).limit(10);

  const { data: resumen } = membresias?.length ? await supabase.rpc("resumen_operacion") : { data: null };
  const r = resumen as { pedidos_total: number; entregados: number; tasa_entrega: number | null; horas_promedio_entrega: number | null; valor_en_curso: number; alertas_abiertas: number; casos_abiertos: number; mensajes_pendientes: number } | null;

  const base = () => supabase.from("pedidos").select("id", { count: "exact", head: true }).gte("creado_externo", `${desde}T00:00:00-05:00`).lt("creado_externo", `${limiteSup}T00:00:00-05:00`);
  const conteo = async (estado?: string) => {
    if (!membresias?.length) return 0;
    const q = estado ? base().eq("estado", estado) : base();
    return (await q).count ?? 0;
  };
  const [pTotal, pEntregados, pCancelados, pDevueltos] = await Promise.all([conteo(), conteo("entregado"), conteo("cancelado"), conteo("devuelto")]);
  const pct = (n: number) => (pTotal ? `${Math.round((n / pTotal) * 1000) / 10} %` : "—");
  const { data: filas } = membresias?.length
    ? await supabase.from("pedidos").select("cliente_ciudad, estado").gte("creado_externo", `${desde}T00:00:00-05:00`).lt("creado_externo", `${limiteSup}T00:00:00-05:00`).limit(2000)
    : { data: null };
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
          <>
            <section aria-label="Periodo">
              <h2>Periodo <AvisoDatos modo={modoDatos} /></h2>
              <div className="segmentos" role="group" aria-label="Periodos rápidos">
                {presets.map((x) => <a key={x.t} href={`/?desde=${x.d}&hasta=${x.h}`} aria-current={x.d === desde && x.h === hasta ? "true" : undefined}>{x.t}</a>)}
              </div>
              <form method="get" className="periodo">
                <label>Desde<input type="date" name="desde" defaultValue={desde} max={hoyBogota} /></label>
                <label>Hasta<input type="date" name="hasta" defaultValue={hasta} max={hoyBogota} /></label>
                <button type="submit">Aplicar</button>
                {!esMesActual && <a href="/" className="enlace-mes">Volver al mes actual</a>}
              </form>
              <p className="suave nota-periodo">{esMesActual ? "Mes en curso: el corte se reinicia automáticamente cada mes." : "Rango personalizado."} Cuenta los pedidos creados entre {desde} y {hasta}.</p>
              <div className="kpis kpis-4">
                <div className="kpi kpi-brillo"><div className="valor">{pTotal}</div><div className="etiqueta">Pedidos del periodo</div></div>
                <div className="kpi"><div className="valor">{pEntregados}</div><div className="etiqueta">Entregados · {pct(pEntregados)}</div></div>
                <div className="kpi kpi-malo"><div className="valor">{pCancelados}</div><div className="etiqueta">Cancelados · {pct(pCancelados)}</div></div>
                <div className="kpi kpi-malo"><div className="valor">{pDevueltos}</div><div className="etiqueta">Devueltos · {pct(pDevueltos)}</div></div>
              </div>
            </section>
            <ResumenShopify desde={desde} limiteSup={limiteSup} pedidosDropi={pTotal} />
            <section aria-label="En movimiento">
              <h2>En movimiento ahora</h2>
              <p className="suave nota-periodo">No depende del periodo: es todo lo que está abierto en este momento.</p>
              <div className="kpis">
                <div className="kpi"><div className="valor">{r.alertas_abiertas}</div><div className="etiqueta">Alertas abiertas</div></div>
                <div className="kpi"><div className="valor">{r.casos_abiertos}</div><div className="etiqueta">Casos abiertos</div></div>
                <div className="kpi"><div className="valor">{r.mensajes_pendientes}</div><div className="etiqueta">Mensajes por aprobar</div></div>
                <div className="kpi"><div className="valor">{new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(Number(r.valor_en_curso))}</div><div className="etiqueta">Valor de pedidos en curso</div></div>
              </div>
            </section>
          </>
        )}
        {puntos.length > 0 && (
          <section aria-label="Mapa de la operación">
            <h2>Mapa del periodo <AvisoDatos modo={modoDatos} /></h2>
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
