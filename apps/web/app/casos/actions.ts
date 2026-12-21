"use server";
import { redirect } from "next/navigation";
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
