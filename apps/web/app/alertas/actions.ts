"use server";
import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";

export async function reconocer(formData: FormData) {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("reconocer_alerta", { p_alerta: String(formData.get("id") ?? "") });
  redirect(error ? "/alertas?error=1" : "/alertas");
}

export async function cambiarRegla(formData: FormData) {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("cambiar_regla", { p_regla: String(formData.get("id") ?? ""), p_activa: formData.get("activa") === "true" });
  redirect(error ? "/alertas?error=1" : "/alertas");
}

export async function cambiarAutomatizacion(formData: FormData) {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("cambiar_automatizacion", { p_id: String(formData.get("id") ?? ""), p_activa: formData.get("activa") === "true" });
  redirect(error ? "/alertas?error=1" : "/alertas");
}
