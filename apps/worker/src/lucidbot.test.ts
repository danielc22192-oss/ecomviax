import test from "node:test";
import assert from "node:assert/strict";
import { claveValida, normalizarEvento } from "./lucidbot.js";

test("claveValida exige igualdad y una clave larga", () => {
  assert.equal(claveValida("a".repeat(24), "a".repeat(24)), true);
  assert.equal(claveValida("b".repeat(24), "a".repeat(24)), false);
  assert.equal(claveValida("corta", "corta"), false);
});
test("normalizarEvento lee campos habituales sin inventar", () => {
  const e = normalizarEvento(JSON.stringify({ event: "conversacion_cerrada", contact: { id: 77 } }))!;
  assert.equal(e.tipo, "conversacion_cerrada"); assert.equal(e.contactoId, "77"); assert.equal(e.huella.length, 64);
});
test("un aviso desconocido se guarda igual y el mismo cuerpo da la misma huella", () => {
  const a = normalizarEvento('{"x":1}')!, b = normalizarEvento('{"x":1}')!;
  assert.equal(a.tipo, "desconocido"); assert.equal(a.contactoId, null); assert.equal(a.huella, b.huella);
});
test("rechaza lo que no es un objeto JSON", () => {
  assert.equal(normalizarEvento("no es json"), null); assert.equal(normalizarEvento("[1]"), null);
});
