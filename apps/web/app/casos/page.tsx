import { crearClienteServidor } from "@/lib/supabase/server";
import Link from "next/link";
import { Menu } from "../_componentes/Menu";
import { CopiarMensaje } from "../_componentes/CopiarMensaje";
import { Huella } from "../_componentes/Huella";
import { Transportadora } from "../_componentes/Transportadora";
import { clasificarSeguimiento, DEVUELTO_VIGENTE_H, instruccionClaude, ordenarSeguimiento, PREFIJO_MENSAJE_CAS, recomendarTransportadora, type EstadoPedido, type PedidoFinalizado } from "@ecomviax/core";
import { CIUDADES } from "@/lib/colombia";
import type { ItemMapa } from "./Seguimiento3D";
import { CentroResolucion, type Busqueda, type CasoFila } from "./CentroResolucion";
import { centro, type Veredicto } from "@/lib/confirmacion";
import { CentroConfirmacion, type PorConfirmar } from "./CentroConfirmacion";
import { contactosPorConfirmar } from "./datosConfirmacion";
import { abrirCaso, anotarCaso, cambiarEstadoCaso } from "./actions";

export const dynamic = "force-dynamic";

const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" });
const ESTADOS: Record<string, string> = { abierto: "Abierto", en_gestion: "En gestión", resuelto: "Resuelto", cerrado: "Cerrado" };
const TIPOS: Record<string, string> = { novedad: "Novedad", devolucion: "Devolución", retraso: "Retraso", otro: "Otro" };

// Etapa 1: solo estructura. Confirmación, Alertas y Recuperación se llenan en las etapas siguientes.
const PESTANAS = [["confirmacion", "Confirmación"], ["alertas", "Alertas"], ["seguimiento", "Seguimiento"], ["recuperacion", "Recuperación"]] as const;
const PROXIMAMENTE: Record<string, string> = {
  confirmacion: "Aquí verás cómo se confirman los pedidos: huella del cliente según Dropi, transportadora recomendada y dirección revisada.",
  alertas: "Aquí llegarán los avisos de las revisiones programadas: pedidos en reparto u oficina, pedidos que no subieron a Dropi y clientes sin respuesta.",
  recuperacion: "Aquí estará la estrategia para evitar cancelaciones y la lista de clientes que debes llamar.",
};

const RESUMEN: [string, Veredicto[]][] = [["confirmaron", ["confirmado"]], ["respondieron sin confirmar", ["respondio"]], ["sin responder", ["sin_respuesta"]], ["sin plantilla", ["sin_plantilla"]], ["con falla", ["falla"]], ["no interesados", ["rechazado"]], ["sin datos en LucidBot", ["sin_datos"]]];

