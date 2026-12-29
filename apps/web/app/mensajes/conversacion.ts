"use server";
import { createHash } from "node:crypto";
import { crearClienteServidor } from "@/lib/supabase/server";
import { conversacion, type Burbuja, type EnvioDe, type EventoBot, type OportunidadDe, type PedidoDe } from "@/lib/atencion";

export interface Charla { burbujas: Burbuja[]; etiquetas: string[]; pedido: PedidoDe | null; chat: string | null; conTexto: boolean }

/** Se lee solo al abrir a la persona, con la sesión del usuario (RLS). Solo lectura. */
export async function abrirConversacion(id: string): Promise<Charla | null> {
  if (typeof id !== "string" || !/^[\w-]{1,64}$/.test(id)) return null;
  const supabase = await crearClienteServidor(), d = id.replace(/\D/g, "");
  const hash = d.length >= 10 ? createHash("sha256").update(d.slice(-10)).digest("hex") : null;
  const [{ data: c }, { data: ops }, { data: envios }, { data: eventos }, { data: pedidos }, { data: vinculo }] = await Promise.all([
    supabase.from("lucidbot_contactos").select("alta_en, etiquetas, ultimo_enviado, ultima_interaccion, textos").eq("id_externo", id).maybeSingle(),
    supabase.from("lucidbot_oportunidades").select("pipeline, etapa, creada_en, actualizada_en").eq("contacto_id", id),
    supabase.from("acciones").select("creado_en, estado, flujo:payload->>flujo").eq("tipo", "lucidbot.enviar_plantilla").eq("payload->>contacto_id", id).order("creado_en", { ascending: false }).limit(50),
    supabase.from("lucidbot_eventos").select("recibido_en, payload").eq("contacto_id", id).order("recibido_en", { ascending: false }).limit(500),
    hash ? supabase.from("pedidos").select("id_externo, estado, estado_externo, transportadora, creado_externo, actualizado_externo").eq("telefono_hash", hash).order("creado_externo", { ascending: false }).limit(10) : Promise.resolve({ data: [] }),
    supabase.from("lucidbot_vinculo").select("cuenta").maybeSingle(),
  ]);
  if (!c) return null;
  const ps = (pedidos ?? []) as PedidoDe[];
  const burbujas = conversacion({ contacto: c, ops: (ops ?? []) as OportunidadDe[], envios: (envios ?? []) as unknown as EnvioDe[], eventos: (eventos ?? []) as EventoBot[], pedidos: ps });
  return { burbujas, etiquetas: c.etiquetas, pedido: ps[0] ?? null, conTexto: burbujas.some((b) => b.de === "cliente" && b.texto),
    chat: vinculo?.cuenta ? `https://panel.lucidbot.co/en/inbox?acc=${vinculo.cuenta}&id=${id}` : null };
}
