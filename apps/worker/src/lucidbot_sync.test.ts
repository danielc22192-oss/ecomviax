import test from "node:test";
import assert from "node:assert/strict";
import { aElementos, leerCatalogo, lectorHttp } from "./lucidbot_sync.js";

test("aElementos acepta id numérico o texto y name/nombre; ignora lo raro", () => {
  assert.deepEqual(aElementos([{ id: 1, name: "Novedad" }, { id: "2", nombre: "Oficina" }, { id: 3 }, null, "x"]),
    [{ id: "1", nombre: "Novedad" }, { id: "2", nombre: "Oficina" }]);
  assert.deepEqual(aElementos({ no: "lista" }), []);
});
test("leerCatalogo pide solo las tres rutas de lectura", async () => {
  const pedidas: string[] = [];
  const c = await leerCatalogo(async (r) => { pedidas.push(r); return [{ id: 1, name: r }]; });
  assert.deepEqual(pedidas, ["/accounts/tags", "/accounts/flows", "/accounts/custom_fields"]);
  assert.equal(c.flujo[0]!.nombre, "/accounts/flows");
});
test("lectorHttp usa GET con el token en la cabecera y falla con errores HTTP", async () => {
  let visto: { url: string; init: RequestInit } | undefined;
  const ok = lectorHttp("https://x.test/api/", "tok", (async (url: string, init: RequestInit) => { visto = { url, init }; return new Response("[]", { status: 200 }); }) as never);
  await ok("/accounts/tags");
  assert.equal(visto!.url, "https://x.test/api/accounts/tags");
  assert.equal(visto!.init.method, "GET");
  assert.equal((visto!.init.headers as Record<string, string>)["X-ACCESS-TOKEN"], "tok");
  const mal = lectorHttp("https://x.test/api", "tok", (async () => new Response("", { status: 401 })) as never);
  await assert.rejects(mal("/accounts/tags"), /401/);
});
