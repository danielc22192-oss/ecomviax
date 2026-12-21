import { crearClienteServidor } from "@/lib/supabase/server";
import { Menu } from "../_componentes/Menu";
import { reconocer, cambiarRegla } from "./actions";

export const dynamic = "force-dynamic";

const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" });
const SEVERIDAD: Record<string, string> = { alta: "Alta", media: "Media", baja: "Baja" };
const TIPOS: Record<string, string> = { sin_movimiento: "Sin movimiento", novedad: "Novedad sin resolver", pendiente_antiguo: "Pendiente demasiado tiempo" };

export default async function Alertas({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: alertas } = await supabase.from("alertas")
    .select("id, severidad, mensaje, estado, creada_en").neq("estado", "resuelta").order("creada_en", { ascending: false }).limit(100);
  const { data: reglas } = await supabase.from("reglas").select("id, tipo, nombre, horas, severidad, activa").order("tipo");

  return (
    <div className="app">
      <Menu activo="alertas" />
      <main className="contenido">
        <h1>Alertas</h1>
        <p className="suave" role="note">Reglas automáticas sobre los pedidos (datos simulados por ahora). No usan inteligencia artificial.</p>
        {error && <p role="alert" className="error">No se pudo completar la acción. Revisa tu rol.</p>}

        <h2>Abiertas</h2>
        {alertas?.length ? alertas.map((a) => (
          <section key={a.id} className="tarjeta">
            <strong>{SEVERIDAD[a.severidad] ?? a.severidad}</strong> · <span className="suave">{fecha(a.creada_en)} · {a.estado}</span>
            <p style={{ margin: ".25rem 0" }}>{a.mensaje}</p>
            {a.estado === "abierta" && <form action={reconocer}><input type="hidden" name="id" value={a.id} /><button type="submit">Reconocer</button></form>}
          </section>
        )) : <p className="suave">No hay alertas abiertas.</p>}

        <h2>Reglas</h2>
        {reglas?.length ? reglas.map((r) => (
          <section key={r.id} className="tarjeta">
            <strong>{r.nombre}</strong> <span className="suave">· {TIPOS[r.tipo] ?? r.tipo} · a las {r.horas} h · severidad {SEVERIDAD[r.severidad]} · {r.activa ? "activa" : "pausada"}</span>
            <form action={cambiarRegla} style={{ marginTop: ".5rem" }}>
              <input type="hidden" name="id" value={r.id} /><input type="hidden" name="activa" value={String(!r.activa)} />
              <button type="submit">{r.activa ? "Pausar" : "Activar"}</button>
            </form>
          </section>
        )) : <p className="suave">Las reglas se crean al activar la conexión de Dropi en Pedidos.</p>}
      </main>
    </div>
  );
}
