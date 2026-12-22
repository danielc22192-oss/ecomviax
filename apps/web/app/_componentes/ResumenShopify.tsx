import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Sección del Inicio: pedidos de Shopify (60 días), cuántos ya están en Dropi y cuántos faltan (rojo si son muchos) + botón flotante al filtro. */
export async function ResumenShopify() {
  const supabase = await crearClienteServidor();
  const desde = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const base = () => supabase.from("pedidos_shopify").select("id", { count: "exact", head: true }).gte("creado_externo", desde);
  const [todos, sinc, faltan] = await Promise.all([
    base().eq("cancelado", false), base().eq("cancelado", false).not("dropi_pedido_id", "is", null), base().eq("cancelado", false).is("dropi_pedido_id", null),
  ]);
  const t = todos.count ?? 0, s = sinc.count ?? 0, f = faltan.count ?? 0;
  if (!t) return null;
  const alta = f >= 10 || f / t > 0.1;   // "alta": 10 o más, o más del 10 % de los pedidos
  return (
    <>
      <section aria-label="Shopify y Dropi">
        <h2>Shopify → Dropi</h2>
        <p className="suave nota-periodo">Pedidos de Shopify de los últimos 60 días (sin cancelados) y cuántos ya están en Dropi.</p>
        <div className="kpis">
          <div className="kpi"><div className="valor">{t}</div><div className="etiqueta">Pedidos en Shopify</div></div>
          <div className="kpi"><div className="valor">{s}</div><div className="etiqueta">Sincronizados a Dropi</div></div>
          <Link href="/shopify?filtro=faltantes" className={`kpi kpi-malo${alta ? " kpi-alerta" : ""}`}>
            <div className="valor">{f}</div><div className="etiqueta">Faltan en Dropi{alta ? " · ¡Alto!" : ""}</div>
          </Link>
        </div>
        {alta && <p role="alert" className="alerta-roja">⚠ Hay {f} pedidos de Shopify que no aparecen en Dropi. Revísalos con el botón rojo.</p>}
      </section>
      {f > 0 && (
        <Link href="/shopify?filtro=faltantes" className={`flotante-faltantes${alta ? " alta" : ""}`} aria-label={`Ver ${f} pedidos que faltan en Dropi`}>
          <span className="flotante-punto" aria-hidden="true" /> Faltan <b>{f}</b>
        </Link>
      )}
    </>
  );
}
