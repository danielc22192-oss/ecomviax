import { crearClienteServidor } from "@/lib/supabase/server";
import { Menu } from "../_componentes/Menu";
import { abrirCaso, anotarCaso, cambiarEstadoCaso } from "./actions";

export const dynamic = "force-dynamic";

const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" });
const ESTADOS: Record<string, string> = { abierto: "Abierto", en_gestion: "En gestión", resuelto: "Resuelto", cerrado: "Cerrado" };
const TIPOS: Record<string, string> = { novedad: "Novedad", devolucion: "Devolución", retraso: "Retraso", otro: "Otro" };

export default async function Casos({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: casos } = await supabase.from("casos")
    .select("id, tipo, estado, titulo, creado_en, pedidos(id_externo), caso_notas(id, texto, creada_en)").order("actualizado_en", { ascending: false }).limit(50);
  const { data: pedidos } = await supabase.from("pedidos").select("id, id_externo, estado").order("actualizado_externo", { ascending: false }).limit(50);

  return (
    <div className="app">
      <Menu activo="casos" />
      <main className="contenido">
        <div className="cabecera"><h1>Casos</h1><p className="suave">Seguimiento de novedades, devoluciones y retrasos. Cada cambio queda auditado.</p></div>
        {error && <p role="alert" className="error">No se pudo completar la acción. Revisa tu rol.</p>}

        {pedidos?.length ? (
          <section className="tarjeta" aria-label="Abrir caso">
            <h2>Abrir un caso</h2>
            <form action={abrirCaso} className="formulario">
              <label>Pedido<select name="pedido">{pedidos.map((p) => <option key={p.id} value={p.id}>{p.id_externo} · {p.estado}</option>)}</select></label>
              <label>Tipo<select name="tipo">{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label>Título<input name="titulo" required minLength={3} maxLength={140} /></label>
              <button type="submit">Abrir caso</button>
            </form>
          </section>
        ) : <p className="suave">Primero activa la conexión simulada en <a href="/pedidos">Pedidos</a>.</p>}

        {casos?.map((c) => {
          const pedido = Array.isArray(c.pedidos) ? c.pedidos[0] : c.pedidos;
          return (
            <section key={c.id} className="tarjeta">
              <strong>{c.titulo}</strong> <span className="suave">· {pedido?.id_externo} · {TIPOS[c.tipo]} · {ESTADOS[c.estado]} · {fecha(c.creado_en)}</span>
              <ul>{[...(c.caso_notas ?? [])].sort((a, b) => a.creada_en.localeCompare(b.creada_en)).map((n) => <li key={n.id}>{fecha(n.creada_en)} · {n.texto}</li>)}</ul>
              <form action={anotarCaso} className="acciones">
                <input type="hidden" name="caso" value={c.id} />
                <input name="texto" required maxLength={2000} placeholder="Agregar una nota" aria-label="Nota" />
                <button type="submit" className="secundario">Anotar</button>
              </form>
              <form action={cambiarEstadoCaso} className="acciones" style={{ marginTop: ".5rem" }}>
                <input type="hidden" name="caso" value={c.id} />
                <select name="estado" defaultValue={c.estado} aria-label="Estado">{Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                <button type="submit" className="secundario">Cambiar estado</button>
              </form>
            </section>
          );
        })}
      </main>
    </div>
  );
}
