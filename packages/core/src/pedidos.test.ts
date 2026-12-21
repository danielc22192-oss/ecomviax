import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizarEstado, crearProveedorSimulado, crearProveedorReal, ESTADOS_PEDIDO } from "./index.ts";

test("normaliza estados generales y por transportadora", () => {
  assert.equal(normalizarEstado("en transito", null), "en_transito");
  assert.equal(normalizarEstado("EN_CENTRO_DE_ACOPIO", "Transportadora A"), "en_transito");
  assert.equal(normalizarEstado("EN_CENTRO_DE_ACOPIO", "TRANSPORTADORA B"), "novedad");
});

test("un estado desconocido pasa a novedad, nunca se inventa", () => {
  assert.equal(normalizarEstado("ALGO_RARO", "TRANSPORTADORA A"), "novedad");
});

test("el proveedor simulado es determinista, ficticio y de solo lectura", async () => {
  const ahora = () => new Date("2026-12-21T12:00:00Z");
  const p = crearProveedorSimulado({ ahora, cantidad: 12 });
  const a = await p.listarPedidos({});
  const b = await p.listarPedidos({});
  assert.deepEqual(a, b);
  assert.equal(p.modo, "simulado");
  assert.equal(a.length, 12);
  assert.ok(a.every((x) => x.idExterno.startsWith("SIM-") && x.clienteNombre.includes("Ficticio")));
  assert.ok(a.every((x) => ESTADOS_PEDIDO.includes(normalizarEstado(x.estadoExterno, x.transportadora))));
  assert.ok(a.every((x) => x.historial.length >= 1));
});

test("al avanzar el tiempo los pedidos cambian de estado", async () => {
  const ahora = () => new Date("2026-12-21T12:00:00Z");
  const antes = await crearProveedorSimulado({ ahora, avance: () => 0 }).listarPedidos({});
  const despues = await crearProveedorSimulado({ ahora, avance: () => 3 }).listarPedidos({});
  assert.ok(antes.some((x, i) => x.estadoExterno !== despues[i]!.estadoExterno));
});

test("el proveedor real no lee nada", async () => {
  await assert.rejects(crearProveedorReal().listarPedidos({}), /no autorizada/);
});
