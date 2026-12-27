import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { contactosPorHuella, repartir, sinResponder, ventas } from "./atender.ts";

const AHORA = Date.parse("2026-12-26T12:00:00Z"), h = (n: number) => new Date(AHORA - n * 3600_000).toISOString();
const c = (id: string, env: number | null, inter: number | null) => ({ id_externo: id, nombre: "", etiquetas: [], ultimo_enviado: env === null ? null : h(env), ultima_interaccion: inter === null ? null : h(inter), actividad_en: null });

test("sinResponder: último mensaje del cliente, de los últimos 7 días, el que más espera primero", () => {
  assert.deepEqual(sinResponder([c("a", 3, 2), c("b", 60, 50), c("atendido", 1, 2), c("viejo", 300, 200), c("vacio", null, null)], AHORA).map((x) => x.id_externo), ["b", "a"]);
});
test("repartir: oficina se avisa, el resto se resuelve", () => {
  const p = (id: string, estado_externo: string | null) => ({ id, id_externo: id, estado_externo, cliente_nombre: null, cliente_ciudad: null, transportadora: null, guia: null, telefono_hash: null, actualizado_externo: "" });
  const r = repartir([p("1", "RECLAME EN OFICINA"), p("2", "NOVEDAD"), p("3", null)]);
  assert.deepEqual([r.avisar.map((x) => x.id), r.resolver.map((x) => x.id)], [["1"], ["2", "3"]]);
});
test("contactosPorHuella usa los últimos 10 dígitos e ignora ids que no son teléfono", () => {
  const m = contactosPorHuella([{ id_externo: "573001112233" }, { id_externo: "99" }]);
  assert.equal(m.size, 1);
  assert.equal(m.get(createHash("sha256").update("3001112233").digest("hex"))?.id_externo, "573001112233");
});
test("ventas excluye cancelados y devueltos", () => {
  assert.equal(ventas([{ estado: "entregado", total: "100" }, { estado: "novedad", total: 50 }, { estado: "cancelado", total: 9 }, { estado: "devuelto", total: 9 }]), 150);
});
