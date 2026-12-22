"use server";
import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Pide la primera lectura de Shopify (solo propietario/admin). Después el worker se reprograma solo cada 10 minutos. */
export async function activarShopify() {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("activar_shopify");
  redirect(error ? "/shopify?error=permiso" : "/shopify?ok=activado");
}
