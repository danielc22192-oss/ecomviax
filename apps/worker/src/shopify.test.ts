// Pruebas de Shopify (solo lectura) y su cruce con Dropi. Mismas variables que integracion.test.ts; sin ellas se omiten.
import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { listarPedidosShopify, normalizarTelefono, obtenerTokenShopify, type PedidoShopify } from "@ecomviax/core";
import { crearPool } from "./db.js";
import { huella, manejadoresShopify, sincronizarShopify } from "./shopify.js";

const adminUrl = process.env.TEST_ADMIN_URL;
const workerUrl = process.env.TEST_WORKER_URL;
const omitir = !adminUrl || !workerUrl;
const A = "00000000-0000-0000-0000-0000000007a0";
const B = "00000000-0000-0000-0000-0000000007b0";

test("normalizarTelefono deja los últimos 10 dígitos", () => {
  assert.equal(normalizarTelefono("+57 312 468 2947"), "3124682947");
  assert.equal(normalizarTelefono("123"), "");
  assert.equal(huella("+573124682947"), huella("3124682947"));
});

test("lector de Shopify: token por client credentials y paginación", async () => {
  const llamadas: string[] = [];
  const f = (async (url: string, init: RequestInit) => {
    llamadas.push(url);
    if (url.endsWith("/oauth/access_token")) return Response.json({ access_token: "tok" });
    assert.equal((init.headers as Record<string, string>)["x-shopify-access-token"], "tok");
    const { variables } = JSON.parse(String(init.body));
    const nodo = (id: number, tel: string) => ({ id: `gid://shopify/Order/${id}`, name: `#${id}`, createdAt: "2026-12-20T10:00:00Z", cancelledAt: null,
      displayFinancialStatus: "PENDING", totalPriceSet: { shopMoney: { amount: "125910.0", currencyCode: "COP" } }, shippingAddress: { name: "Ana", phone: tel } });
    return Response.json(variables.after
      ? { data: { orders: { nodes: [nodo(2, "+573000000002")], pageInfo: { hasNextPage: false, endCursor: null } } } }
      : { data: { orders: { nodes: [nodo(1, "3000000001")], pageInfo: { hasNextPage: true, endCursor: "c1" } } } });
  }) as unknown as typeof fetch;
  const cfg = { dominio: "t.myshopify.com", clientId: "id", clientSecret: "s", fetch: f };
  const lista = await listarPedidosShopify(cfg, await obtenerTokenShopify(cfg));
  assert.deepEqual(lista.map((p) => [p.idExterno, p.numero, p.total]), [["1", "#1", 125910], ["2", "#2", 125910]]);
  assert.equal(llamadas.length, 3);
  assert.deepEqual(lista.map((p) => p.oficina.oficina), [false, false]);
});

test("Shopify: detecta 'reclamar en oficina' en la dirección o la nota", async () => {
  const f = (async (url: string) => {
    if (url.endsWith("/oauth/access_token")) return Response.json({ access_token: "tok" });
    const nodo = (id: number, address1: string, note: string | null) => ({ id: `gid://shopify/Order/${id}`, name: `#${id}`, createdAt: "2026-12-20T10:00:00Z", cancelledAt: null,
      displayFinancialStatus: "PENDING", totalPriceSet: { shopMoney: { amount: "1.0", currencyCode: "COP" } }, note, shippingAddress: { name: "Ana", phone: "3000000001", address1, address2: "" } });
    return Response.json({ data: { orders: { nodes: [nodo(1, "Calle 1 reclamar en oficina Coordinadora", null), nodo(2, "Calle 2", "recoger en oficina de Interrapidisimo"), nodo(3, "Calle 3", null)],
      pageInfo: { hasNextPage: false, endCursor: null } } } });
  }) as unknown as typeof fetch;
  const cfg = { dominio: "t.myshopify.com", clientId: "id", clientSecret: "s", fetch: f };
  const lista = await listarPedidosShopify(cfg, await obtenerTokenShopify(cfg));
  assert.deepEqual(lista.map((p) => [p.oficina.oficina, p.oficina.transportadora]), [[true, "COORDINADORA"], [true, "INTERRAPIDISIMO"], [false, null]]);
});

