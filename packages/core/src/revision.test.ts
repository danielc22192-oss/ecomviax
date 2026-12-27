import test from "node:test";
import assert from "node:assert/strict";
import { causaFaltaEnDropi, proximaRevision } from "./revision.ts";

const iso = (s: string) => proximaRevision(new Date(s)).toISOString();
test("proximaRevision: 9, 14 y 17 hora Colombia", () => {
  assert.equal(iso("2026-12-27T06:00:00Z"), "2026-12-27T14:00:00.000Z"); // 01:00 → 09:00
  assert.equal(iso("2026-12-27T14:00:00Z"), "2026-12-27T19:00:00.000Z"); // 09:00 exacto → 14:00
  assert.equal(iso("2026-12-27T19:30:00Z"), "2026-12-27T22:00:00.000Z"); // 14:30 → 17:00
  assert.equal(iso("2026-12-27T22:00:00Z"), "2026-12-28T14:00:00.000Z"); // 17:00 → mañana 09:00
  assert.equal(iso("2026-12-31T23:00:00Z"), "2027-01-01T14:00:00.000Z"); // cambio de año
});
test("causaFaltaEnDropi", () => {
  assert.match(causaFaltaEnDropi({ tieneTelefono: false, hayPedidoDropiMismoTelefono: false }), /Sin teléfono/);
  assert.match(causaFaltaEnDropi({ tieneTelefono: true, hayPedidoDropiMismoTelefono: true }), /otro total/);
  assert.match(causaFaltaEnDropi({ tieneTelefono: true, hayPedidoDropiMismoTelefono: false }), /Aún no/);
});
