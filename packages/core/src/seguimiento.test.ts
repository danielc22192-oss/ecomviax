import { test } from "node:test";
import assert from "node:assert/strict";
import { clasificarSeguimiento, ordenarSeguimiento, posibleCausaDevolucion, rechazoDelDestinatario, mensajeCas, type PedidoParaCaso } from "./index.ts";

const ahora = new Date("2026-12-30T12:00:00Z");
const hace = (h: number) => new Date(ahora.getTime() - h * 3_600_000).toISOString();
const p = (o: Partial<PedidoParaCaso>): PedidoParaCaso => ({ idExterno: "DR-1", estado: "en_transito", guia: "G1", transportadora: "SERVIENTREGA", creadoExterno: hace(500), actualizadoExterno: hace(10), ...o });

test("sin movimiento: transportadora desde 24 h, indemnización desde 10 días", () => {
  assert.equal(clasificarSeguimiento(p({}), [], ahora), null);
  assert.equal(clasificarSeguimiento(p({ actualizadoExterno: hace(60) }), [], ahora)!.tipo, "transportadora");
  const i = clasificarSeguimiento(p({ actualizadoExterno: hace(264) }), [], ahora)!;
  assert.equal(i.tipo, "indemnizacion"); assert.equal(i.etiqueta, "11 d"); assert.equal(i.motivoCas, "indemnizacion");
  assert.match(i.queHacer, /SERVIENTREGA/);
});
test("sin guía todavía no es culpa de la transportadora: no genera caso", () => {
  assert.equal(clasificarSeguimiento(p({ estado: "confirmado", guia: null, creadoExterno: hace(40) }), [], ahora), null);
});
test("si el historial dice que el destinatario se negó a recibir, no hay caso (ni vivo ni devuelto)", () => {
  const h = [{ estado_externo: "CLIENTE SE REHUSÓ A RECIBIR", ocurrido_en: hace(5) }];
  assert.equal(clasificarSeguimiento(p({ estado: "devuelto", actualizadoExterno: hace(100) }), h, ahora), null);
  assert.equal(clasificarSeguimiento(p({ estado: "novedad", actualizadoExterno: hace(100) }), h, ahora), null);
  assert.equal(rechazoDelDestinatario(h), true);
  assert.equal(rechazoDelDestinatario([{ estado_externo: "EN REPARTO", ocurrido_en: hace(1) }]), false);
});
test("devoluciones: solo las de los últimos 30 días, con posible causa solo si el historial da pistas", () => {
  const dev = p({ estado: "devuelto", actualizadoExterno: hace(100) });
  const a = clasificarSeguimiento(dev, [{ estado_externo: "INTENTO DE ENTREGA FALLIDO", ocurrido_en: hace(150) }], ahora)!;
  assert.equal(a.tipo, "devolucion"); assert.equal(a.tipoCaso, "devolucion"); assert.match(a.posibleCausa!, /intento de entrega fallido/);
  assert.equal(clasificarSeguimiento(dev, [], ahora)!.posibleCausa, null);
  assert.equal(clasificarSeguimiento(p({ estado: "devuelto", actualizadoExterno: hace(24 * 31) }), [], ahora), null);
});
test("entregados y cancelados nunca; la causa de una devolución nunca se afirma como confirmada", () => {
  for (const estado of ["entregado", "cancelado"] as const) assert.equal(clasificarSeguimiento(p({ estado, actualizadoExterno: hace(900) }), [], ahora), null);
  assert.equal(posibleCausaDevolucion([{ estado_externo: "RECHAZADO POR EL CLIENTE", ocurrido_en: hace(1) }]), "En el historial aparece un rechazo del cliente.");
  assert.equal(posibleCausaDevolucion([]), null);
});
test("orden: críticos primero, luego tipo y tiempo; mensaje de devolución sin dar la indemnización por hecha", () => {
  const a = clasificarSeguimiento(p({ idExterno: "A", actualizadoExterno: hace(60) }), [], ahora)!;
  const b = clasificarSeguimiento(p({ idExterno: "B", actualizadoExterno: hace(264) }), [], ahora)!;
  assert.deepEqual(ordenarSeguimiento([a, b]).map((x) => x.tipo), ["indemnizacion", "transportadora"]);
  const m = mensajeCas("devolucion", p({ estado: "devuelto", actualizadoExterno: hace(100) }), ahora);
  assert.match(m, /motivo real de la devolución/); assert.match(m, /Si corresponde/);
});
