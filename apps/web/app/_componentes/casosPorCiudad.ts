import { crearClienteServidor } from "@/lib/supabase/server";

/** Casos abiertos por ciudad del cliente (con la sesión del usuario, RLS): alimentan las "grietas" del mapa. */
export async function casosPorCiudad(): Promise<Map<string, number>> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.from("casos").select("pedidos(cliente_ciudad)").in("estado", ["abierto", "en_gestion"]).limit(1000);
  const out = new Map<string, number>();
  for (const c of data ?? []) {
    const p = Array.isArray(c.pedidos) ? c.pedidos[0] : c.pedidos;
    const ciudad = (p as { cliente_ciudad: string | null } | null | undefined)?.cliente_ciudad;
    if (ciudad) out.set(ciudad, (out.get(ciudad) ?? 0) + 1);
  }
  return out;
}
