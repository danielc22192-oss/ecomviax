import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Apartado del Inicio, dentro del periodo elegido: pedidos que entraron en Shopify, pedidos que hay en Dropi
 *  y, abajo, cuántos de Shopify faltan por vincular a Dropi (rojo si son muchos). */
export async function ResumenShopify({ desde, limiteSup, pedidosDropi }: { desde: string; limiteSup: string; pedidosDropi: number }) {
  const supabase = await crearClienteServidor();
  const ini = `${desde}T00:00:00-05:00`, fin = `${limiteSup}T00:00:00-05:00`;
  const base = () => supabase.from("pedidos_shopify").select("id", { count: "exact", head: true }).gte("creado_externo", ini).lt("creado_externo", fin).eq("cancelado", false);
  const [todos, faltan] = await Promise.all([base(), base().is("dropi_pedido_id", null)]);
  const t = todos.count ?? 0, f = faltan.count ?? 0;
  if (!t && !pedidosDropi) return null;
  const alta = f >= 10 || (t > 0 && f / t > 0.1);   // "alta": 10 o más, o más del 10 % de los pedidos
  const vinculados = t - f;
  return (
    <section aria-label="Shopify y Dropi" className="bloque-shopify">
      <h2>Shopify y Dropi del periodo</h2>
      <div className="kpis kpis-2">
        <div className="kpi"><div className="valor">{t}</div><div className="etiqueta">Pedidos que entraron en Shopify</div></div>
        <div className="kpi"><div className="valor">{pedidosDropi}</div><div className="etiqueta">Pedidos en Dropi</div></div>
      </div>
      <Link href="/shopify?filtro=faltantes" className={`faltan-dropi${f > 0 ? " hay" : ""}${alta ? " alta" : ""}`}>
        <span className="faltan-num">{f}</span>
        <span className="faltan-txt"><b>{f === 0 ? "Todo vinculado" : "Faltan por vincular a Dropi"}</b>
          <small>{t ? `${vinculados} de ${t} pedidos de Shopify ya están en Dropi` : "Sin pedidos de Shopify en este periodo"}</small></span>
        <span className="faltan-ir" aria-hidden="true">{f > 0 ? "Ver →" : "✓"}</span>
      </Link>
      {alta && <p role="alert" className="alerta-roja">⚠ Hay {f} pedidos de Shopify que no aparecen en Dropi.</p>}
    </section>
  );
}
