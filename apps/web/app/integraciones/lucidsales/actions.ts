"use server";
import { probarLucidSales } from "@/lib/lucidsales";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Comprueba la clave de Lucid Sales leyendo productos (solo lectura). Solo propietario o administrador. */
export async function probarConexion(): Promise<{ ok: boolean; texto: string }> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const { data: m } = await supabase.from("miembros").select("rol").eq("user_id", data?.claims?.sub ?? "").in("rol", ["propietario", "admin"]).limit(1);
  if (!m?.length) return { ok: false, texto: "Solo el propietario o un administrador puede probar la conexión." };
  const clave = process.env.LUCIDSALES_API_KEY;
  if (!clave) return { ok: false, texto: "Todavía falta la clave de Lucid Sales." };
  const r = await probarLucidSales(clave);
  return r.ok ? { ok: true, texto: r.productos === null ? "Conexión correcta." : `Conexión correcta: ${r.productos} productos leídos.` } : { ok: false, texto: r.mensaje };
}
