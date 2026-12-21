// Pruebas de integración de la Fase 09 (automatizaciones que solo proponen). Se omiten sin las variables de prueba.
import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { crearPool } from "./db.js";
import { evaluarReglas } from "./reglas.js";

const adminUrl = process.env.TEST_ADMIN_URL;
const workerUrl = process.env.TEST_WORKER_URL;
const omitir = !adminUrl || !workerUrl;
const A = "00000000-0000-0000-0000-0000000009a0";
const ahora = new Date("2026-12-21T12:00:00Z");
const hace = (h: number) => new Date(ahora.getTime() - h * 3_600_000).toISOString();

test("Fase 09: automatizaciones", { skip: omitir }, async (t) => {
  const admin = new pg.Pool({ connectionString: adminUrl, max: 3 });
  const pool = crearPool(workerUrl!);
  const q = async (s: string, p: unknown[] = []) => (await admin.query(s, p)).rows;
  const limpiar = async () => {
    await q("delete from public.mensajes where company_id=$1", [A]);
    for (const tb of ["aprobaciones", "acciones", "alertas", "automatizaciones", "plantillas_mensaje", "reglas", "pedido_historial", "pedidos"]) await q(`delete from public.${tb} where company_id=$1`, [A]);
  };
  await q("insert into public.empresas (id,nombre) values ($1,'A9') on conflict do nothing", [A]);
  await limpiar();
  await q("select app.sembrar_reglas($1)", [A]);
  await q("select app.sembrar_plantillas($1)", [A]);
  await q(`insert into public.pedidos (company_id, proveedor, id_externo, estado, estado_externo, total, cliente_nombre, creado_externo, actualizado_externo)
           values ($1,'dropi','SIM-N','novedad','NOVEDAD',1000,'Cliente Ficticio Uno',$2,$3)`, [A, hace(30), hace(20)]);

  try {
    await t.test("las automatizaciones nacen apagadas: la alerta se crea pero no se propone nada", async () => {
      assert.equal((await q("select count(*)::int n from public.automatizaciones where company_id=$1 and activa", [A]))[0].n, 0);
      const r = await evaluarReglas(pool, A, ahora);
      assert.equal(r.propuestos, 0);
      assert.equal((await q("select count(*)::int n from public.mensajes where company_id=$1", [A]))[0].n, 0);
    });

    await t.test("encendida, propone un mensaje pendiente de aprobación (no lo envía) y solo una vez", async () => {
      await q("update public.alertas set estado='resuelta', resuelta_en=now() where company_id=$1", [A]);
      await q("update public.automatizaciones set activa=true where company_id=$1 and regla_tipo='novedad'", [A]);
      const r = await evaluarReglas(pool, A, ahora);
      assert.equal(r.propuestos, 1);
      const m = (await q("select estado, texto from public.mensajes where company_id=$1", [A]))[0];
      assert.equal(m.estado, "pendiente_aprobacion");
      assert.match(m.texto, /novedad con tu pedido SIM-N/);
      const a = (await q("select estado, solicitada_por from public.acciones where company_id=$1", [A]))[0];
      assert.deepEqual(a, { estado: "pendiente_aprobacion", solicitada_por: "automatizacion" });
      assert.equal((await evaluarReglas(pool, A, ahora)).propuestos, 0);
      assert.equal((await q("select count(*)::int n from public.mensajes where company_id=$1", [A]))[0].n, 1);
    });

    await t.test("el worker no puede alterar las automatizaciones ni proponer fuera de su empresa", async () => {
      await assert.rejects(pool.query("update public.automatizaciones set activa=true"), /permission denied/);
      await assert.rejects(pool.query("select app.proponer_mensaje_auto(gen_random_uuid(), gen_random_uuid(), gen_random_uuid())"), /sin empresa fijada/);
    });
  } finally {
    await limpiar().catch(() => undefined);
    await pool.end(); await admin.end();
  }
});
