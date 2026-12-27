import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Cuadro del Inicio, dentro del periodo elegido: pedidos que entraron en Shopify, pedidos que hay en Dropi
 *  y la alerta de cuántos de Shopify faltan en Dropi. */
export async function CuadroShopify({ desde, limiteSup, pedidosDropi }: { desde: string; limiteSup: string; pedidosDropi: number }) {
  const supabase = await crearClienteServidor();
  const base = () => supabase.from("pedidos_shopify").select("id", { count: "exact", head: true })
    .gte("creado_externo", `${desde}T00:00:00-05:00`).lt("creado_externo", `${limiteSup}T00:00:00-05:00`).eq("cancelado", false);
  const [todos, faltan] = await Promise.all([base(), base().is("dropi_pedido_id", null)]);
  const t = todos.count ?? 0, f = faltan.count ?? 0;
  return (
    <section className="cuadro cuadro-shopify" aria-label="Shopify y Dropi">
      <div className="tarea"><b>{t}</b><span>{t === 1 ? "pedido entró" : "pedidos entraron"} en Shopify</span></div>
      <div className="tarea"><b>{pedidosDropi}</b><span>{pedidosDropi === 1 ? "pedido" : "pedidos"} en Dropi</span></div>
      <div className={f ? "tarea tarea-falta" : "tarea"}><b>{f}</b><span>{f === 1 ? "falta" : "faltan"} en Dropi</span>
        {f > 0 ? <Link href="/shopify?filtro=faltantes" className="boton rojo">Ver cuáles</Link> : <small className="suave">Al día</small>}</div>
    </section>
  );
}