test("Shopify: guarda huellas, cruza con Dropi y es idempotente", { skip: omitir }, async (t) => {
  const admin = new pg.Pool({ connectionString: adminUrl, max: 3 });
  const pool = crearPool(workerUrl!);
  const q = async (s: string, p: unknown[] = []) => (await admin.query(s, p)).rows;
  const limpiar = async () => { for (const tabla of ["pedidos_shopify", "pedidos", "trabajos"]) await q(`delete from public.${tabla} where company_id in ($1,$2)`, [A, B]); };
  await q("insert into public.empresas (id,nombre) values ($1,'A7'),($2,'B7') on conflict do nothing", [A, B]);
  await limpiar();
  const dropi = (id: string, tel: string, total: number, cuando: string, cia = A) => q(
    `insert into public.pedidos (company_id, proveedor, id_externo, simulado, estado, estado_externo, total, creado_externo, actualizado_externo, telefono_hash)
     values ($1,'dropi',$2,false,'pendiente','PENDIENTE',$3,$4,$4,$5)`, [cia, id, total, cuando, huella(tel)]);
  const sh = (id: string, tel: string, total: number, cuando: string, cancelado = false): PedidoShopify => ({
    idExterno: id, numero: `#${id}`, creadoEn: cuando, cancelado, estadoPago: "PENDING", total, moneda: "COP", clienteNombre: "Ana", clienteTelefono: tel, oficina: { oficina: false, transportadora: null } });

  try {
    await t.test("cruza por teléfono+total+fecha; los demás faltan; cancelados no cuentan", async () => {
      await dropi("D1", "3124682947", 125910, "2026-12-20T11:00:00Z");
      const r = await sincronizarShopify(pool, A, [
        sh("1", "+573124682947", 125910, "2026-12-20T10:00:00Z"),   // coincide
        sh("2", "3000000009", 50000, "2026-12-20T10:00:00Z"),       // sin pareja
        sh("3", "3124682947", 99999, "2026-12-20T10:00:00Z"),       // mismo teléfono, otro valor
        sh("4", "3000000008", 1000, "2026-12-20T10:00:00Z", true),  // cancelado
      ]);
      assert.deepEqual(r, { leidos: 4, conTelefono: 4, cruzados: 1, faltan: 2 });
      assert.equal((await q("select count(*)::int n from public.pedidos_shopify where company_id=$1 and dropi_pedido_id is not null", [A]))[0].n, 1);
    });

    await t.test("un pedido de Dropi no se asigna a dos de Shopify y repetir no duplica", async () => {
      const r = await sincronizarShopify(pool, A, [sh("1", "3124682947", 125910, "2026-12-20T10:00:00Z"), sh("5", "3124682947", 125910, "2026-12-20T10:30:00Z")]);
      assert.equal(r.cruzados, 1);
      assert.equal((await q("select count(*)::int n from public.pedidos_shopify where company_id=$1", [A]))[0].n, 5);
    });

    await t.test("no se guarda el teléfono, solo su huella", async () => {
      const cols = (await q("select column_name from information_schema.columns where table_name='pedidos_shopify'")).map((c) => c.column_name);
      assert.ok(!cols.some((c) => /tel[eé]fono$/.test(c) && c !== "telefono_hash"));
      assert.equal((await q("select telefono_hash h from public.pedidos_shopify where company_id=$1 and id_externo='1'", [A]))[0].h, huella("3124682947"));
    });

    await t.test("el manejador rechaza empresas ajenas a SHOPIFY_EMPRESA_ID y sin variables", async () => {
      const env = { SHOPIFY_STORE_DOMAIN: "t.myshopify.com", SHOPIFY_CLIENT_ID: "i", SHOPIFY_CLIENT_SECRET: "s", SHOPIFY_EMPRESA_ID: A } as NodeJS.ProcessEnv;
      const m = manejadoresShopify(pool, env, async () => [], () => undefined)["shopify.sincronizar"]!;
      await assert.rejects(m({ id: "x", company_id: B, tipo: "shopify.sincronizar", payload: {}, intentos: 0 } as never), /no están asignadas/);
      const sinVars = manejadoresShopify(pool, {} as NodeJS.ProcessEnv, async () => [], () => undefined)["shopify.sincronizar"]!;
      await assert.rejects(sinVars({ id: "x", company_id: A, tipo: "shopify.sincronizar", payload: {}, intentos: 0 } as never), /faltan las variables/);
      await m({ id: "x", company_id: A, tipo: "shopify.sincronizar", payload: {}, intentos: 0 } as never);
      assert.equal((await q("select count(*)::int n from public.trabajos where company_id=$1 and tipo='shopify.sincronizar'", [A]))[0].n, 1);
    });
  } finally {
    await limpiar();
    await q("delete from public.empresas where id in ($1,$2)", [A, B]);
    await admin.end(); await pool.end();
  }
});
