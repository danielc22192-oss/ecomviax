"use server";
import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";

export async function crearEmpresa(formData: FormData) {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("crear_empresa", { p_nombre: String(formData.get("nombre") ?? "") });
  redirect(error ? "/?error=empresa" : "/");
}
