import assert from "node:assert/strict";
import { test } from "node:test";
import { codigoTransportadora, rastrearGuia } from "./rastreo.ts";

const api = (...rs: unknown[]) => {
  const rutas: string[] = [], cuerpos: string[] = [];
  const f = (async (u: string, o: RequestInit) => { rutas.push(u.split("/").at(-1)!); cuerpos.push(String(o.body)); const r = rs.shift(); if (r instanceof Error) throw r; return { json: async () => r }; }) as unknown as typeof fetch;
  return { f, rutas, cuerpos };
};
const rechazo = (code: number) => ({ code: 0, data: { accepted: [], rejected: [{ error: { code } }] } });
const info = (status: string, sub_status: string) => ({ code: 0, data: { accepted: [{ track_info: { latest_status: { status, sub_status }, tracking: { providers: [{ latest_sync_status: "Success", latest_sync_time: "2026-12-29T10:00:00Z",
  events: [{ time_iso: "2026-12-26T09:00:00-05:00", description: "En reparto", location: "Bogotá" }, { time_iso: "2026-12-26T15:00:00-05:00", description: "Dirección errada", location: null }] }] } } }], rejected: [] } });

test("una guía nueva se registra una vez y queda en espera; solo viajan guía y transportadora", async () => {
  const a = api(rechazo(-18019902), { code: 0, data: { accepted: [{ number: "1" }], rejected: [] } });
  assert.deepEqual(await rastrearGuia("123", 100993, "k", a.f), { tipo: "espera" });
  assert.deepEqual(a.rutas, ["gettrackinfo", "register"]);
  assert.equal(a.cuerpos[1], '[{"number":"123","carrier":100993}]');
});
test("una guía ya registrada no vuelve a gastar cupo y trae el motivo, lo más nuevo primero", async () => {
  const a = api(info("DeliveryFailure", "DeliveryFailure_InvalidAddress"));
  const r = await rastrearGuia("123", 100993, "k", a.f);
  assert.deepEqual(a.rutas, ["gettrackinfo"]);
  assert.ok(r.tipo === "ok");
  assert.equal(r.estado, "No se pudo entregar");
  assert.equal(r.motivo, "La dirección está mal o incompleta.");
  assert.equal(r.pasos[0]!.texto, "Dirección errada");
});
test("sin datos aún, sin cupo, clave mala y red caída", async () => {
  assert.equal((await rastrearGuia("1", 1, "k", api(rechazo(-18019909)).f)).tipo, "espera");
  const cupo = await rastrearGuia("1", 1, "k", api(rechazo(-18019902), rechazo(-18019908)).f);
  assert.ok(cupo.tipo === "error" && /cupo/.test(cupo.mensaje));
  const clave = await rastrearGuia("1", 1, "k", api({ code: 401, data: { errors: [{ code: -18010002 }] } }).f);
  assert.ok(clave.tipo === "error" && /clave/.test(clave.mensaje));
  assert.equal((await rastrearGuia("1", 1, "k", api(new Error("red")).f)).tipo, "error");
});
test("códigos de transportadora", () => {
  assert.equal(codigoTransportadora("interrapidisimo"), 100491);
  assert.equal(codigoTransportadora("OTRA"), null);
});
