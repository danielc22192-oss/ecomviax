import { crearClienteServidor } from "@/lib/supabase/server";
import { DIAS_RESPUESTA, repartir, sinResponder, type PedidoAtender } from "@/lib/atender";
import type { Contacto } from "@/lib/lucidbot";
import { todas } from "./PanelLucidbot";

/** Las tres listas de "Para atender hoy", con la sesión del usuario (RLS). Inicio cuenta estas mismas listas, así número y detalle siempre coinciden. */
export async function datosAtender() {
  const supabase = await crearClienteServidor();
  const [contactos, pedidos] = await Promise.all([
    todas<Contacto>((a, b) => supabase.from("lucidbot_contactos").select("id_externo, nombre, etiquetas, ultimo_enviado, ultima_interaccion, actividad_en")
      .gte("ultima_interaccion", new Date(Date.now() - DIAS_RESPUESTA * 86_400_000).toISOString()).order("id_externo").range(a, b)),
    todas<PedidoAtender>((a, b) => supabase.from("pedidos").select("id, id_externo, estado_externo, cliente_nombre, cliente_ciudad, transportadora, guia, telefono_hash, actualizado_externo")
      .eq("estado", "novedad").order("actualizado_externo").order("id").range(a, b)),
  ]);
  return { responder: sinResponder(contactos), ...repartir(pedidos) };
}
