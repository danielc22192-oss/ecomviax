import test from "node:test";
import assert from "node:assert/strict";
import { compactar, listarHerramientas } from "./lucidbot_mcp.ts";

test("pide solo initialize y tools/list, sigue la paginación y conserva la sesión", async () => {
  const vistos: string[] = [], sesiones: (string | null)[] = [];
  const f = (async (_: string, o: RequestInit) => {
    const b = JSON.parse(String(o.body)) as { id?: number; method: string; params?: { cursor?: string } }; vistos.push(b.method); sesiones.push(new Headers(o.headers).get("mcp-session-id"));
    if (b.id === undefined) return new Response(null, { status: 202 });
    const result = b.method === "initialize" ? {} : b.params?.cursor ? { tools: [{ name: "b" }] } : { tools: [{ name: "a", description: "x" }], nextCursor: "2" };
    const j = JSON.stringify({ jsonrpc: "2.0", id: b.id, result });
    return b.method === "initialize" ? new Response(j, { headers: { "content-type": "application/json", "mcp-session-id": "s1" } }) : new Response(`event: message\ndata: ${j}\n\n`, { headers: { "content-type": "text/event-stream" } });
  }) as unknown as typeof fetch;
  assert.deepEqual((await listarHerramientas("secreto", f)).map((t) => t.name), ["a", "b"]);
  assert.deepEqual(vistos, ["initialize", "notifications/initialized", "tools/list", "tools/list"]); assert.deepEqual(sesiones, [null, "s1", "s1", "s1"]);
});
test("un rechazo no filtra el permiso", async () => {
  await assert.rejects(listarHerramientas("secreto", (async () => new Response("no", { status: 401 })) as unknown as typeof fetch), (e: Error) => /401/.test(e.message) && !e.message.includes("secreto"));
});
test("guarda solo un resumen: nombres de campos y si solo lee, sin el esquema completo", async () => {
  const f = (async (_: string, o: RequestInit) => {
    const b = JSON.parse(String(o.body)) as { id?: number; method: string };
    if (b.id === undefined) return new Response(null, { status: 202 });
    const result = b.method === "initialize" ? {} : { tools: [{ name: "leer_chat", description: "d", inputSchema: { type: "object", properties: { contacto: { type: "string", description: "x".repeat(5000) } } }, annotations: { readOnlyHint: true } }] };
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: b.id, result }), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  assert.deepEqual(await listarHerramientas("t", f), [{ name: "leer_chat", description: "d", campos: ["contacto"], soloLectura: true }]);
});
test("una lista enorme queda por debajo del límite de la base", () => {
  const grande = Array.from({ length: 3000 }, (_, i) => ({ name: `f${i}`, description: "y".repeat(500), campos: Array.from({ length: 40 }, (_, k) => `campo_${k}`.padEnd(60, "z")), soloLectura: null }));
  const l = compactar(grande);
  assert.equal(l.length, 3000); assert.ok(JSON.stringify(l).length <= 400_000);
});