export default async function Casos({ searchParams }: { searchParams: Promise<{ error?: string; v?: string; q?: string }> }) {
  const { error, v, q } = await searchParams;
  const vista: string = PESTANAS.some(([id]) => id === v) ? v! : "seguimiento";
  if (vista === "alertas") {
    const supabase = await crearClienteServidor();
    const { data: avisos } = await supabase.from("avisos_logistica").select("id, tipo, pedido_id, shopify_id, detalle, llamar, creado_en")
      .eq("estado", "abierto").order("llamar", { ascending: false }).order("creado_en", { ascending: false }).limit(300);
    const idsP = [...new Set((avisos ?? []).map((a) => a.pedido_id).filter(Boolean))] as string[];
    const idsS = [...new Set((avisos ?? []).map((a) => a.shopify_id).filter(Boolean))] as string[];
    const { data: pedidosA } = idsP.length ? await supabase.from("pedidos").select("id, id_externo, cliente_nombre, cliente_ciudad, huella_entrega, huella_devolucion").in("id", idsP) : { data: [] };
    const { data: shopifyA } = idsS.length ? await supabase.from("pedidos_shopify").select("id, numero, cliente_nombre").in("id", idsS) : { data: [] };
    const porPedido = new Map((pedidosA ?? []).map((p) => [p.id, p]));
    const porShopify = new Map((shopifyA ?? []).map((p) => [p.id, p]));
    const GRUPOS: [string, string][] = [["shopify_sin_dropi", "No subieron a Dropi"], ["sin_confirmar", "Sin confirmar"], ["oficina_esperando", "Por reclamar en oficina"], ["en_reparto", "En reparto"]];
    const llamar = (avisos ?? []).filter((a) => a.llamar).length;
    return (
      <div className="app">
        <Menu activo="logistica" />
        <main className="contenido">
          <div className="cabecera"><h1>Logística</h1></div>
          <nav className="pestanas" aria-label="Secciones de Logística">{PESTANAS.map(([id, t]) => <Link key={id} href={`/casos?v=${id}`} aria-current={vista === id ? "page" : undefined}>{t}</Link>)}</nav>
          <div className="resumen-avisos">
            {GRUPOS.map(([tipo, titulo]) => <div key={tipo} className="tarjeta"><b>{(avisos ?? []).filter((a) => a.tipo === tipo).length}</b><span className="suave">{titulo}</span></div>)}
            <div className="tarjeta aviso-llamar"><b>{llamar}</b><span className="suave">Para llamar</span></div>
          </div>
          <p className="suave">Revisión automática a las 9 am, 2 pm y 5 pm.</p>
          {GRUPOS.map(([tipo, titulo]) => {
            const lista = (avisos ?? []).filter((a) => a.tipo === tipo);
            if (!lista.length) return null;
            return (
              <section key={tipo}>
                <h2>{titulo} <span className="aviso-simulado">{lista.length}</span></h2>
                <div className="por-confirmar">
                  {lista.map((a) => {
                    const p = a.pedido_id ? porPedido.get(a.pedido_id) : undefined;
                    const sh = a.shopify_id ? porShopify.get(a.shopify_id) : undefined;
                    return (
                      <article key={a.id} className={`tarjeta${a.llamar ? " aviso-llamar" : ""}`}>
                        {p ? <Huella entrega={p.huella_entrega} devolucion={p.huella_devolucion} /> : null}
                        <div><strong>{p?.cliente_nombre ?? sh?.cliente_nombre ?? "—"}</strong>
                          <span className="suave">{p ? `${p.id_externo} · ${p.cliente_ciudad ?? "—"}` : sh?.numero}</span>
                          <span className="suave">{a.detalle}</span></div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {!avisos?.length && <p className="suave">Sin avisos abiertos.</p>}
        </main>
      </div>
    );
  }
  if (vista === "confirmacion") {
    const supabase = await crearClienteServidor();
    const { data: porConfirmar } = await supabase.from("pedidos")
      .select("id, id_externo, estado_externo, creado_externo, telefono_hash, cliente_nombre, cliente_ciudad, reclamar_oficina, oficina_transportadora, huella_entrega, huella_devolucion")
      .eq("estado", "pendiente").order("creado_externo", { ascending: false }).limit(100);
    // Historial para recomendar transportadora (Supabase entrega máx. 1.000 filas por consulta: se pide por páginas).
    const historial: PedidoFinalizado[] = [];
    for (let i = 0; i < 20; i++) {
      const { data } = await supabase.from("pedidos").select("transportadora, cliente_ciudad, estado").in("estado", ["entregado", "devuelto"]).order("id").range(i * 1000, i * 1000 + 999);
      historial.push(...(data ?? []).map((x) => ({ transportadora: x.transportadora, ciudad: x.cliente_ciudad, entregado: x.estado === "entregado" })));
      if ((data?.length ?? 0) < 1000) break;
    }
    const porHuella = await contactosPorConfirmar((porConfirmar ?? []).map((p) => p.telefono_hash).filter(Boolean) as string[]);
    const clientes: PorConfirmar[] = (porConfirmar ?? []).map((p) => {
      const l = p.telefono_hash ? porHuella.get(p.telefono_hash) : undefined;
      const r = p.reclamar_oficina && p.oficina_transportadora ? null : recomendarTransportadora(historial, p.cliente_ciudad);
      return { id: p.id, numero: p.id_externo, nombre: p.cliente_nombre || "Cliente sin nombre", ciudad: p.cliente_ciudad, chat: l?.chat ?? null, centro: centro(p, l?.contacto ?? null, l?.ops ?? [], l?.envios ?? []),
        huella: <Huella entrega={p.huella_entrega} devolucion={p.huella_devolucion} />,
        transportadora: p.reclamar_oficina && p.oficina_transportadora ? <Transportadora nombre={p.oficina_transportadora} oficina /> : r ? <Transportadora nombre={r.transportadora} porcentaje={r.porcentaje} pedidos={r.pedidos} origen={r.origen} /> : null };
    });
    return (
      <div className="app">
        <Menu activo="logistica" />
        <main className="contenido">
          <div className="cabecera"><h1>Logística</h1></div>
          <nav className="pestanas" aria-label="Secciones de Logística">{PESTANAS.map(([id, t]) => <Link key={id} href={`/casos?v=${id}`} aria-current={vista === id ? "page" : undefined}>{t}</Link>)}</nav>
          <h2>Por confirmar <span className="aviso-simulado">{clientes.length}</span></h2>
          {clientes.length ? <>
            <p className="conf-resumen">{RESUMEN.map(([t, vs]) => [t, clientes.filter((c) => vs.includes(c.centro.veredicto)).length] as const).filter(([, n]) => n).map(([t, n]) => <span key={t}><b>{n}</b>{t}</span>)}</p>
            <CentroConfirmacion clientes={clientes} />
          </> : <p className="suave">Nada por confirmar.</p>}
        </main>
      </div>
    );
  }
  if (vista !== "seguimiento") {
    return (
      <div className="app">
        <Menu activo="logistica" />
        <main className="contenido">
          <div className="cabecera"><h1>Logística</h1></div>
          <nav className="pestanas" aria-label="Secciones de Logística">{PESTANAS.map(([id, t]) => <Link key={id} href={`/casos?v=${id}`} aria-current={vista === id ? "page" : undefined}>{t}</Link>)}</nav>
          <p className="suave">{PROXIMAMENTE[vista]}</p>
          <p className="suave">Esta sección se activa en una etapa próxima.</p>
        </main>
      </div>
    );
  }
  const supabase = await crearClienteServidor();
  const { data: casos } = await supabase.from("casos")
    .select("id, tipo, estado, titulo, creado_en, pedidos(id_externo), caso_notas(id, texto, creada_en)").order("actualizado_en", { ascending: false }).limit(50);
  const { data: pedidos } = await supabase.from("pedidos").select("id, id_externo, estado").order("actualizado_externo", { ascending: false }).limit(50);

  // Seguimiento: pedidos que necesitan intervención (reglas fijas, sin IA) que aún no tienen un caso abierto.
  const { data: vivos } = await supabase.from("pedidos")
    .select("id, id_externo, estado, guia, transportadora, cliente_ciudad, creado_externo, actualizado_externo")
    .not("estado", "in", "(entregado,devuelto,cancelado)").limit(500);
  const { data: devueltos } = await supabase.from("pedidos")
    .select("id, id_externo, estado, guia, transportadora, cliente_ciudad, creado_externo, actualizado_externo")
    .eq("estado", "devuelto").gte("actualizado_externo", new Date(Date.now() - DEVUELTO_VIGENTE_H * 3_600_000).toISOString()).limit(200);
  const { data: abiertos } = await supabase.from("casos").select("pedido_id").in("estado", ["abierto", "en_gestion"]);
  const conCaso = new Set((abiertos ?? []).map((c) => c.pedido_id));
  // El historial también se lee en los pedidos con novedad: si el destinatario se negó a recibir, no es culpa de la transportadora y no genera caso.
  const idsDev = [...(devueltos ?? []), ...(vivos ?? []).filter((p) => p.estado === "novedad")].map((p) => p.id);
  const { data: histDev } = idsDev.length ? await supabase.from("pedido_historial").select("pedido_id, estado_externo, ocurrido_en").in("pedido_id", idsDev) : { data: [] };
  const ahora = new Date();
  const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const items: ItemMapa[] = ordenarSeguimiento([...(vivos ?? []), ...(devueltos ?? [])].flatMap((p) => {
    if (conCaso.has(p.id)) return [];
    const r = clasificarSeguimiento({ idExterno: p.id_externo, estado: p.estado as EstadoPedido, guia: p.guia, transportadora: p.transportadora, creadoExterno: p.creado_externo, actualizadoExterno: p.actualizado_externo },
      (histDev ?? []).filter((h) => h.pedido_id === p.id), ahora);
    return r ? [{ ...r, p }] : [];
  })).slice(0, 8).map(({ p, ...r }) => ({
    id: p.id, pedido: p.id_externo, ciudad: p.cliente_ciudad ?? "", xy: p.cliente_ciudad ? CIUDADES[norm(p.cliente_ciudad)] ?? null : null,
    transportadora: p.transportadora, guia: p.guia, tipo: r.tipo, etiqueta: r.etiqueta, critico: r.critico, titulo: r.titulo,
    queOcurre: r.queOcurre, queHacer: r.queHacer, posibleCausa: r.posibleCausa, motivoCas: r.motivoCas,
  }));

  const casosFila: CasoFila[] = (casos ?? []).map((c) => ({ id: c.id, estado: c.estado as CasoFila["estado"], titulo: c.titulo, pedido: (Array.isArray(c.pedidos) ? c.pedidos[0] : c.pedidos)?.id_externo ?? null, fecha: fecha(c.creado_en) }));
  // Seguimiento rápido: busca por N° de pedido o guía (coincidencia exacta, solo dentro de la empresa por RLS).
  let busqueda: Busqueda = null;
  const termino = (q ?? "").trim().slice(0, 60);
  if (termino) {
    const { data: hallado } = await supabase.from("pedidos").select("id, id_externo, estado, guia, transportadora, cliente_ciudad").or(`id_externo.eq.${termino.replace(/[^\w.\-#]/g, "")},guia.eq.${termino.replace(/[^\w.\-#]/g, "")}`).limit(1).maybeSingle();
    const { data: hist } = hallado ? await supabase.from("pedido_historial").select("estado_externo, ocurrido_en").eq("pedido_id", hallado.id).order("ocurrido_en", { ascending: false }).limit(5) : { data: [] };
    busqueda = { q: termino, pedido: hallado ? { id_externo: hallado.id_externo, estado: hallado.estado, guia: hallado.guia, transportadora: hallado.transportadora, ciudad: hallado.cliente_ciudad, historial: (hist ?? []).map((h) => ({ estado: h.estado_externo, fecha: fecha(h.ocurrido_en) })) } : null };
  }

  return (
    <div className="app">
      <Menu activo="logistica" />
      <main className="contenido">
        <div className="cabecera"><h1>Logística</h1></div>
        <nav className="pestanas" aria-label="Secciones de Logística">{PESTANAS.map(([id, t]) => <Link key={id} href={`/casos?v=${id}`} aria-current={vista === id ? "page" : undefined}>{t}</Link>)}</nav>
        
        {error && <p role="alert" className="error">No se pudo completar la acción. Revisa tu rol.</p>}

        <CentroResolucion items={items} casos={casosFila} busqueda={busqueda}
          formulario={<>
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
          </>}
          notas={<>
        {casos?.map((c) => {
          const pedido = Array.isArray(c.pedidos) ? c.pedidos[0] : c.pedidos;
          return (
            <section key={c.id} className="tarjeta">
              <strong>{c.titulo}</strong> <span className="suave">· {pedido?.id_externo} · {TIPOS[c.tipo]} · {ESTADOS[c.estado]} · {fecha(c.creado_en)}</span>
              {(() => {
                const nota = (c.caso_notas ?? []).find((n) => n.texto.startsWith(PREFIJO_MENSAJE_CAS));
                const msg = nota?.texto.replace(/^[^:]*:\s*/, "");
                const ped = vivos?.find((x) => x.id_externo === pedido?.id_externo);
                if (!msg) return null;
                const instr = ped ? instruccionClaude({ idExterno: ped.id_externo, estado: ped.estado as EstadoPedido, guia: ped.guia, transportadora: ped.transportadora, creadoExterno: ped.creado_externo, actualizadoExterno: ped.actualizado_externo }, msg) : `Abre mi sesión de Dropi, crea un CAS con el botón flotante para el pedido ${pedido?.id_externo} y pega este mensaje:\n\n${msg}\n\nAntes de enviarlo muéstrame el formulario y espera mi confirmación.`;
                return <div className="mensaje-cas"><p className="suave">Mensaje para el CAS de Dropi:</p><p>{msg}</p><CopiarMensaje texto={msg} etiqueta="Copiar mensaje" /> <CopiarMensaje texto={instr} etiqueta="Copiar instrucción para Claude" /></div>;
              })()}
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
          </>} />
      </main>
    </div>
  );
}
