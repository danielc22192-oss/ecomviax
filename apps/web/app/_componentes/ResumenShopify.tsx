import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { serieDiaria } from "@/lib/serie";
import { Spark } from "./Spark";

/** Apartado del Inicio, dentro del periodo elegido: pedidos que entraron en Shopify, pedidos que hay en Dropi
 *  y, abajo, cuántos de Shopify faltan por vincular a Dropi (rojo si son muchos). */
export async function ResumenShopify({ desde, hasta, limiteSup, pedidosDropi, serieDropi }: { desde: string; hasta: string; limiteSup: string; pedidosDropi: number; serieDropi: number[] }) {
  const supabase = await crearClienteServidor();
  const ini = `${desde}T00:00:00-05:00`, fin = `${limiteSup}T00:00:00-05:00`;
  const base = () => supabase.from("pedidos_shopify").select("id", { count: "exact", head: true }).gte("creado_externo", ini).lt("creado_externo", fin).eq("cancelado", false);
  const [todos, faltan] = await Promise.all([base(), base().is("dropi_pedido_id", null)]);
  const { data: fs } = await supabase.from("pedidos_shopify").select("creado_externo, dropi_pedido_id").gte("creado_externo", ini).lt("creado_externo", fin).eq("cancelado", false).limit(2000);
  const serS = serieDiaria((fs ?? []).map((x) => x.creado_externo as string), desde, hasta);
  const serF = serieDiaria((fs ?? []).filter((x) => !x.dropi_pedido_id).map((x) => x.creado_externo as string), desde, hasta);
  const t = todos.count ?? 0, f = faltan.count ?? 0;
  if (!t && !pedidosDropi) return null;
  const alta = f >= 10 || (t > 0 && f / t > 0.1);   // "alta": 10 o más, o más del 10 % de los pedidos
  const vinculados = t - f;
  return (
    <section aria-label="Shopify y Dropi" className="bloque-shopify">
      <h2>Shopify y Dropi</h2>
      <div className="kpis kpis-3">
        <div className="kpi kpi-violeta"><div className="etiqueta">Shopify</div><div className="valor">{t}</div><div className="detalle">pedidos que entraron</div><Spark datos={serS} color="#a78bfa" /></div>
        <div className="kpi kpi-azul"><div className="etiqueta">Dropi</div><div className="valor">{pedidosDropi}</div><div className="detalle">pedidos en Dropi</div><Spark datos={serieDropi} color="#60a5fa" /></div>
        <Link href="/shopify?filtro=faltantes" className={`kpi ${f > 0 ? "kpi-malo kpi-faltan" : "kpi-ok"}${alta ? " kpi-alerta" : ""}`}>
          <div className="etiqueta">Faltan en Dropi</div><div className="valor">{f}</div><div className="detalle">{t ? `${vinculados} de ${t} vinculados` : "Sin pedidos de Shopify"}</div><Spark datos={serF} color="#ff4d6a" />
        </Link>
      </div>
    </section>
  );
}
