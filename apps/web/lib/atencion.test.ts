import test from "node:test";
import assert from "node:assert/strict";
import { canalDe, conversacion, enQueQuedo, familias, mensajeDe, nivelDe, personas, pulso, temasDe, type PedidoDe } from "./atencion.ts";
import type { Contacto } from "./lucidbot.ts";

const AHORA = Date.parse("2026-12-29T18:00:00Z"), antes = (h: number) => new Date(AHORA - h * 3600_000).toISOString();
const c = (x: Partial<Contacto> = {}): Contacto => ({ id_externo: "573000000001", nombre: "Ana", etiquetas: [], ultimo_enviado: antes(50), ultima_interaccion: antes(60), actividad_en: antes(50), ...x });
const pedido = (estado: string, externo: string): PedidoDe => ({ id_externo: "1", estado, estado_externo: externo, transportadora: null, creado_externo: antes(100), actualizado_externo: antes(10) });

test("rayo: falló la IA y sigue esperando; con respuesta posterior baja a espera", () => {
  const a = c({ etiquetas: ["Error al responder"], ultima_interaccion: antes(24 * 20), ultimo_enviado: antes(24 * 21) }), t = temasDe(a, [], null, AHORA);
  assert.deepEqual(t, ["ia", "responder"]); assert.equal(nivelDe(a, t, AHORA), "rayo"); assert.match(enQueQuedo(a, t, AHORA), /Espera hace 20\sdías/);
  const b = c({ etiquetas: ["Error al responder"] }), tb = temasDe(b, [], null, AHORA);
  assert.equal(nivelDe(b, tb, AHORA), "espera"); assert.match(enQueQuedo(b, tb, AHORA), /después sí/);
});
test("una espera vieja sin más problemas no es rayo", () => {
  const a = c({ ultima_interaccion: antes(24 * 20), ultimo_enviado: null }); assert.equal(nivelDe(a, temasDe(a, [], null, AHORA), AHORA), "espera");
  const b = c({ ultima_interaccion: antes(2), ultimo_enviado: null }); assert.equal(nivelDe(b, temasDe(b, [], null, AHORA), AHORA), "rayo");
});
test("oficina y novedad se separan; un pedido en Dropi cierra el fallo de subida", () => {
  assert.deepEqual(temasDe(c(), [], pedido("novedad", "RECLAME EN OFICINA"), AHORA), ["oficina"]);
  assert.deepEqual(temasDe(c(), [], pedido("novedad", "NOVEDAD"), AHORA), ["novedad"]);
  const op = [{ pipeline: "Pedidos - Landing", etapa: "Error al subir LucidSales" }];
  assert.deepEqual(temasDe(c(), op, null, AHORA), ["subir"]); assert.deepEqual(temasDe(c(), op, pedido("entregado", "ENTREGADO"), AHORA), ["entregado"]);
});
test("los rayos van primero", () => {
  const l = personas([c({ id_externo: "1" }), c({ id_externo: "2", ultima_interaccion: antes(1) })], [], () => null, AHORA);
  assert.deepEqual(l.map((p) => p.id), ["2", "1"]);
});
test("solo se muestra texto que llegó; lo demás queda sin texto", () => {
  const base = { ops: [], envios: [], pedidos: [] };
  const sin = conversacion({ ...base, contacto: { ultimo_enviado: antes(3), ultima_interaccion: antes(5), alta_en: null, textos: null }, eventos: [] });
  assert.deepEqual(sin.map((b) => [b.de, b.texto]), [["cliente", null], ["bot", null]]);
  const con = conversacion({ ...base, contacto: { ultimo_enviado: null, ultima_interaccion: antes(5), alta_en: null, textos: null }, eventos: [{ recibido_en: antes(5), payload: { event: "mensaje", de: "cliente", texto: " Hola " } }] });
  assert.deepEqual(con.map((b) => b.texto), ["Hola"]);
  assert.equal(mensajeDe({ recibido_en: antes(1), payload: { event: "otro", texto: "x" } }), null);
});
test("ninguna plantilla se pierde al agrupar", () => {
  const ps = ["Plantilla CON RECAUDO 1", "Mensaje oficina 2", "Mensaje inicial UpSell", "Mensaje dirección errornea", "Mensaje reparto"].map((nombre, i) => ({ id: String(i), nombre }));
  const f = familias(ps); assert.equal(f.flatMap((x) => x.plantillas).length, 5); assert.equal(f.at(-1)!.nombre, "Otras");
});
test("canal: manda el código de LucidBot; sin código solo se reconoce un teléfono", () => {
  assert.equal(canalDe({ id_externo: "573000000001" }), "whatsapp"); assert.equal(canalDe({ id_externo: "1234567890123456" }), "otros");
  assert.equal(canalDe({ id_externo: "1234567890123456", canal: 0 }), "messenger"); assert.equal(canalDe({ id_externo: "1", canal: 10 }), "instagram"); assert.equal(canalDe({ id_externo: "1", canal: 9 }), "otros");
});
test("el pulso pone cada contacto en su tramo e ignora lo viejo", () => {
  const p = pulso([{ ultima_interaccion: antes(1) }, { ultima_interaccion: antes(7) }, { ultima_interaccion: antes(24 * 30) }, { ultima_interaccion: null }], 14, 56, AHORA);
  assert.equal(p.length, 56); assert.equal(p[55], 1); assert.equal(p[54], 1); assert.equal(p.reduce((a, b) => a + b), 2);
});
