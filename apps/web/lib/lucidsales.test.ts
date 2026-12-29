import test from "node:test";
import assert from "node:assert/strict";
import { probarLucidSales } from "./lucidsales.ts";
const json = (v: unknown, status = 200) => (async () => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } })) as typeof fetch;
test("probar Lucid Sales: lee productos con GET y la clave sin Bearer", async () => {
  let visto: RequestInit | undefined;
  const r = await probarLucidSales(" k ", (async (_: string, i: RequestInit) => { visto = i; return new Response('{"data":[1,2]}', { headers: { "content-type": "application/json" } }); }) as unknown as typeof fetch);
  assert.deepEqual(r, { ok: true, productos: 2 }); assert.equal(visto!.method, undefined); assert.equal((visto!.headers as Record<string, string>).Authorization, "k");
});
test("probar Lucid Sales: clave mala, página web en vez de datos y caída", async () => {
  assert.equal((await probarLucidSales("k", json({}, 401))).ok, false);
  assert.equal((await probarLucidSales("k", (async () => new Response("<html>", { headers: { "content-type": "text/html" } })) as typeof fetch)).ok, false);
  assert.equal((await probarLucidSales("k", (async () => { throw new Error("x"); }) as typeof fetch)).ok, false);
});
