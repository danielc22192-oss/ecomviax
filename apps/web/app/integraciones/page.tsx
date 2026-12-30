import type { ReactNode } from "react";
import { crearClienteServidor } from "@/lib/supabase/server";
import { Menu } from "../_componentes/Menu";
import { conectarConversaciones, desconectarConversaciones, vincularLucidbot } from "./lucidbot/actions";
import { ProbarLucidSales } from "./ProbarLucidSales";
import "./integraciones.css";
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
const LUCID: Record<string, string> = {
  permiso: "Solo el propietario o un administrador puede conectar LucidBot.",
  registro: "LucidBot no aceptó el registro de ECOMVIAX. Intenta de nuevo en unos minutos.",
  red: "No se pudo hablar con LucidBot. Intenta de nuevo.",
  denegado: "La autorización en LucidBot fue cancelada o rechazada.",
  estado: "El enlace de autorización venció o ya se usó. Vuelve a pulsar Conectar conversaciones.",
  canje: "LucidBot no entregó el permiso. Vuelve a intentarlo.",
  guardar: "LucidBot autorizó, pero ECOMVIAX no pudo guardar la conexión. Vuelve a pulsar Conectar conversaciones.",
  sin_lista: "LucidBot quedó autorizado, pero no respondió qué puede entregar. Vuelve a pulsar Conectar conversaciones.",
};
type Tono = "ok" | "espera" | "falla" | "no";
function Tarjeta({ id, logo, nombre, para, estado, tono, children }: { id: string; logo?: string; nombre: string; para: string; estado: string; tono: Tono; children: ReactNode }) {
  return (
    <section id={id} className="tarjeta integ-tarjeta">
      <header><span className="integ-logo">{logo ? <img src={`/logos/${logo}.png`} alt="" width={36} height={36} /> : <b aria-hidden="true">17</b>}</span>
        <div><h3>{nombre}</h3><span className="suave">{para}</span></div><span className={`integ-estado integ-${tono}`}>{estado}</span></header>
      {children}
    </section>
  );
}

const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" });

