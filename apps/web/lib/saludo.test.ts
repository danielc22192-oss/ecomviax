import assert from "node:assert/strict";
import { test } from "node:test";
import { nombreDeCorreo } from "./saludo.ts";
import { sumaDiaria } from "./serie.ts";

test("saluda solo cuando el correo parece llevar un nombre", () => {
  assert.equal(nombreDeCorreo("ana.perez@example.com"), "Ana");
  assert.equal(nombreDeCorreo("ventas@example.com"), null);
  assert.equal(nombreDeCorreo("a.b@example.com"), null);
  assert.equal(nombreDeCorreo(undefined), null);
});

test("suma por día en hora de Bogotá y deja en cero los días sin datos", () => {
  const items = [{ fecha: "2026-12-02T03:00:00Z", valor: 10 }, { fecha: "2026-12-01T15:00:00Z", valor: 5 }, { fecha: "2026-12-03T12:00:00Z", valor: 7 }, { fecha: "2026-11-30T12:00:00Z", valor: 99 }];
  assert.deepEqual(sumaDiaria(items, "2026-12-01", "2026-12-04"), [15, 0, 7, 0]);
});
