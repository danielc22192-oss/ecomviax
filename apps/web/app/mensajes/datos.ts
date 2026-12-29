import { crearClienteServidor } from "@/lib/supabase/server";
import { contactosPorHuella } from "@/lib/atender";
import { familias, personas, pulso, type PedidoDe } from "@/lib/atencion";
import { nombrePlantilla, type Contacto, type Oportunidad } from "@/lib/lucidbot";
import { todas } from "../_componentes/PanelLucidbot";

const DIAS_PEDIDOS = 90;

/** Todas las personas de LucidBot con lo que les pasa, unidas a su pedido más reciente por la huella del teléfono. Con la sesión del usuario (RLS). */
export async function datosMensajes() {
  const supabase = await crearClienteServidor();
  const [{ data: vinculo }, contactos, ops, pedidos, { data: flujos }] = await Promise.all([
    supabase.from("lucidbot_vinculo").select("estado, ultima_sincronizacion").maybeSingle(),
    // Fecha 1970: el teléfono está apuntado pero LucidBot aún no ha contestado por él.
    todas<Contacto>((a, b) => supabase.from("lucidbot_contactos").select("id_externo, nombre, etiquetas, ultimo_enviado, ultima_interaccion, actividad_en, canal").gt("sincronizado_en", "2000-01-01").order("id_externo").range(a, b)),
    todas<Oportunidad>((a, b) => supabase.from("lucidbot_oportunidades").select("pipeline, etapa, contacto_id").order("id_externo").range(a, b)),
    todas<PedidoDe & { telefono_hash: string }>((a, b) => supabase.from("pedidos").select("id_externo, estado, estado_externo, transportadora, creado_externo, actualizado_externo, telefono_hash")
      .not("telefono_hash", "is", null).gte("creado_externo", new Date(Date.now() - DIAS_PEDIDOS * 86_400_000).toISOString()).order("creado_externo").order("id").range(a, b)),
    supabase.from("lucidbot_catalogo").select("id_externo, nombre").eq("enviable", true).order("nombre"),
  ]);
  const huellas = contactosPorHuella(contactos), ultimo = new Map<string, PedidoDe>();
  for (const p of pedidos) { const c = huellas.get(p.telefono_hash); if (c) ultimo.set(c.id_externo, p); }   // vienen del más viejo al más nuevo: queda el último
  return {
    vinculo, pulso: pulso(contactos), hasta: contactos.reduce((a, c) => (c.ultima_interaccion && c.ultima_interaccion > a ? c.ultima_interaccion : a), ""), gente: personas(contactos, ops, (c) => ultimo.get(c.id_externo) ?? null),
    plantillas: familias((flujos ?? []).map((f) => ({ id: f.id_externo as string, nombre: nombrePlantilla(f.nombre as string) }))),
  };
}
