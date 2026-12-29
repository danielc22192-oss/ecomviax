import { crearClienteServidor } from "@/lib/supabase/server";
import { contactosPorHuella } from "@/lib/atender";
import type { ContactoConf, EnvioConf, OportunidadConf } from "@/lib/confirmacion";
import { todas } from "../_componentes/PanelLucidbot";

export interface DatosContacto { contacto: ContactoConf | null; ops: OportunidadConf[]; envios: EnvioConf[]; chat: string | null }

/** Lo que LucidBot sabe de estos clientes, unido por la huella del teléfono y con la sesión del usuario (RLS). El teléfono no sale del servidor. */
export async function contactosPorConfirmar(hashes: string[]): Promise<Map<string, DatosContacto>> {
  const mapa = new Map<string, DatosContacto>();
  if (!hashes.length) return mapa;
  const supabase = await crearClienteServidor();
  // Un contacto con fecha 1970 está apuntado pero LucidBot aún no ha contestado por él: cuenta como sin datos.
  const contactos = contactosPorHuella(await todas<{ id_externo: string }>((a, b) => supabase.from("lucidbot_contactos").select("id_externo").gt("sincronizado_en", "2000-01-01").order("id_externo").range(a, b)));
  const ids = new Map(hashes.flatMap((h) => { const c = contactos.get(h); return c ? [[c.id_externo, h] as const] : []; }));
  if (!ids.size) return mapa;
  const lista = [...ids.keys()];
  const [{ data: cs }, { data: ops }, { data: envios }, { data: vinculo }] = await Promise.all([
    supabase.from("lucidbot_contactos").select("id_externo, nombre, etiquetas, ultimo_enviado, ultima_interaccion, textos").in("id_externo", lista),
    supabase.from("lucidbot_oportunidades").select("contacto_id, pipeline, etapa, creada_en, actualizada_en").in("contacto_id", lista),
    supabase.from("acciones").select("creado_en, contacto:payload->>contacto_id, flujo:payload->>flujo").eq("tipo", "lucidbot.enviar_plantilla").eq("estado", "ejecutada").in("payload->>contacto_id", lista),
    supabase.from("lucidbot_vinculo").select("cuenta").maybeSingle(),
  ]);
  for (const c of cs ?? []) mapa.set(ids.get(c.id_externo)!, {
    chat: vinculo?.cuenta ? `https://panel.lucidbot.co/en/inbox?acc=${vinculo.cuenta}&id=${c.id_externo}` : null,
    contacto: c as ContactoConf, ops: (ops ?? []).filter((o) => o.contacto_id === c.id_externo),
    // Solo cuentan las plantillas; un aviso de novedad u oficina no pide confirmar.
    envios: (envios ?? []).filter((e) => e.contacto === c.id_externo && /^plantilla /i.test(String(e.flujo))).map((e) => ({ flujo: String(e.flujo), creado_en: e.creado_en })),
  });
  return mapa;
}
