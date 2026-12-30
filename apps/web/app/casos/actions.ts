"use server";
import { redirect } from "next/navigation";
import { clasificarSeguimiento, mensajeCas, PREFIJO_MENSAJE_CAS, MOTIVOS_CAS, motivoRecomendado, NOMBRE_MOTIVO, sugerirCaso, type EstadoPedido, type MotivoCas } from "@ecomviax/core";
import { crearClienteServidor } from "@/lib/supabase/server";

const volver = (error: boolean) => redirect(error ? "/casos?error=1" : "/casos");

export async function abrirCaso(formData: FormData) {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("abrir_caso", {
    p_pedido: String(formData.get("pedido") ?? ""), p_tipo: String(formData.get("tipo") ?? "otro"), p_titulo: String(formData.get("titulo") ?? ""),
  });
  volver(Boolean(error));
}
export async function anotarCaso(formData: FormData) {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("anotar_caso", { p_caso: String(formData.get("caso") ?? ""), p_texto: String(formData.get("texto") ?? "") });
  volver(Boolean(error));
}
export async function cambiarEstadoCaso(formData: FormData) {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("cambiar_estado_caso", { p_caso: String(formData.get("caso") ?? ""), p_estado: String(formData.get("estado") ?? "") });
  volver(Boolean(error));
}

/** Botón "Crear caso": el servidor vuelve a evaluar el pedido (no confía en el formulario), evita duplicados y deja la solución sugerida como primera nota. */
export async function crearCasoSugerido(formData: FormData) {
  const supabase = await crearClienteServidor();
  const pedidoId = String(formData.get("pedido") ?? "");
  const { data: ped } = await supabase.from("pedidos")
    .select("id, id_externo, estado, guia, transportadora, creado_externo, actualizado_externo").eq("id", pedidoId).maybeSingle();
  if (!ped) return volver(true);
  const sug = sugerirCaso({ idExterno: ped.id_externo, estado: ped.estado as EstadoPedido, guia: ped.guia, transportadora: ped.transportadora, creadoExterno: ped.creado_externo, actualizadoExterno: ped.actualizado_externo }, new Date());
  if (!sug) return volver(true);
  const paraCaso = { idExterno: ped.id_externo, estado: ped.estado as EstadoPedido, guia: ped.guia, transportadora: ped.transportadora, creadoExterno: ped.creado_externo, actualizadoExterno: ped.actualizado_externo };
  const elegido = String(formData.get("motivo") ?? "");
  const motivo: MotivoCas = (MOTIVOS_CAS as readonly string[]).includes(elegido) ? (elegido as MotivoCas) : motivoRecomendado(paraCaso, new Date());
  const { data: abiertos } = await supabase.from("casos").select("id").eq("pedido_id", pedidoId).in("estado", ["abierto", "en_gestion"]).limit(1);
  if (abiertos?.length) return volver(false); // ya existe un caso abierto para este pedido
  const { data: id, error } = await supabase.rpc("abrir_caso", { p_pedido: pedidoId, p_tipo: sug.tipo, p_titulo: sug.titulo });
  if (error || !id) return volver(true);
  const { error: e2 } = await supabase.rpc("anotar_caso", {
    p_caso: id as string,
    p_texto: `Motivo: ${sug.motivo} Solución sugerida: ${sug.solucion} (Caso interno de ECOMVIAX; en Dropi se abre con el botón flotante.)`,
  });
  // Mensaje listo para el CAS de Dropi, con el motivo elegido (reglas fijas, sin IA).
  const msg = mensajeCas(motivo, paraCaso, new Date());
  const { error: e3 } = await supabase.rpc("anotar_caso", { p_caso: id as string, p_texto: `${PREFIJO_MENSAJE_CAS} (${NOMBRE_MOTIVO[motivo]}): ${msg}` });
  volver(Boolean(e2 || e3));
}

/** Botón "Crear caso" del mapa de Seguimiento: el servidor vuelve a clasificar el pedido con sus datos reales (no confía en el formulario),
 *  evita duplicados y deja el motivo, la solución sugerida y el mensaje para el CAS de Dropi como notas. Nada se envía a Dropi. */
export async function crearCasoSeguimiento(formData: FormData) {
  const supabase = await crearClienteServidor();
  const pedidoId = String(formData.get("pedido") ?? "");
  const { data: ped } = await supabase.from("pedidos")
    .select("id, id_externo, estado, guia, transportadora, creado_externo, actualizado_externo").eq("id", pedidoId).maybeSingle();
  if (!ped) return volver(true);
  const { data: hist } = await supabase.from("pedido_historial").select("estado_externo, ocurrido_en").eq("pedido_id", pedidoId).order("ocurrido_en");
  const paraCaso = { idExterno: ped.id_externo, estado: ped.estado as EstadoPedido, guia: ped.guia, transportadora: ped.transportadora, creadoExterno: ped.creado_externo, actualizadoExterno: ped.actualizado_externo };
  const ahora = new Date();
  const item = clasificarSeguimiento(paraCaso, hist ?? [], ahora);
  if (!item) return volver(true);
  const { data: abiertos } = await supabase.from("casos").select("id").eq("pedido_id", pedidoId).in("estado", ["abierto", "en_gestion"]).limit(1);
  if (abiertos?.length) return volver(false); // ya existe un caso abierto para este pedido
  const elegido = String(formData.get("motivo") ?? "");
  const motivo: MotivoCas = (MOTIVOS_CAS as readonly string[]).includes(elegido) ? (elegido as MotivoCas) : item.motivoCas;
  const { data: id, error } = await supabase.rpc("abrir_caso", { p_pedido: pedidoId, p_tipo: item.tipoCaso, p_titulo: item.titulo });
  if (error || !id) return volver(true);
  const causa = item.posibleCausa ? ` Posible causa (deducida del historial; Dropi no la informa): ${item.posibleCausa}` : "";
  const aviso = item.tipo === "indemnizacion" || item.tipo === "devolucion" ? " Ninguna indemnización está garantizada: la decide la transportadora." : "";
  const { error: e2 } = await supabase.rpc("anotar_caso", { p_caso: id as string, p_texto: `Motivo: ${item.queOcurre}${causa} Solución sugerida: ${item.queHacer}${aviso} (Caso interno de ECOMVIAX; en Dropi se abre con el botón flotante.)` });
  const { error: e3 } = await supabase.rpc("anotar_caso", { p_caso: id as string, p_texto: `${PREFIJO_MENSAJE_CAS} (${NOMBRE_MOTIVO[motivo]}): ${mensajeCas(motivo, paraCaso, ahora)}` });
  volver(Boolean(e2 || e3));
}
