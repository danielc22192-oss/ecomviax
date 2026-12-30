import test from "node:test";
import assert from "node:assert/strict";
import { claves, clienteLucidbot, elegirCuenta, ErrorHerramienta, forma, parsearConversacion } from "./lucidbot_mensajes.js";

test("parsea mensajes con dirección, fecha e id; adjuntos sin texto", () => {
  const ms = parsearConversacion({ messages: [
    { id: 9, direction: "incoming", text: "Hola, ¿ya salió mi pedido?", created_at: "2026-12-29T15:00:00Z" },
    { id: "10", direction: "outgoing", content: { text: "Sí, va en camino" }, timestamp: 1798556400 },
    { message_id: "11", sender: { type: "contact" }, attachments: [{ type: "image" }], date: "2026-12-29T16:00:00Z" },
  ] });
  assert.deepEqual(ms.map((m) => [m.clave, m.de, m.texto, m.adjunto]), [["9", "cliente", "Hola, ¿ya salió mi pedido?", null], ["10", "negocio", "Sí, va en camino", null], ["11", "cliente", null, "image"]]);
  assert.equal(ms[1]!.enviadoEn, new Date(1798556400 * 1000).toISOString());
});
test("acepta booleanos de salida y lista suelta; sin id usa una huella estable", () => {
  const a = parsearConversacion([{ is_outgoing: false, body: "x", created_at: "2026-12-29T15:00:00Z" }]);
  const b = parsearConversacion([{ is_outgoing: false, body: "x", created_at: "2026-12-29T15:00:00Z" }]);
  assert.equal(a[0]!.de, "cliente"); assert.equal(a[0]!.clave, b[0]!.clave);
});
test("una forma desconocida falla mostrando solo claves, sin datos del cliente", () => {
  assert.throws(() => parsearConversacion({ rara: "Juan Pérez 3001234567" }), (e: Error) => /rara/.test(e.message) && !/Juan|3001234567/.test(e.message));
  assert.throws(() => parsearConversacion({ messages: [{ text: "Juan", created_at: "2026-12-29T15:00:00Z" }] }), (e: Error) => /no trae quién/.test(e.message) && !/Juan/.test(e.message));
  assert.ok(!/María|57/.test(forma("nombre: María 57")));
});
test("el cliente solo deja llamar get_conversation y no filtra el permiso", async () => {
  const pedidos: string[] = [];
  const f = (async (_: string, o: RequestInit) => {
    const b = JSON.parse(String(o.body)) as { id?: number; method: string; params?: { name?: string } }; pedidos.push(b.params?.name ?? b.method);
    if (b.id === undefined) return new Response(null, { status: 202 });
    const result = b.method === "initialize" ? {} : { content: [{ type: "text", text: JSON.stringify({ messages: [] }) }] };
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: b.id, result }), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const llamar = clienteLucidbot("secreto", f);
  await assert.rejects(llamar("send_message", {}), /no permitida/);
  await assert.rejects(llamar("delete_contacts", {}), /no permitida/);
  assert.deepEqual(await llamar("get_conversation", { contact_id: 1 }), { messages: [] });
  assert.deepEqual(pedidos, ["initialize", "notifications/initialized", "get_conversation"]);
  const mal = clienteLucidbot("secreto", (async () => new Response("no", { status: 401 })) as unknown as typeof fetch);
  await assert.rejects(mal("get_conversation", {}), (e: Error) => /401/.test(e.message) && !e.message.includes("secreto"));
});
test("elige la cuenta vinculada, o la única que haya", () => {
  assert.equal(elegirCuenta({ accounts: [{ account_id: "11" }, { account_id: "22" }] }, "22"), "22");
  assert.equal(elegirCuenta([{ id: 7 }], null), "7");
  assert.throws(() => elegirCuenta({ accounts: [{ id: "1" }, { id: "2" }] }, "3"), /2 cuentas/);
});
test("un error de LucidBot se guarda legible pero sin números", async () => {
  const f = (async (_: string, o: RequestInit) => {
    const b = JSON.parse(String(o.body)) as { id?: number; method: string };
    if (b.id === undefined) return new Response(null, { status: 202 });
    const result = b.method === "initialize" ? {} : { isError: true, content: [{ type: "text", text: "Contact 3001234567 not found in account_id 55." }] };
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: b.id, result }), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  await assert.rejects(clienteLucidbot("t", f)("get_conversation", {}), (e: Error) => e instanceof ErrorHerramienta && e.message === "LucidBot: Contact # not found in account_id #.");
});
test("encuentra el texto anidado y, si no hay, deja la forma sin valores", () => {
  const ms = parsearConversacion({ messages: [
    { id: 1, direction: "in", created_at: "2026-12-29T15:00:00Z", payload: { type: "text", data: { message_text: "Hola" } } },
    { id: 2, direction: "out", created_at: "2026-12-29T15:01:00Z", parts: [{ type: "text", value: "Buenas" }] },
  ] });
  assert.deepEqual(ms.map((m) => m.texto), ["Hola", "Buenas"]);
  assert.equal(claves({ id: 1, raro: { x: "Juan" }, l: [{ y: 2 }] }), "{id:number,raro:{x:string},l:[{y:number}]}");
});
