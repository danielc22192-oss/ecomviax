import { test } from "node:test";
import assert from "node:assert/strict";
import { sugerirCaso, type PedidoParaCaso } from "./index.ts";

const ahora = new Date("2026-12-21T12:00:00Z");
const hace = (h: number) => new Date(ahora.getTime() - h * 3_600_000).toISOString();
const p = (o: Partial<PedidoParaCaso>): PedidoParaCaso => ({ idExterno: "SIM-1", estado: "en_transito", guia: "G1", transportadora: "COORDINADORA", creadoExterno: hace(200), actualizadoExterno: hace(10), ...o });

test("pendiente sin guía: caso desde 24 h, urgente desde 72 h", () => {
  assert.equal(sugerirCaso(p({ estado: "pendiente", guia: null, creadoExterno: hace(20) }), ahora), null);
  assert.equal(sugerirCaso(p({ estado: "pendiente", guia: null, creadoExterno: hace(30) }), ahora)!.urgencia, "media");
  assert.equal(sugerirCaso(p({ estado: "confirmado", guia: null, creadoExterno: hace(80) }), ahora)!.urgencia, "alta");
});
test("sin movimiento: 24 h media, 72 h alta, antes de 24 h nada", () => {
  assert.equal(sugerirCaso(p({}), ahora), null);
  assert.equal(sugerirCaso(p({ actualizadoExterno: hace(30) }), ahora)!.urgencia, "media");
  const c = sugerirCaso(p({ actualizadoExterno: hace(75) }), ahora)!;
  assert.equal(c.urgencia, "alta"); assert.match(c.solucion, /COORDINADORA/);
});
test("novedad antigua genera caso de tipo novedad; los pedidos finales nunca", () => {
  assert.equal(sugerirCaso(p({ estado: "novedad", actualizadoExterno: hace(40) }), ahora)!.tipo, "novedad");
  for (const estado of ["entregado", "devuelto", "cancelado"] as const) assert.equal(sugerirCaso(p({ estado, actualizadoExterno: hace(500) }), ahora), null);
});
test("el pedido con guía en estado inicial se evalúa por movimiento, no por guía", () => {
  assert.equal(sugerirCaso(p({ estado: "en_preparacion", guia: "G2", actualizadoExterno: hace(5) }), ahora), null);
});

import { motivoRecomendado, mensajeCas, instruccionClaude } from "./index.ts";
test("motivo recomendado y mensaje del CAS", () => {
  assert.equal(motivoRecomendado(p({ estado: "pendiente", guia: null, creadoExterno: hace(80) }), ahora), "pendiente");
  assert.equal(motivoRecomendado(p({ estado: "novedad", actualizadoExterno: hace(30) }), ahora), "transportadora");
  assert.equal(motivoRecomendado(p({ actualizadoExterno: hace(300) }), ahora), "indemnizacion");
  assert.equal(motivoRecomendado(p({ actualizadoExterno: hace(30) }), ahora), "sin_movimiento");
  const m = mensajeCas("indemnizacion", p({ actualizadoExterno: hace(300) }), ahora);
  assert.match(m, /SIM-1 con guía G1/); assert.match(m, /12 día\(s\)/); assert.match(m, /indemnización/);
  assert.match(instruccionClaude(p({}), m), /espera mi confirmación/);
});
