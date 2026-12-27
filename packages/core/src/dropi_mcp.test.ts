import test from "node:test";
import assert from "node:assert/strict";
import { parsearTabla, crearClienteMcp, crearProveedorDropiMcp } from "./index.ts";

const TABLA = `items[2]{order_id,status,customer_name,customer_phone,city,total,currency,payment_method,shipping_company,rate_type,created_at,tracking_code}:
  "1001",SIN MOVIMIENTOS,Ana Ficticia,"3000000000",BOGOTA,125910,COP,"",ENVIA,CON RECAUDO,"2026-12-17T12:39:05","TRK1"
  "1002",PENDIENTE CONFIRMACION,"Pérez, Luis",,"CALI",90000,COP,"",,SIN RECAUDO,"2026-12-20T08:00:00",""
count: 2
applied_range:
  from: 2026-11-23`;

test("parsearTabla lee columnas, comillas y valores vacíos; ignora lo que sigue a la tabla", () => {
  const f = parsearTabla(TABLA);
  assert.equal(f.length, 2);
  assert.equal(f[0]!.order_id, "1001");
  assert.equal(f[0]!.status, "SIN MOVIMIENTOS");
  assert.equal(f[1]!.customer_name, "Pérez, Luis");
  assert.equal(f[1]!.shipping_company, "");
  assert.deepEqual(parsearTabla("sin tabla"), []);
  assert.equal(parsearTabla('{"items":[{"order_id":5,"status":"ENTREGADO"}]}')[0]!.order_id, "5");
});

function falsoServidor(respuestas: Record<string, string>, sse = false) {
  const llamadas: { metodo: string; auth: string | null; sesion: string | null; args?: unknown }[] = [];
  const f = (async (_u: string, init: { headers: Record<string, string>; body: string }) => {
    const cuerpo = JSON.parse(init.body);
    llamadas.push({ metodo: cuerpo.method, auth: init.headers.authorization ?? null, sesion: init.headers["mcp-session-id"] ?? null, args: cuerpo.params?.arguments });
    if (cuerpo.method === "notifications/initialized") return new Response(null, { status: 202 });
    const result = cuerpo.method === "initialize" ? { protocolVersion: "2025-03-26" }
      : { content: [{ type: "text", text: respuestas[cuerpo.params.arguments.start ?? 0] ?? "" }] };
    const msg = JSON.stringify({ jsonrpc: "2.0", id: cuerpo.id, result });
    return new Response(sse ? `event: message\ndata: ${msg}\n\n` : msg,
      { status: 200, headers: { "content-type": sse ? "text/event-stream" : "application/json", "mcp-session-id": "S1" } });
  }) as unknown as typeof fetch;
  return { f, llamadas };
}

for (const sse of [false, true]) {
  test(`cliente MCP: initialize, sesión y list_orders (${sse ? "SSE" : "JSON"})`, async () => {
    const { f, llamadas } = falsoServidor({ "0": TABLA }, sse);
    const c = crearClienteMcp({ token: "T", fetch: f });
    const texto = await c.llamar("list_orders", { start: 0 });
    assert.match(texto, /items\[2\]/);
    assert.deepEqual(llamadas.map((l) => l.metodo), ["initialize", "notifications/initialized", "tools/call"]);
    assert.ok(llamadas.every((l) => l.auth === "Bearer T"));
    assert.equal(llamadas[2]!.sesion, "S1");
  });
}

test("solo lectura: create_order y cualquier otra herramienta se bloquean sin llamar a Dropi", async () => {
  const { f, llamadas } = falsoServidor({});
  const c = crearClienteMcp({ token: "T", fetch: f });
  await assert.rejects(c.llamar("create_order", {}), /no permitida/);
  await assert.rejects(c.llamar("update_order", {}), /no permitida/);
  assert.equal(llamadas.length, 0);
});

test("proveedor real: mapea pedidos, hora de Colombia, estado visto = ahora, y el teléfono solo en memoria", async () => {
  const { f } = falsoServidor({ "0": TABLA });
  const c = crearClienteMcp({ token: "T", fetch: f });
  const ahora = () => new Date("2026-12-22T00:00:00Z");
  const p = crearProveedorDropiMcp({ llamar: c.llamar, ahora });
  assert.equal(p.modo, "real");
  const l = await p.listarPedidos({});
  assert.equal(l.length, 2);
  assert.equal(l[0]!.idExterno, "1001");
  assert.equal(l[0]!.transportadora, "ENVIA");
  assert.equal(l[0]!.guia, "TRK1");
  assert.equal(l[0]!.total, 125910);
  assert.equal(l[0]!.creadoEn, "2026-12-17T17:39:05.000Z");
  assert.equal(l[0]!.actualizadoEn, "2026-12-22T00:00:00.000Z");
  assert.equal(l[1]!.transportadora, null);
  assert.equal(l[1]!.guia, null);
  assert.equal(l[0]!.clienteTelefono, "3000000000");   // solo en memoria: el worker guarda únicamente su huella (hash)
});

