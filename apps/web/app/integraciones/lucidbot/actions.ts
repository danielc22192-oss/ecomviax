"use server";
import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Vincula LucidBot y pide una lectura (solo GET) de etiquetas, flujos y campos. Solo propietario/admin; la base lo exige. */
export async function vincularLucidbot() {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("vincular_lucidbot");
  redirect(error ? "/integraciones?lucid=permiso" : "/integraciones?lucid=ok");
}
