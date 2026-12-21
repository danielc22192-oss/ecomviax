"use server";
import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";

export async function conectarSimulado() {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("conectar_dropi_simulado");
  redirect(error ? "/pedidos?error=conectar" : "/pedidos?ok=conectado");
}

export async function sincronizarAhora() {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("pedir_sincronizacion");
  redirect(error ? "/pedidos?error=sincronizar" : "/pedidos?ok=sincronizando");
}
