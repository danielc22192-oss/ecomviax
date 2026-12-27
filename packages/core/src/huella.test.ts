import { test } from "node:test";
import assert from "node:assert/strict";
import { colorHuella, parsearHuella } from "./huella.ts";

test("parsea la respuesta real de Dropi y no interpreta las etiquetas", () => {
  const h = parsearHuella("buyer_type: Ocasional\nrisk_label: Riesgosa\ndelivery_probability: 0\nreturn_probability: 100");
  assert.deepEqual(h, { tipo: "Ocasional", riesgo: "Riesgosa", entrega: 0, devolucion: 100 });
});
test("teléfono sin huella devuelve null; formato roto falla en voz alta", () => {
  assert.equal(parsearHuella("No se encontró huella digital para ese teléfono"), null);
  assert.throws(() => parsearHuella("algo raro"), /formato/);
});
test("color: verde, ámbar, rojo y gris sin datos", () => {
  assert.equal(colorHuella(85, 5), "verde");
  assert.equal(colorHuella(60, 10), "ambar");
  assert.equal(colorHuella(50, 30), "rojo");
  assert.equal(colorHuella(90, 30), "rojo");
  assert.equal(colorHuella(0, 0), "gris");
  assert.equal(colorHuella(null, null), "gris");
});
