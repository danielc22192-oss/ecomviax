import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluarRegla, type PedidoParaRegla, type Regla } from "./index.ts";

const ahora = new Date("2026-12-21T12:00:00Z");
const hace = (h: number) => new Date(ahora.getTime() - h * 3_600_000).toISOString();
const pedido = (o: Partial<PedidoParaRegla>): PedidoParaRegla => ({ idExterno: "SIM-1", estado: "en_transito", creadoExterno: hace(100), actualizadoExterno: hace(60), ...o });
const regla = (tipo: Regla["tipo"], horas: number): Regla => ({ tipo, horas, severidad: "media", nombre: "x" });

test("sin movimiento alerta pasado el umbral y no antes", () => {
  assert.match(evaluarRegla(regla("sin_movimiento", 48), pedido({}), ahora)!, /60 h/);
  assert.equal(evaluarRegla(regla("sin_movimiento", 48), pedido({ actualizadoExterno: hace(10) }), ahora), null);
});
test("los pedidos finales nunca generan alertas", () => {
  for (const estado of ["entregado", "devuelto", "cancelado"] as const)
    assert.equal(evaluarRegla(regla("sin_movimiento", 1), pedido({ estado }), ahora), null);
});
test("novedad solo aplica a pedidos con novedad", () => {
  assert.ok(evaluarRegla(regla("novedad", 12), pedido({ estado: "novedad" }), ahora));
  assert.equal(evaluarRegla(regla("novedad", 12), pedido({ estado: "en_transito" }), ahora), null);
});
test("pendiente antiguo mira la fecha de creación y solo estados iniciales", () => {
  assert.ok(evaluarRegla(regla("pendiente_antiguo", 24), pedido({ estado: "pendiente" }), ahora));
  assert.equal(evaluarRegla(regla("pendiente_antiguo", 24), pedido({ estado: "en_transito" }), ahora), null);
});
