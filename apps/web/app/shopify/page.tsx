import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { Menu } from "../_componentes/Menu";
import { activarShopify } from "./actions";

export const dynamic = "force-dynamic";

const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" });
const dinero = (n: number, m: string) => new Intl.NumberFormat("es-CO", { style: "currency", currency: m, maximumFractionDigits: 0 }).format(n);
const FILTROS = { faltantes: "Faltan en Dropi", sincronizados: "Ya en Dropi", cancelados: "Cancelados", todos: "Todos" } as const;
type Filtro = keyof typeof FILTROS;

export default async function PedidosShopify({ searchParams }: { searchParams: Promise<{ filtro?: string; pagina?: string; ok?: string; error?: string }> }) {
  const { filtro: f, pagina, ok, error } = await searchParams;
  const filtro: Filtro = f && f in FILTROS ? (f as Filtro) : "faltantes";
  const POR_PAGINA = 50;
  const nPagina = Math.max(1, Number.parseInt(pagina ?? "1", 10) || 1);
  const supabase = await crearClienteServidor();
  const desde = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const base = () => supabase.from("pedidos_shopify").select("id", { count: "exact", head: true }).gte("creado_externo", desde);
  const [faltan, sinc, canc, todos] = await Promise.all([
    base().is("dropi_pedido_id", null).eq("cancelado", false), base().not("dropi_pedido_id", "is", null), base().eq("cancelado", true), base(),
  ]);
  const cuentas: Record<Filtro, number> = { faltantes: faltan.count ?? 0, sincronizados: sinc.count ?? 0, cancelados: canc.count ?? 0, todos: todos.count ?? 0 };

  let q = supabase.from("pedidos_shopify").select("id, numero, creado_externo, cancelado, estado_pago, total, moneda, cliente_nombre, dropi_pedido_id")
    .gte("creado_externo", desde).order("creado_externo", { ascending: false }).range((nPagina - 1) * POR_PAGINA, nPagina * POR_PAGINA - 1);
  if (filtro === "faltantes") q = q.is("dropi_pedido_id", null).eq("cancelado", false);
  if (filtro === "sincronizados") q = q.not("dropi_pedido_id", "is", null);
  if (filtro === "cancelados") q = q.eq("cancelado", true);
  const { data: filas } = await q;
  const hayMas = cuentas[filtro] > nPagina * POR_PAGINA;
  const href = (fi: Filtro, p = 1) => `/shopify?filtro=${fi}${p > 1 ? `&pagina=${p}` : ""}`;

  return (
    <div className="app">
      <Menu activo="shopify" />
      <main className="contenido">
        <div className="cabecera"><h1>Pedidos de Shopify</h1><p className="suave">Últimos 60 días. Solo lectura: ECOMVIAX no crea ni cambia nada en Shopify ni en Dropi.</p></div>
        {ok && <p role="status">Lectura pedida. Recarga en un minuto.</p>}
        {error && <p role="alert" className="error">No se pudo. Solo propietarios y administradores pueden activarlo.</p>}
        {cuentas.todos === 0 ? (
          <section className="tarjeta">
            <h2>Aún no hay pedidos de Shopify</h2>
            <p className="suave">Cuando las llaves estén en el worker, pulsa el botón para la primera lectura.</p>
            <form action={activarShopify}><button type="submit">Activar lectura de Shopify</button></form>
          </section>
        ) : (
          <>
            <nav className="filtros" aria-label="Filtros">
              {(Object.keys(FILTROS) as Filtro[]).map((k) => (
                <Link key={k} href={href(k)} aria-current={k === filtro ? "page" : undefined} className={k === "faltantes" && cuentas.faltantes > 0 ? "filtro-rojo" : undefined}>
                  {FILTROS[k]} <b>{cuentas[k]}</b>
                </Link>
              ))}
            </nav>
            <p className="suave nota-periodo">El cruce es por teléfono + valor + fecha cercana (Dropi no guarda el número de Shopify). Es una coincidencia muy probable, no exacta.</p>
            <div className="tabla-envoltorio"><table>
              <thead><tr><th>Pedido</th><th>Fecha</th><th>Cliente</th><th>Total</th><th>Pago</th><th>En Dropi</th></tr></thead>
              <tbody>
                {(filas ?? []).map((p) => (
                  <tr key={p.id}>
                    <td>{p.numero}</td><td>{fecha(p.creado_externo)}</td><td>{p.cliente_nombre ?? "—"}</td><td>{dinero(Number(p.total), p.moneda)}</td><td>{p.estado_pago || "—"}</td>
                    <td>{p.cancelado ? <span className="suave">Cancelado</span> : p.dropi_pedido_id ? <span>✓ Sí</span> : <b className="texto-rojo">Falta</b>}</td>
                  </tr>
                ))}
                {!filas?.length && <tr><td colSpan={6} className="suave">Nada en este filtro.</td></tr>}
              </tbody>
            </table></div>
            <p>{nPagina > 1 && <Link href={href(filtro, nPagina - 1)}>← Anterior</Link>} {hayMas && <Link href={href(filtro, nPagina + 1)}>Siguiente →</Link>}</p>
          </>
        )}
      </main>
    </div>
  );
}
