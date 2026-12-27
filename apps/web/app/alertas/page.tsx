import { crearClienteServidor } from "@/lib/supabase/server";
import { AvisoDatos } from "../_componentes/AvisoDatos";
import { Menu } from "../_componentes/Menu";
import { reconocer, cambiarRegla, cambiarAutomatizacion } from "./actions";

export const dynamic = "force-dynamic";

const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" });
const SEVERIDAD: Record<string, string> = { alta: "Alta", media: "Media", baja: "Baja" };
const TIPOS: Record<string, string> = { sin_movimiento: "Sin movimiento", novedad: "Novedad sin resolver", pendiente_antiguo: "Pendiente demasiado tiempo" };

export default async function Alertas({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: conexionDatos } = await supabase.from("conexiones").select("modo").eq("proveedor", "dropi").maybeSingle();
  const modoDatos = conexionDatos?.modo;
  const { data: alertas } = await supabase.from("alertas")
    .select("id, severidad, mensaje, estado, creada_en").neq("estado", "resuelta").order("creada_en", { ascending: false }).limit(100);
  const { data: reglas } = await supabase.from("reglas").select("id, tipo, nombre, horas, severidad, activa").order("tipo");

  const { data: automatizaciones } = await supabase.from("automatizaciones").select("id, nombre, regla_tipo, activa").order("regla_tipo");

  return (
    <div className="app">
      <Menu activo="automatizaciones" />
      <main className="contenido">
        <div className="cabecera"><h1>Alertas</h1><p className="suave">Reglas automáticas sobre los pedidos. No usan inteligencia artificial. <AvisoDatos modo={modoDatos} /></p></div>
        {error && <p role="alert" className="error">No se pudo completar la acción. Revisa tu rol.</p>}

        <h2>Abiertas</h2>
        {alertas?.length ? alertas.map((a) => (
          <section key={a.id} className="tarjeta">
            <strong>{SEVERIDAD[a.severidad] ?? a.severidad}</strong> · <span className="suave">{fecha(a.creada_en)} · {a.estado}</span>
            <p style={{ margin: ".25rem 0" }}>{a.mensaje}</p>
            {a.estado === "abierta" && <form action={reconocer}><input type="hidden" name="id" value={a.id} /><button type="submit" className="secundario">Reconocer</button></form>}
          </section>
        )) : <p className="suave">No hay alertas abiertas.</p>}

        <h2>Reglas</h2>
        {reglas?.length ? reglas.map((r) => (
          <section key={r.id} className="tarjeta">
            <strong>{r.nombre}</strong> <span className="suave">· {TIPOS[r.tipo] ?? r.tipo} · a las {r.horas} h · severidad {SEVERIDAD[r.severidad]} · {r.activa ? "activa" : "pausada"}</span>
            <form action={cambiarRegla} style={{ marginTop: ".5rem" }}>
              <input type="hidden" name="id" value={r.id} /><input type="hidden" name="activa" value={String(!r.activa)} />
              <button type="submit" className="secundario">{r.activa ? "Pausar" : "Activar"}</button>
            </form>
          </section>
        )) : <p className="suave">Las reglas se crean al activar la conexión de Dropi en Pedidos.</p>}

        <h2>Automatizaciones</h2>
        <p className="suave">Cuando una regla genera una alerta, la automatización solo <strong>propone</strong> un mensaje. Un propietario o administrador debe aprobarlo en Mensajes antes de que salga.</p>
        {automatizaciones?.length ? automatizaciones.map((x) => (
          <section key={x.id} className="tarjeta">
            <strong>{x.nombre}</strong> <span className="suave">· {TIPOS[x.regla_tipo] ?? x.regla_tipo} · {x.activa ? "encendida" : "apagada"}</span>
            <form action={cambiarAutomatizacion} style={{ marginTop: ".5rem" }}>
              <input type="hidden" name="id" value={x.id} /><input type="hidden" name="activa" value={String(!x.activa)} />
              <button type="submit" className="secundario">{x.activa ? "Apagar" : "Encender"}</button>
            </form>
          </section>
        )) : <p className="suave">Se crean al activar la conexión de Dropi en Pedidos.</p>}
      </main>
    </div>
  );
}
