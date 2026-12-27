import { test } from "node:test";
import assert from "node:assert/strict";
import { detectarOficina } from "./oficina.ts";

test("detecta oficina y transportadora, con tildes y mayúsculas", () => {
  assert.deepEqual(detectarOficina("RECLAMAR EN OFICINA COORDINADORA CALLE 10"), { oficina: true, transportadora: "COORDINADORA" });
  assert.deepEqual(detectarOficina("Cra 5 # 3-2 reclamo en oficina Interrapidísimo"), { oficina: true, transportadora: "INTERRAPIDISIMO" });
  assert.deepEqual(detectarOficina("oficina de Envía en Cali"), { oficina: true, transportadora: "ENVIA" });
});
test("oficina sin transportadora conocida", () => {
  assert.deepEqual(detectarOficina("Reclamar en oficina principal"), { oficina: true, transportadora: null });
});
test("dirección normal o vacía no es oficina", () => {
  assert.deepEqual(detectarOficina("Carrera 86 130 10 AZUL"), { oficina: false, transportadora: null });
  assert.deepEqual(detectarOficina(null), { oficina: false, transportadora: null });
  assert.deepEqual(detectarOficina("Calle 1 Coordinadora Plaza"), { oficina: false, transportadora: null });
});
