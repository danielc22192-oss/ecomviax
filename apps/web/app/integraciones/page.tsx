import { crearClienteServidor } from "@/lib/supabase/server";
import { Menu } from "../_componentes/Menu";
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

export default async function Integraciones({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; desconectado?: string; real?: string }> }) {
  const { ok, error, desconectado, real } = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: dropi } = await supabase.from("dropi_oauth").select("estado, alcance, conectada_en").maybeSingle();
  const conectada = dropi?.estado === "conectada";
  const { data: conexion } = await supabase.from("conexiones").select("modo").eq("proveedor", "dropi").maybeSingle();
  const lecturaReal = conexion?.modo === "real";

  return (
    <div className="app">
      <Menu activo="integraciones" />
      <main className="contenido">
        <div className="cabecera"><h1>Integraciones</h1><p>Conecta tus servicios. Nada se envía a clientes sin tu aprobación.</p></div>
        {ok && <p role="status">Dropi quedó conectada con permiso de solo lectura de pedidos.</p>}
        {real && <p role="status">Lectura real activada. En unos segundos aparecerán tus pedidos reales en Pedidos.</p>}
        {desconectado && <p role="status">Dropi fue desconectada y se borró el permiso guardado.</p>}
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

        {[{ nombre: "Shopify", detalle: "Tienda y pedidos" }, { nombre: "Lucid Bot (WhatsApp)", detalle: "Mensajería con clientes" }].map((i) => (
          <section key={i.nombre} className="tarjeta">
            <strong>{i.nombre}</strong> <span className="suave">· {i.detalle}</span>
            <p style={{ margin: ".25rem 0 0" }}>Estado: no conectada</p>
          </section>
        ))}
      </main>
    </div>
  );
}
