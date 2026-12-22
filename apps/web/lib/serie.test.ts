import test from "node:test";
import assert from "node:assert/strict";
import { periodoAnterior, serieDiaria, variacion } from "./serie.ts";

test("serieDiaria cuenta por día en hora de Bogotá", () => {
  // 2026-12-02T03:00Z es 1 dic 22:00 en Bogotá
  const s = serieDiaria(["2026-12-02T03:00:00Z", "2026-12-01T15:00:00Z", "2026-12-03T12:00:00Z"], "2026-12-01", "2026-12-03");
  assert.deepEqual(s, [2, 0, 1]);
});
test("serieDiaria agrupa cuando hay más días que cubos", () => {
  const s = serieDiaria(["2026-11-01T12:00:00Z", "2026-12-30T12:00:00Z"], "2026-11-01", "2026-12-30", 10);
  assert.equal(s.length, 10); assert.equal(s[0], 1); assert.equal(s[9], 1);
});
test("variacion y periodoAnterior", () => {
  assert.equal(variacion(120, 100), 20); assert.equal(variacion(5, 0), null);
  assert.deepEqual(periodoAnterior("2026-12-01", "2026-12-22"), { desde: "2026-11-09", limiteSup: "2026-12-01" });
});
