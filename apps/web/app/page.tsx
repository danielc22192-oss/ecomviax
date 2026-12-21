import { crearClienteServidor } from "@/lib/supabase/server";
import { cerrarSesion } from "./login/actions";

export const dynamic = "force-dynamic";

const ETIQUETAS: Record<string, string> = {
  pedidos: "Pedidos", mensajes: "Mensajes", ia: "Uso de IA", almacenamiento: "Almacenamiento", procesamiento: "Procesamiento",
};

export default async function Panel() {
  const supabase = await crearClienteServidor();
  // Todo se consulta con la sesión del usuario: la base (RLS) solo devuelve lo de sus empresas.
  const { data: membresias } = await supabase.from("miembros").select("rol, empresas(id, nombre)");
  const periodo = new Date().toISOString().slice(0, 7) + "-01";
  const { data: uso } = await supabase.from("uso_empresa").select("empresa_id, metrica, cantidad").eq("periodo", periodo);
  const { data: auditoria } = await supabase
    .from("auditoria").select("id, empresa_id, accion, tabla, creada_en").order("creada_en", { ascending: false }).limit(10);

  return (
    <main style={{ fontFamily: "system-ui", maxWidth: 800, margin: "2rem auto", padding: "0 1rem" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1>Panel ECOMVIAX</h1>
        <form action={cerrarSesion}><button type="submit">Cerrar sesión</button></form>
      </header>
      {!membresias?.length && <p>Todavía no perteneces a ninguna empresa.</p>}
      {membresias?.map((m) => {
        const empresa = Array.isArray(m.empresas) ? m.empresas[0] : m.empresas;
        if (!empresa) return null;
        const usoEmpresa = (uso ?? []).filter((u) => u.empresa_id === empresa.id);
        const eventos = (auditoria ?? []).filter((a) => a.empresa_id === empresa.id);
        return (
          <section key={empresa.id} aria-label={empresa.nombre}>
            <h2>{empresa.nombre} <small>({m.rol})</small></h2>
            <h3>Uso de este mes</h3>
            {usoEmpresa.length ? (
              <ul>{usoEmpresa.map((u) => <li key={u.metrica}>{ETIQUETAS[u.metrica] ?? u.metrica}: {u.cantidad}</li>)}</ul>
            ) : <p>Sin uso registrado todavía.</p>}
            {eventos.length > 0 && (
              <>
                <h3>Actividad reciente</h3>
                <ul>{eventos.map((a) => <li key={a.id}>{new Date(a.creada_en).toLocaleString("es-CO")} · {a.accion} en {a.tabla}</li>)}</ul>
              </>
            )}
          </section>
        );
      })}
    </main>
  );
}
