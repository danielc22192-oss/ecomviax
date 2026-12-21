import { crearClienteServidor } from "@/lib/supabase/server";
import { Menu } from "../_componentes/Menu";
import { decidirMensaje } from "./actions";

export const dynamic = "force-dynamic";

const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" });
const ESTADOS: Record<string, string> = {
  pendiente_aprobacion: "Esperando aprobación", enviado: "Enviado (simulado)", fallido: "Falló", rechazado: "Rechazado", vencido: "Venció",
};

export default async function Mensajes({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: mensajes } = await supabase.from("mensajes")
    .select("id, canal, texto, estado, accion_id, creado_en, enviado_en, pedidos(id_externo)").order("creado_en", { ascending: false }).limit(50);

  return (
    <div className="app">
      <Menu activo="mensajes" />
      <main className="contenido">
        <div className="cabecera"><h1>Mensajes</h1><p className="suave">Cada mensaje necesita la aprobación de un propietario o administrador. <span className="aviso-simulado">Envío simulado: no sale nada a clientes</span></p></div>
        {ok && <p role="status">Mensaje propuesto. Falta que un propietario o administrador lo apruebe.</p>}
        {error && <p role="alert" className="error">No se pudo completar la acción. Revisa tu rol.</p>}
        {mensajes?.length ? mensajes.map((m) => {
          const pedido = Array.isArray(m.pedidos) ? m.pedidos[0] : m.pedidos;
          return (
            <section key={m.id} className="tarjeta">
              <strong>{pedido?.id_externo}</strong> <span className="suave">· {m.canal} · {fecha(m.creado_en)} · {ESTADOS[m.estado] ?? m.estado}</span>
              <p style={{ margin: ".25rem 0" }}>{m.texto}</p>
              {m.estado === "pendiente_aprobacion" && m.accion_id && (
                <div className="acciones">
                  <form action={decidirMensaje}><input type="hidden" name="accion" value={m.accion_id} /><input type="hidden" name="aprobar" value="true" /><button type="submit">Aprobar</button></form>
                  <form action={decidirMensaje}><input type="hidden" name="accion" value={m.accion_id} /><input type="hidden" name="aprobar" value="false" /><button type="submit" className="peligro">Rechazar</button></form>
                </div>
              )}
            </section>
          );
        }) : <p className="suave">Aún no hay mensajes. Propón uno desde un pedido en <a href="/pedidos">Pedidos</a>.</p>}
      </main>
    </div>
  );
}
