"use server";
import { codigoTransportadora, rastrearGuia, type Rastreo } from "@/lib/rastreo";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Rastrea la guía de un pedido en novedad. La guía se lee de la base con los permisos del usuario: el navegador solo manda el id del pedido. */
export async function rastrearNovedad(pedido: string): Promise<Rastreo> {
  const clave = process.env.RASTREO_17TRACK_KEY;
  if (!clave) return { tipo: "error", mensaje: "El rastreo por API todavía no está conectado." };
  const supabase = await crearClienteServidor();
  const { data } = await supabase.from("pedidos").select("guia, transportadora").eq("id", String(pedido)).eq("estado", "novedad").maybeSingle();
  if (!data?.guia) return { tipo: "error", mensaje: "No encontré la guía de este pedido." };
  const codigo = codigoTransportadora(data.transportadora);
  if (!codigo) return { tipo: "error", mensaje: "Esta transportadora todavía no se puede rastrear por API." };
  return rastrearGuia(data.guia, codigo, clave);
}
