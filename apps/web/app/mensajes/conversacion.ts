"use server";
import { createHash } from "node:crypto";
import { crearClienteServidor } from "@/lib/supabase/server";
import { canalDe, conversacion, type Canal, type Burbuja, type EnvioDe, type EventoBot, type OportunidadDe, type PedidoDe } from "@/lib/atencion";
import { nombreDe } from "@/lib/lucidbot";

export interface Charla { burbujas: Burbuja[]; etiquetas: string[]; pedido: PedidoDe | null; chat: string | null; conTexto: boolean; trayendo: boolean }

const ADJUNTO: Record<string, string> = { image: "Envió una foto", photo: "Envió una foto", audio: "Envió un audio", voice: "Envió un audio", video: "Envió un video", file: "Envió un archivo", document: "Envió un documento", sticker: "Envió un sticker", location: "Envió una ubicación" };

/** Se lee solo al abrir a la persona, con la sesión del usuario (RLS). Solo lectura. */
export async function abrirConversacion(id: string): Promise<Charla | null> {
  if (typeof id !== "string" || !/^[\w-]{1,64}$/.test(id)) return null;
  const supabase = await crearClienteServidor(), d = id.replace(/\D/g, "");
  const hash = d.length >= 10 ? createHash("sha256").update(d.slice(-10)).digest("hex") : null;
  const [{ data: c }, { data: ops }, { data: envios }, { data: eventos }, { data: pedidos }, { data: vinculo }, { data: reales }, { data: permiso }] = await Promise.all([
    supabase.from("lucidbot_contactos").select("alta_en, etiquetas, ultimo_enviado, ultima_interaccion, textos, mensajes_hasta").eq("id_externo", id).maybeSingle(),
    supabase.from("lucidbot_oportunidades").select("pipeline, etapa, creada_en, actualizada_en").eq("contacto_id", id),
    supabase.from("acciones").select("creado_en, estado, flujo:payload->>flujo").eq("tipo", "lucidbot.enviar_plantilla").eq("payload->>contacto_id", id).order("creado_en", { ascending: false }).limit(50),
    supabase.from("lucidbot_eventos").select("recibido_en, payload").eq("contacto_id", id).order("recibido_en", { ascending: false }).limit(500),
    hash ? supabase.from("pedidos").select("id_externo, estado, estado_externo, transportadora, creado_externo, actualizado_externo").eq("telefono_hash", hash).order("creado_externo", { ascending: false }).limit(10) : Promise.resolve({ data: [] }),
    supabase.from("lucidbot_vinculo").select("cuenta").maybeSingle(),
    supabase.from("lucidbot_mensajes").select("de, texto, adjunto, enviado_en").eq("contacto_id", id).order("enviado_en", { ascending: false }).limit(200),
    supabase.from("lucidbot_oauth").select("estado").maybeSingle(),
  ]);
  if (!c) return null;
  const ps = (pedidos ?? []) as PedidoDe[];
  const armadas = conversacion({ contacto: c, ops: (ops ?? []) as OportunidadDe[], envios: (envios ?? []) as unknown as EnvioDe[], eventos: (eventos ?? []) as EventoBot[], pedidos: ps });
  // Con el texto real de LucidBot, los globos son los mensajes reales y de lo armado quedan solo los hitos (pedido, envíos, etapas).
  const texto = (reales ?? []) as { de: "cliente" | "negocio"; texto: string | null; adjunto: string | null; enviado_en: string }[];
  const burbujas: Burbuja[] = texto.length
    ? [...texto.reverse().map((m): Burbuja => ({ de: m.de === "cliente" ? "cliente" : "bot", texto: m.texto ?? (m.adjunto ? ADJUNTO[m.adjunto.toLowerCase()] ?? "Envió un adjunto" : null), fecha: m.enviado_en })),
       ...armadas.filter((b) => b.de === "sistema")].sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha))
    : armadas;
  const trayendo = !texto.length && permiso?.estado === "conectada" && !c.mensajes_hasta;
  return { burbujas, etiquetas: c.etiquetas, pedido: ps[0] ?? null, conTexto: texto.length > 0 || armadas.some((b) => b.de === "cliente" && b.texto), trayendo,
    chat: vinculo?.cuenta ? `https://panel.lucidbot.co/en/inbox?acc=${vinculo.cuenta}&id=${id}` : null };
}

/** Quién escribió después de `desde`, según lo último que se leyó de LucidBot. Lo consulta la pantalla abierta para encender el nexus. */
export async function quienEscribio(desde: string): Promise<{ id: string; nombre: string; canal: Canal; cuando: string }[]> {
  if (typeof desde !== "string" || Number.isNaN(Date.parse(desde))) return [];
  const supabase = await crearClienteServidor();
  const { data } = await supabase.from("lucidbot_contactos").select("id_externo, nombre, canal, ultima_interaccion").gt("ultima_interaccion", desde).order("ultima_interaccion").limit(20);
  return (data ?? []).map((c) => ({ id: c.id_externo as string, nombre: nombreDe(c), canal: canalDe(c), cuando: c.ultima_interaccion as string }));
}