test("proveedor real: pagina de 100 en 100 y respeta la ventana máxima de 90 días", async () => {
  const fila = (i: number) => `  "${i}",PENDIENTE,Cliente,"",CALI,1000,COP,"",,X,"2026-12-20T08:00:00",""`;
  const pagina = (ini: number, n: number) => `items[${n}]{order_id,status,customer_name,customer_phone,city,total,currency,payment_method,shipping_company,rate_type,created_at,tracking_code}:\n${Array.from({ length: n }, (_, k) => fila(ini + k)).join("\n")}\ncount: ${n}`;
  const { f, llamadas } = falsoServidor({ "0": pagina(1, 100), "100": pagina(101, 30) });
  const p = crearProveedorDropiMcp({ llamar: crearClienteMcp({ token: "T", fetch: f }).llamar, ahora: () => new Date("2026-12-22T00:00:00Z"), dias: 500 });
  assert.equal((await p.listarPedidos({})).length, 130);
  const args = llamadas.filter((l) => l.metodo === "tools/call").map((l) => l.args as { from: string; until: string; start: number });
  assert.deepEqual(args.map((a) => a.start), [0, 100]);
  const dias = (Date.parse(args[0]!.until) - Date.parse(args[0]!.from)) / 86_400_000;
  assert.ok(dias <= 90, `ventana de ${dias} días`);
});

test("proveedor real: un formato ilegible falla en voz alta (sin datos) y una lista vacía es válida", async () => {
  const mk = (texto: string) => crearProveedorDropiMcp({ llamar: async () => texto, ahora: () => new Date("2026-12-22T00:00:00Z") });
  await assert.rejects(mk("Aquí hay 3 pedidos de Ana Ficticia: 1001, 1002").listarPedidos({}), /formato que no se pudo leer/);
  assert.deepEqual(await mk("items[0]{order_id,status}:\ncount: 0").listarPedidos({}), []);
  assert.deepEqual(await mk('{"items":[]}').listarPedidos({}), []);
});

const LISTA = `items[2]:
  - order_id: "2001"
    status: SIN MOVIMIENTOS
    customer_name: Ana Ficticia
    customer_phone: "3000000000"
    city: BOGOTA
    total: 125910
    currency: COP
    payment_method: ""
    shipping_company: ENVIA
    created_at: "2026-12-17T12:39:05"
    tracking_code: "TRK1"
    products[1]:
      - name: Camiseta
        quantity: 1
  - order_id: "2002"
    status: "PENDIENTE CONFIRMACION"
    customer_name: "Pérez, Luis"
    city: CALI
    total: 90000
    currency: COP
    shipping_company: ""
    created_at: "2026-12-20T08:00:00"
count: 2
applied_range:
  from: 2026-11-23`;

test("parsearTabla también lee la forma de lista (- clave: valor), ignora objetos anidados y se detiene al terminar", () => {
  const f = parsearTabla(LISTA);
  assert.equal(f.length, 2);
  assert.deepEqual([f[0]!.order_id, f[0]!.status, f[0]!.city, f[0]!.total, f[0]!.tracking_code], ["2001", "SIN MOVIMIENTOS", "BOGOTA", "125910", "TRK1"]);
  assert.equal(f[0]!.name, undefined);
  assert.equal(f[1]!.status, "PENDIENTE CONFIRMACION");
  assert.equal(f[1]!.customer_name, "Pérez, Luis");
  assert.equal(f[1]!.shipping_company, "");
});

test("proveedor real: lee pedidos de la forma de lista", async () => {
  const p = crearProveedorDropiMcp({ llamar: async () => LISTA, ahora: () => new Date("2026-12-22T00:00:00Z") });
  const l = await p.listarPedidos({});
  assert.equal(l.length, 2);
  assert.equal(l[0]!.transportadora, "ENVIA");
  assert.equal(l[1]!.transportadora, null);
  assert.equal(l[1]!.guia, null);
});

test("parsearDireccion lee la dirección del bloque customer de get_order", async () => {
  const { parsearDireccion } = await import("./dropi_mcp.ts");
  assert.equal(parsearDireccion('order_id: "1"\ncustomer:\n  name: A\n  address: Cra 1 reclamar en oficina Envía\n  city: CALI\n'), "Cra 1 reclamar en oficina Envía");
  assert.equal(parsearDireccion("customer:\n  address: \n"), null);
});