export default async function Integraciones({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; desconectado?: string; real?: string; lucid?: string }> }) {
  const { ok, error, desconectado, real, lucid } = await searchParams;
  const supabase = await crearClienteServidor();
  const { data: dropi } = await supabase.from("dropi_oauth").select("estado, alcance, conectada_en").maybeSingle();
  const conectada = dropi?.estado === "conectada";
  const { data: conexion } = await supabase.from("conexiones").select("modo").eq("proveedor", "dropi").maybeSingle();
  const lecturaReal = conexion?.modo === "real";

  const { data: vinculo } = await supabase.from("lucidbot_vinculo").select("estado, ultima_sincronizacion, ultimo_error, flujos, oportunidades, contactos, contactos_pendientes").maybeSingle();

  const { data: charlas } = await supabase.from("lucidbot_oauth").select("estado, mensajes_estado, mensajes_error, mensajes_en").maybeSingle();
  const conCharlas = charlas?.estado === "conectada";

  const { count: pedidosShopify } = await supabase.from("pedidos_shopify").select("id", { count: "exact", head: true });

  const pasos = [
    { id: "dropi", nombre: "Dropi", listo: conectada && lecturaReal },
    { id: "shopify", nombre: "Shopify", listo: !!pedidosShopify },
    { id: "lucidbot", nombre: "LucidBot", listo: vinculo?.estado === "ok" || conCharlas },
    { id: "rastreo", nombre: "Rastreo de guías", listo: !!process.env.RASTREO_17TRACK_KEY },
  ];

  return (
    <div className="app">
      <Menu activo="integraciones" />
      <main className="contenido">
        <div className="cabecera"><h1>Integraciones</h1><p>Conecta tus servicios. Nada se envía a clientes sin tu aprobación.</p></div>
        {ok && <p role="status">Dropi quedó conectada con permiso de solo lectura de pedidos.</p>}
        {real && <p role="status">Lectura real activada. En unos segundos aparecerán tus pedidos reales en Pedidos.</p>}
        {desconectado && <p role="status">Dropi fue desconectada y se borró el permiso guardado.</p>}
        {lucid === "ok" && <p role="status">LucidBot vinculado. La lectura tarda hasta 3 minutos; luego recarga la página.</p>}
        {lucid === "conversaciones" && <p role="status">LucidBot autorizó a ECOMVIAX. El permiso quedó guardado y cifrado.</p>}
        {lucid === "desconectado" && <p role="status">Se borró el permiso de conversaciones de LucidBot.</p>}
        {lucid && LUCID[lucid] && <p role="alert" className="error">{LUCID[lucid]}</p>}
        {error && <p role="alert" className="error">{MENSAJES[error] ?? "No se pudo completar la conexión."}</p>}

        <nav className="integ-pasos" aria-label="Progreso de la vinculación">
          <p><b>{pasos.filter((x) => x.listo).length} de {pasos.length}</b> servicios vinculados</p>
          <ol>{pasos.map((x) => <li key={x.id} className={x.listo ? "integ-ok" : "integ-no"}><a href={`#${x.id}`}>{x.listo ? "✓" : "○"} {x.nombre}</a></li>)}</ol>
        </nav>

        <h2>Tu operación: pedidos y ventas</h2>
        <div className="integ">
          <Tarjeta id="dropi" logo="dropi" nombre="Dropi" para="Pedidos, guías y logística" estado={conectada ? lecturaReal ? "Conectada" : "Falta activar la lectura" : "Sin conectar"} tono={conectada ? lecturaReal ? "ok" : "espera" : "no"}>
            <p>{lecturaReal ? "Lee tus pedidos cada 10 minutos." : conectada ? "El permiso está listo. Activa la lectura para traer tus pedidos." : "Inicias sesión en Dropi y das permiso para leer tus pedidos."}</p>
            <p className="suave">Permiso de solo lectura ({dropi?.alcance ?? "read:orders"}), guardado cifrado.{conectada && dropi?.conectada_en ? ` Desde ${fecha(dropi.conectada_en)}.` : ""}</p>
            <div className="integ-acciones">
              {!conectada && <form action={conectarDropi}><button type="submit">Conectar Dropi</button></form>}
              {conectada && !lecturaReal && <form action={activarLecturaReal}><button type="submit">Activar lectura real de pedidos</button></form>}
              {conectada && <form action={desconectarDropi}><button type="submit" className="peligro">Desconectar Dropi</button></form>}
            </div>
          </Tarjeta>
          <Tarjeta id="shopify" logo="shopify" nombre="Shopify" para="Tu tienda" estado={pedidosShopify ? "Conectada" : "Sin pedidos leídos"} tono={pedidosShopify ? "ok" : "espera"}>
            <p>{pedidosShopify ? `${pedidosShopify.toLocaleString("es-CO")} pedidos leídos y cruzados con Dropi.` : "Todavía no se ha leído ningún pedido."}</p>
          </Tarjeta>
        </div>

        <h2>Mensajes y confirmación</h2>
        <div className="integ">
          <Tarjeta id="lucidbot" logo="lucidbot" nombre="LucidBot" para="WhatsApp con tus clientes" estado={!vinculo ? "Sin vincular" : vinculo.estado === "ok" ? "Conectado" : vinculo.estado === "error" ? "Falló la última lectura" : "Esperando la primera lectura"} tono={!vinculo ? "no" : vinculo.estado === "ok" ? "ok" : vinculo.estado === "error" ? "falla" : "espera"}>
            {vinculo?.estado === "error" && <p className="error">{vinculo.ultimo_error}</p>}
            {vinculo && <dl className="integ-cifras"><div><dd>{vinculo.contactos}</dd><dt>contactos{vinculo.contactos_pendientes ? ` (${vinculo.contactos_pendientes} por leer)` : ""}</dt></div><div><dd>{vinculo.oportunidades}</dd><dt>en el CRM</dt></div><div><dd>{vinculo.flujos}</dd><dt>flujos</dt></div></dl>}
            <p className="suave">Lee cada 10 minutos el CRM, las etiquetas y la hora del último mensaje. El texto del último mensaje solo se lee de los clientes por confirmar. Nada se envía sin tu clic.{vinculo?.ultima_sincronizacion ? ` Última lectura: ${fecha(vinculo.ultima_sincronizacion)}.` : ""}</p>
            <div className="integ-acciones"><form action={vincularLucidbot}><button type="submit">{vinculo ? "Sincronizar ahora" : "Vincular LucidBot"}</button></form></div>
            <div className="integ-extra"><h4>Conversaciones</h4>
              <p className="suave">{conCharlas ? (charlas?.mensajes_estado === "ok" ? `Lee el texto de las conversaciones cada 10 minutos, solo para mostrarlo en Mensajes. Última lectura: ${fecha(charlas.mensajes_en!)}.` : charlas?.mensajes_estado === "error" ? "Falló la última lectura de conversaciones." : "Permiso listo. La primera lectura de conversaciones llega en los próximos 10 minutos.") : "Inicias sesión en LucidBot y autorizas a ECOMVIAX. El permiso de LucidBot es uno solo y lo cubre todo; ECOMVIAX lo usa únicamente para leer."}</p>
              {conCharlas && charlas?.mensajes_estado === "error" && <p className="error">{charlas.mensajes_error}</p>}
              <form action={conCharlas ? desconectarConversaciones : conectarConversaciones}><button type="submit" className={conCharlas ? "peligro" : undefined}>{conCharlas ? "Quitar permiso" : "Conectar conversaciones"}</button></form></div>
          </Tarjeta>
          <Tarjeta id="lucidsales" logo="lucidsales" nombre="Lucid Sales" para="Subida de pedidos y plantillas" estado={process.env.LUCIDSALES_API_KEY ? "Clave guardada" : "Falta la clave"} tono={process.env.LUCIDSALES_API_KEY ? "ok" : "espera"}>
            <p>Si un pedido se subió o falló al subir ya lo ves en Logística, porque LucidBot lo avisa.</p>
            <p className="suave">Su API oficial deja leer productos y cambiar pedidos. No deja leer pedidos ni enviar plantillas: eso se hace en su panel.</p>
            <div className="integ-acciones">{process.env.LUCIDSALES_API_KEY && <ProbarLucidSales />}<a href="https://panel.lucidsales.co/pedidos" target="_blank" rel="noopener noreferrer">Abrir Lucid Sales ↗</a></div>
          </Tarjeta>
        </div>

        <h2>Rastreo de guías</h2>
        <div className="integ">
          <Tarjeta id="rastreo" nombre="17TRACK" para="Seguimiento de las transportadoras" estado={process.env.RASTREO_17TRACK_KEY ? "Clave guardada" : "Falta la clave"} tono={process.env.RASTREO_17TRACK_KEY ? "ok" : "espera"}>
            <p>{process.env.RASTREO_17TRACK_KEY ? "El recorrido de cada guía se ve dentro de Novedades." : "Mientras tanto, Novedades abre la página de cada transportadora."}</p>
          </Tarjeta>
        </div>
      </main>
    </div>
  );
}
