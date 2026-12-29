import test from "node:test";
import assert from "node:assert/strict";
import { centro, faltaPlantilla, type ContactoConf } from "./confirmacion.ts";

const p = { id_externo: "1", estado_externo: "PENDIENTE", creado_externo: "2026-12-17T16:00:00Z" };
const c = (x: Partial<ContactoConf> = {}): ContactoConf => ({ nombre: "Ana", etiquetas: [], ultimo_enviado: null, ultima_interaccion: null, textos: null, ...x });
const op = (pipeline: string, etapa: string, cuando = "2026-12-17T15:00:00Z") => ({ pipeline, etapa, creada_en: cuando, actualizada_en: cuando });
const estados = (r: ReturnType<typeof centro>) => r.pasos.map((x) => x.estado).join(" ");

test("sin contacto en LucidBot no se inventa nada: queda en duda y se ofrece la plantilla", () => {
  const r = centro(p, null, [], []);
  assert.equal(r.veredicto, "sin_datos"); assert.equal(estados(r), "duda duda duda duda ok"); assert.ok(faltaPlantilla(r));
});
test("recorrido completo confirmado", () => {
  const r = centro(p, c({ ultima_interaccion: "2026-12-17T15:05:00Z", textos: { "Agrupar mensajes": "Sí", Respuesta: "Listo" } }), [op("Confirmación Landing", "Confirmado"), op("Pedidos - Landing", "Subido a LucidSales")], []);
  assert.equal(r.veredicto, "confirmado"); assert.equal(estados(r), "ok ok ok ok ok"); assert.deepEqual(r.mensaje, { cliente: "Sí", bot: "Listo" }); assert.ok(!faltaPlantilla(r));
});
test("enviado sin respuesta, y respondió sin confirmar", () => {
  assert.equal(centro(p, c({ ultima_interaccion: "2026-12-01T00:00:00Z" }), [op("Confirmación Landing", "Primer mensaje enviado")], []).veredicto, "sin_respuesta");
  assert.equal(centro(p, c({ ultima_interaccion: "2026-12-17T15:10:00Z" }), [op("Confirmación Landing", "Primer mensaje enviado")], []).veredicto, "respondio");
});
test("la etapa del CRM manda sobre la etiqueta, y una compra vieja no cuenta", () => {
  const r = centro(p, c({ etiquetas: ["Pedido subido LucidSales"] }), [op("Pedidos - Landing", "Error al subir LucidSales")], []);
  assert.equal(r.pasos[3]!.estado, "falla"); assert.equal(r.veredicto, "falla");
  assert.equal(centro(p, c(), [op("Confirmación Landing", "Confirmado", "2026-10-01T00:00:00Z")], []).veredicto, "sin_plantilla");
});
test("una plantilla enviada desde ECOMVIAX cuenta", () => {
  assert.match(centro(p, c(), [], [{ flujo: "Plantilla CON RECAUDO 1 Landing - LucidSales", creado_en: "2026-12-18T00:00:00Z" }]).pasos[0]!.texto, /CON RECAUDO 1 Landing»/);
});
