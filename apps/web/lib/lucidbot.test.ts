import test from "node:test";
import assert from "node:assert/strict";
import { etiquetasEn, filasDe, metricas, type EventoLb } from "./lucidbot.ts";

const ev = (c: string | null, tag: string): EventoLb => ({ recibido_en: "2026-12-22T12:00:00Z", contacto_id: c, payload: { event: "tag_applied", tag: { name: tag } } });

test("etiquetasEn distingue Novedad de Novedad solucionada", () => {
  assert.deepEqual(etiquetasEn({ tag: "Novedad solucionada" }), ["Novedad solucionada"]);
  assert.deepEqual(etiquetasEn({ tag: "Novedad" }), ["Novedad"]);
  assert.deepEqual(etiquetasEn({ x: "nada que ver" }), []);
});
test("metricas calcula porcentajes por contacto, sin repetir", () => {
  const m = metricas([ev("1", "Novedad"), ev("1", "Novedad"), ev("2", "Novedad"), ev("1", "Novedad solucionada"),
    ev("3", "Error al responder"), ev("4", "Entregado"), ev("5", "Devuelto"), ev("4", "Entregado")]);
  assert.equal(m.contactos, 5); assert.equal(m.novedades, 2); assert.equal(m.solucionadas, 1);
  assert.equal(m.pctNovedades, 50); assert.equal(m.pctEntrega, 50); assert.equal(m.fallas, 1); assert.equal(m.efectividad, 80);
});
test("sin avisos no inventa porcentajes", () => {
  const m = metricas([]);
  assert.equal(m.efectividad, null); assert.equal(m.pctNovedades, null); assert.equal(m.pctEntrega, null);
});
test("filasDe lista solo el grupo pedido", () => {
  const f = filasDe([ev("1", "Oficina"), ev("2", "Reparto")], "atencion");
  assert.equal(f.length, 1); assert.equal(f[0]!.contacto, "1");
});
