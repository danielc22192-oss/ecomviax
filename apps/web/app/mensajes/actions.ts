"use server";
import { revalidatePath } from "next/cache";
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
  redirect(error ? "/mensajes?error=1" : "/mensajes?v=aprobaciones");
}

const FALLOS: Record<string, string> = {
  "42501": "Solo un propietario o administrador puede enviar plantillas.",
  "23505": "Esa plantilla ya se le envió a este contacto en las últimas 24 horas.",
  "54000": "Llegaste al límite de envíos por hora. Intenta más tarde.",
  P0002: "Ese contacto o esa plantilla ya no está disponible. Sincroniza LucidBot.",
};

/** Envío REAL por LucidBot: lo ordena la persona con su clic; lo ejecuta el worker (la web no tiene el token). */
export async function enviarPlantilla(_: unknown, formData: FormData): Promise<{ ok: boolean; texto: string }> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("enviar_plantilla_lucidbot", {
    p_contacto: String(formData.get("contacto") ?? ""), p_flujo: String(formData.get("flujo") ?? ""),
  });
  if (error) return { ok: false, texto: FALLOS[error.code] ?? "No se pudo enviar. Intenta de nuevo." };
  revalidatePath("/mensajes");
  return { ok: true, texto: "Envío en camino. El resultado aparece en su conversación, en Mensajes." };
}
