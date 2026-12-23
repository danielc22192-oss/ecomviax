import test from "node:test";
import assert from "node:assert/strict";
import { consejos, metricas, porPipeline, situacion, type Contacto } from "./lucidbot.ts";
import { periodoDe } from "./periodo.ts";

const AHORA = Date.parse("2026-12-22T12:00:00Z");
const hace = (min: number | null) => (min === null ? null : new Date(AHORA - min * 60_000).toISOString());
const c = (id: string, enviado: number | null, inter: number | null, ...etiquetas: string[]): Contacto =>
  ({ id_externo: id, nombre: "", etiquetas, ultimo_enviado: hace(enviado), ultima_interaccion: hace(inter), actividad_en: null });

test("situacion compara el último mensaje enviado con la última interacción", () => {
  assert.equal(situacion(c("1", 10, 60), AHORA), "atendido");
  assert.equal(situacion(c("1", 60, 10), AHORA), "sin_respuesta");
  assert.equal(situacion(c("1", null, 10), AHORA), "sin_respuesta");
  assert.equal(situacion(c("1", 60, 2), AHORA), "atendido");       // recién escribió
  assert.equal(situacion(c("1", null, null), AHORA), "sin_mensaje");
});
test("metricas: efectividad = atendidos / contactos; sin datos es null, nunca 100", () => {
  const m = metricas([c("1", 1, 9), c("2", 90, 30), c("3", null, null), c("4", 1, 9, "Error al responder")], AHORA);
  assert.deepEqual(m, { contactos: 4, atendidos: 2, sinRespuesta: 1, sinMensaje: 1, fallas: 1, efectividad: 50 });
  assert.equal(metricas([]).efectividad, null);
  assert.equal(metricas([...Array.from({ length: 299 }, (_, i) => c(String(i), 1, 9)), c("x", 90, 30)], AHORA).efectividad, 99);   // no redondea a 100
});
test("porPipeline solo cuenta contactos del periodo", () => {
  const p = porPipeline([{ pipeline: "P", etapa: "Nueva", contacto_id: "1" }, { pipeline: "P", etapa: "", contacto_id: "2" }, { pipeline: "P", etapa: "Nueva", contacto_id: "99" }],
    [c("1", 1, 9), c("2", 90, 30)], AHORA);
  assert.equal(p[0]!.total, 2); assert.equal(p[0]!.efectividad, 50); assert.equal(p[0]!.etapas.length, 2);
});
test("consejos sale solo de los datos: sin problemas no aconseja nada", () => {
  assert.deepEqual(consejos([c("1", 1, 9)], [], AHORA), []);
  const r = consejos([c("1", 5000, 180), c("2", 1, 9, "Novedad"), c("3", 1, 9, "Novedad", "Novedad solucionada")], [], AHORA);
  assert.equal(r.length, 2); assert.match(r[0]!.titulo, /1 contacto$/); assert.match(r[0]!.detalle, /3 h/); assert.match(r[1]!.titulo, /novedad de 1/);
});
test("periodoDe: mes en curso por defecto en Bogotá y fechas invertidas corregidas", () => {
  const p = periodoDe(undefined, undefined, Date.parse("2026-12-23T03:00:00Z"));
  assert.deepEqual([p.desde, p.hasta, p.limiteSup, p.esMesActual], ["2026-12-01", "2026-12-22", "2026-12-23", true]);
  assert.equal(periodoDe("2026-12-10", "2026-12-02").desde, "2026-12-02");
});
