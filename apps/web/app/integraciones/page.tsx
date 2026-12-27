import { crearClienteServidor } from "@/lib/supabase/server";
import { Menu } from "../_componentes/Menu";
import { vincularLucidbot } from "./lucidbot/actions";
import { activarLecturaReal, conectarDropi, desconectarDropi } from "./dropi/actions";

export const dynamic = "force-dynamic";

const MENSAJES: Record<string, string> = {
  registro: "Dropi no aceptó el registro de la app. Intenta de nuevo en unos minutos.",
  permiso: "Solo el propietario o un administrador puede conectar Dropi.",
  red: "No se pudo hablar con Dropi. Intenta de nuevo.",
  denegado: "La autorización en Dropi fue cancelada o rechazada.",
  estado: "El enlace de autorización venció o ya se usó. Vuelve a pulsar Conectar.",
  canje: "Dropi no entregó el permiso. Vuelve a intentarlo.",
  simulados: "Esta empresa tiene pedidos simulados. Bórralos antes de activar los datos reales para no mezclarlos.",
  sin_dropi: "Primero conecta Dropi.",
  sin_renovable: "Dropi no entregó un permiso renovable. Pídele a soporte de Dropi revisar la integración.",
};
const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" });

export default async function Integraciones({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; desconectado?: string; real?: string; lucid?: string }> }) {
  const { ok, error, desconectado, real, lucid } = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: dropi } = await supabase.from("dropi_oauth").select("estado, alcance, conectada_en").maybeSingle();
  const conectada = dropi?.estado === "conectada";
  const { data: conexion } = await supabase.from("conexiones").select("modo").eq("proveedor", "dropi").maybeSingle();
  const lecturaReal = conexion?.modo === "real";

  const { data: vinculo } = await supabase.from("lucidbot_vinculo").select("estado, ultima_sincronizacion, ultimo_error, etiquetas, flujos, campos, oportunidades, contactos, contactos_pendientes").maybeSingle();
  const { count: avisos } = await supabase.from("lucidbot_eventos").select("id", { count: "exact", head: true });
  const { data: ultimo } = await supabase.from("lucidbot_eventos").select("recibido_en").order("recibido_en", { ascending: false }).limit(1).maybeSingle();

  const { count: pedidosShopify } = await supabase.from("pedidos_shopify").select("id", { count: "exact", head: true });

  return (
    <div className="app">
      <Menu activo="integraciones" />
      <main className="contenido">
        <div className="cabecera"><h1>Integraciones</h1><p>Conecta tus servicios. Nada se envía a clientes sin tu aprobación.</p></div>
        {ok && <p role="status">Dropi quedó conectada con permiso de solo lectura de pedidos.</p>}
        {real && <p role="status">Lectura real activada. En unos segundos aparecerán tus pedidos reales en Pedidos.</p>}
        {desconectado && <p role="status">Dropi fue desconectada y se borró el permiso guardado.</p>}
        {lucid === "ok" && <p role="status">LucidBot vinculado. La lectura tarda hasta 3 minutos; luego recarga la página.</p>}
        {lucid === "permiso" && <p role="alert" className="error">Solo el propietario o un administrador puede vincular LucidBot.</p>}
        {error && <p role="alert" className="error">{MENSAJES[error] ?? "No se pudo completar la conexión."}</p>}

        <section className="tarjeta">
          <strong>Dropi</strong> <span className="suave">· Pedidos y logística</span>
          <p style={{ margin: ".5rem 0" }}>
            Estado: {conectada ? <b>Conectada</b> : "no conectada"}
            {conectada && dropi?.conectada_en ? <span className="suave"> · desde {fecha(dropi.conectada_en)}</span> : null}
          </p>
          <p className="suave" style={{ margin: ".25rem 0 .75rem" }}>
            Permiso: <b>solo lectura de pedidos</b> ({dropi?.alcance ?? "read:orders"}). Inicias sesión en Dropi, no compartes tu contraseña con ECOMVIAX, y el permiso se guarda cifrado.
          </p>
          {conectada && (
            <p style={{ margin: ".25rem 0 .75rem" }}>
              Pedidos reales: {lecturaReal ? <b>lectura activa (se actualiza cada 10 minutos)</b> : "aún no se leen"}
            </p>
          )}
          {conectada ? (
            <div style={{ display: "flex", gap: ".75rem", flexWrap: "wrap" }}>
              {!lecturaReal && <form action={activarLecturaReal}><button type="submit">Activar lectura real de pedidos</button></form>}
              <form action={desconectarDropi}><button type="submit" className="peligro">Desconectar Dropi</button></form>
            </div>
          ) : (
            <form action={conectarDropi}><button type="submit">Conectar Dropi</button></form>
          )}
        </section>

        {[{ nombre: "Shopify", detalle: "Tienda y pedidos" }].map((i) => (
          <section key={i.nombre} className="tarjeta">
            <strong>{i.nombre}</strong> <span className="suave">· {i.detalle}</span>
            <p style={{ margin: ".25rem 0 0" }}>Estado: {pedidosShopify ? <b>Lectura activa</b> : "sin pedidos leídos todavía"}</p>
          </section>
        ))}

        <section className="tarjeta">
          <strong>LucidBot</strong> <span className="suave">· Mensajería con clientes (WhatsApp)</span>
          <p style={{ margin: ".5rem 0" }}>
            Estado: {!vinculo ? "no vinculado" : vinculo.estado === "ok" ? <b>Vinculado y sincronizado</b> : vinculo.estado === "error" ? <b>Vinculado, con error en la última lectura</b> : <b>Vinculado, esperando la primera lectura</b>}
            {vinculo?.ultima_sincronizacion ? <span className="suave"> · última lectura {fecha(vinculo.ultima_sincronizacion)}</span> : null}
          </p>
          {vinculo?.estado === "error" && <p className="error" style={{ margin: ".25rem 0" }}>{vinculo.ultimo_error}</p>}
          <p className="suave" style={{ margin: ".25rem 0 .75rem" }}>
            Permiso: <b>solo lectura</b>. ECOMVIAX lee cada 10 minutos etiquetas, flujos, campos, el CRM y la hora del último mensaje de cada contacto; no lee el texto de los chats ni envía nada a tus clientes.
          </p>
          {vinculo && (
            <p style={{ margin: ".25rem 0 .75rem" }}>
              Etiquetas: <b>{vinculo.etiquetas}</b> · Flujos: <b>{vinculo.flujos}</b> · Campos: <b>{vinculo.campos}</b> · Oportunidades del CRM: <b>{vinculo.oportunidades}</b> · Contactos: <b>{vinculo.contactos}</b>{vinculo.contactos_pendientes ? ` (faltan ${vinculo.contactos_pendientes})` : ""} · Avisos recibidos: <b>{avisos ?? 0}</b>
              {ultimo?.recibido_en ? <span className="suave"> (último {fecha(ultimo.recibido_en)})</span> : null}
            </p>
          )}
          <form action={vincularLucidbot}><button type="submit">{vinculo ? "Sincronizar ahora" : "Vincular LucidBot"}</button></form>
        </section>
      </main>
    </div>
  );
}
