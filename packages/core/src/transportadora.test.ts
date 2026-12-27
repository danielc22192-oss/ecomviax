import { test } from "node:test";
import assert from "node:assert/strict";
import { recomendarTransportadora } from "./transportadora.ts";

const h = (t: string, ciudad: string, ok: number, mal: number) =>
  [...Array(ok).fill(0).map(() => ({ transportadora: t, ciudad, entregado: true })), ...Array(mal).fill(0).map(() => ({ transportadora: t, ciudad, entregado: false }))];

test("usa la ciudad cuando hay 3 o más pedidos por transportadora, sin importar tildes ni mayúsculas", () => {
  const hist = [...h("ENVIA", "Bogotá", 2, 2), ...h("COORDINADORA", "BOGOTA", 3, 0), ...h("ENVIA", "Cali", 30, 0)];
  const r = recomendarTransportadora(hist, "bogota");
  assert.deepEqual(r, { transportadora: "COORDINADORA", porcentaje: 100, pedidos: 3, origen: "ciudad" });
});
test("sin datos suficientes en la ciudad usa el ranking general", () => {
  const hist = [...h("ENVIA", "Cali", 13, 7), ...h("COORDINADORA", "Cali", 24, 1)];
  const r = recomendarTransportadora(hist, "Pasto");
  assert.equal(r?.origen, "general");
  assert.equal(r?.transportadora, "COORDINADORA");
  assert.equal(r?.porcentaje, 96);
});
test("sin historial suficiente no recomienda nada", () => {
  assert.equal(recomendarTransportadora(h("ENVIA", "Cali", 5, 1), "Cali")?.origen, "ciudad");
  assert.equal(recomendarTransportadora(h("ENVIA", "Cali", 1, 1), "Pasto"), null);
  assert.equal(recomendarTransportadora([], null), null);
});
