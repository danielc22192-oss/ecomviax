import assert from "node:assert/strict";
import { test } from "node:test";
import { causaNovedad, cuentaCliente, rastreoDe } from "./novedades.ts";
import { ubicar } from "./ubicar.ts";

const paso = (estado_externo: string, d: string) => ({ estado_externo, ocurrido_en: `2026-12-${d}T12:00:00Z` });

test("los estados claros de Dropi se dan como causa confirmada", () => {
  assert.equal(causaNovedad("RECLAME EN OFICINA").confirmada, true);
  assert.equal(causaNovedad("EN ESPERA DE RUTA DOMESTICA").confirmada, true);
  assert.equal(causaNovedad("INTENTO DE ENTREGA").confirmada, false);
});
test("NOVEDAD a secas usa el paso anterior y nunca se da por confirmada", () => {
  const c = causaNovedad("NOVEDAD", [paso("NOVEDAD", "26"), paso("EN REPARTO", "22"), paso("NOVEDAD", "23"), paso("EN REPARTO", "24")]);
  assert.equal(c.titulo, "Falló la entrega en reparto");
  assert.match(c.texto, /2 novedades/);
  assert.equal(c.confirmada, false);
  assert.equal(causaNovedad("NOVEDAD", [paso("NOVEDAD SOLUCIONADA", "22"), paso("NOVEDAD", "29")]).titulo, "La novedad volvió a aparecer");
  assert.equal(causaNovedad("NOVEDAD").titulo, "Dropi no dice el motivo");
  assert.equal(causaNovedad(null).titulo, "Causa sin identificar");
});
test("cuenta del cliente", () => {
  assert.deepEqual(cuentaCliente(["entregado", "devuelto", "novedad", "cancelado", "entregado"].map((estado) => ({ estado }))),
    { total: 5, entregados: 2, devueltos: 1, cancelados: 1, enCurso: 1 });
});
test("rastreo solo para transportadoras con página verificada", () => {
  assert.equal(rastreoDe("coordinadora", "123")?.url.endsWith("?guia=123"), true);
  assert.equal(rastreoDe("VELOCES", "1"), null);
  assert.equal(rastreoDe(null, null), null);
});
test("ubicar no adivina entre municipios con el mismo nombre", () => {
  const sa = ubicar("San Andres");
  assert.equal(sa.tipo, "varias");
  assert.equal(ubicar("MARMATO").tipo, "exacta");
  assert.equal(ubicar("RIONEGRO (ANT)").tipo, "exacta");
  assert.equal(ubicar("Tolu").tipo, "exacta");
  assert.match((ubicar("Doradal") as { nota?: string }).nota ?? "", /Puerto Triunfo/);
  assert.equal(ubicar("No existe").tipo, "sin_ubicar");
  assert.equal(ubicar(null).tipo, "sin_ubicar");
});
