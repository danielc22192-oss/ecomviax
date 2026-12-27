import { detectarOficina, type PedidoOficina } from "./oficina.ts";

// Shopify: solo LECTURA de pedidos (Admin GraphQL, alcance read_orders). Sin escrituras hacia Shopify.
export interface PedidoShopify {
  idExterno: string;        // número del id global de Shopify
  numero: string;           // "#1234"
  creadoEn: string;         // ISO
  cancelado: boolean;
  estadoPago: string;
  total: number;
  moneda: string;
  clienteNombre: string;
  clienteTelefono: string;  // solo en memoria: el worker guarda únicamente su huella
  oficina: PedidoOficina;   // ¿pidió reclamar en oficina? Se calcula con la dirección y la nota; el texto no se guarda
}

export interface ClienteShopify { dominio: string; clientId: string; clientSecret: string; fetch?: typeof fetch }

const VERSION_API = "2025-10";

/** Solo dígitos, últimos 10 (quita el +57 u otros prefijos). Vacío si no hay un número usable. */
export function normalizarTelefono(t: string | null | undefined): string {
  const d = (t ?? "").replace(/\D/g, "");
  return d.length >= 10 ? d.slice(-10) : "";
}

const CONSULTA = `query($q:String!,$after:String){
  orders(first:100, after:$after, query:$q, sortKey:CREATED_AT){
    nodes{ id name createdAt cancelledAt displayFinancialStatus
      totalPriceSet{ shopMoney{ amount currencyCode } }
      phone note shippingAddress{ name phone address1 address2 } }
    pageInfo{ hasNextPage endCursor }
  }
}`;

/** Pide un permiso de acceso de 24 h con client_id + client_secret (flujo "client credentials" de Shopify). */
export async function obtenerTokenShopify(c: ClienteShopify): Promise<string> {
  const f = c.fetch ?? fetch;
  const r = await f(`https://${c.dominio}/admin/oauth/access_token`, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: c.clientId, client_secret: c.clientSecret }).toString(),
  });
  if (!r.ok) throw new Error(`Shopify rechazó las credenciales (${r.status}); revisa que la app esté instalada y las llaves bien copiadas`);
  const j = (await r.json()) as { access_token?: string };
  if (!j.access_token) throw new Error("Shopify no entregó permiso de acceso");
  return j.access_token;
}

/** Lee los pedidos creados en los últimos `dias` días, de 100 en 100. */
export async function listarPedidosShopify(c: ClienteShopify, token: string, dias = 60): Promise<PedidoShopify[]> {
  const f = c.fetch ?? fetch;
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString().slice(0, 10);
  const lista: PedidoShopify[] = [];
  let after: string | null = null;
  for (let pagina = 0; pagina < 200; pagina++) {
    const r = await f(`https://${c.dominio}/admin/api/${VERSION_API}/graphql.json`, {
      method: "POST", headers: { "content-type": "application/json", "x-shopify-access-token": token },
      body: JSON.stringify({ query: CONSULTA, variables: { q: `created_at:>=${desde}`, after } }),
    });
    if (!r.ok) throw new Error(`Shopify respondió ${r.status} al leer pedidos`);
    const j = (await r.json()) as { errors?: { message: string }[]; data?: { orders: { nodes: any[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } };
    if (j.errors?.length || !j.data) throw new Error(`Shopify: ${(j.errors ?? []).map((e) => e.message).join("; ").slice(0, 300) || "respuesta vacía"}`);
    for (const n of j.data.orders.nodes) {
      const m = n.totalPriceSet?.shopMoney;
      lista.push({
        idExterno: String(n.id).split("/").pop()!, numero: String(n.name ?? ""), creadoEn: n.createdAt,
        cancelado: Boolean(n.cancelledAt), estadoPago: String(n.displayFinancialStatus ?? ""),
        total: Number(m?.amount) || 0, moneda: m?.currencyCode ?? "COP",
        clienteNombre: n.shippingAddress?.name ?? "",
        clienteTelefono: n.shippingAddress?.phone ?? n.phone ?? "",
        oficina: detectarOficina([n.shippingAddress?.address1, n.shippingAddress?.address2, n.note].filter(Boolean).join(" ")),
      });
    }
    if (!j.data.orders.pageInfo.hasNextPage) return lista;
    after = j.data.orders.pageInfo.endCursor;
  }
  throw new Error("Shopify: demasiadas páginas");
}
