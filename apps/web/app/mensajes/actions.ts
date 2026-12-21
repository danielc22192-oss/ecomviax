"use server";
import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";

export async function proponerMensaje(formData: FormData) {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("proponer_mensaje", {
    p_pedido: String(formData.get("pedido") ?? ""), p_plantilla: String(formData.get("plantilla") ?? ""),
  });
  redirect(error ? "/mensajes?error=1" : "/mensajes?ok=1");
}

export async function decidirMensaje(formData: FormData) {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("decidir_accion", { p_accion: String(formData.get("accion") ?? ""), p_aprobar: formData.get("aprobar") === "true" });
  redirect(error ? "/mensajes?error=1" : "/mensajes");
}
