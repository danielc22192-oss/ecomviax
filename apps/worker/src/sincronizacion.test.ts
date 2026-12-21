// Pruebas de integración de la Fase 06 (datos simulados). Mismas variables que integracion.test.ts; sin ellas se omiten.
import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { crearProveedorSimulado, crearProveedorReal } from "@ecomviax/core";
import { conEmpresa, crearPool } from "./db.js";
import { sincronizarPedidos, manejadoresSincronizacion } from "./sincronizacion.js";
import { procesarEmpresa } from "./runner.js";

const adminUrl = process.env.TEST_ADMIN_URL;
const workerUrl = process.env.TEST_WORKER_URL;
const omitir = !adminUrl || !workerUrl;
const A = "00000000-0000-0000-0000-0000000006a0";
const B = "00000000-0000-0000-0000-0000000006b0";
const ahora = () => new Date("2026-12-21T12:00:00Z");

test("Fase 06: sincronización de pedidos simulados", { skip: omitir }, async (t) => {
  const admin = new pg.Pool({ connectionString: adminUrl, max: 3 });
  const pool = crearPool(workerUrl!);
  const q = async (s: string, p: unknown[] = []) => (await admin.query(s, p)).rows;
  const limpiar = async () => {
    for (const tabla of ["pedido_historial", "pedidos", "sincronizaciones", "conexiones", "trabajos"])
      await q(`delete from public.${tabla} where company_id in ($1,$2)`, [A, B]);
  };
  await q("insert into public.empresas (id,nombre) values ($1,'A6'),($2,'B6') on conflict do nothing", [A, B]);
  await limpiar();
  await q("insert into public.conexiones (company_id, proveedor) values ($1,'dropi'),($2,'dropi')", [A, B]);
  const simulado = (avance = 0) => crearProveedorSimulado({ ahora, avance: () => avance, cantidad: 12 });

  try {
    await t.test("crea pedidos e historial y registra la sincronización", async () => {
      const r = await sincronizarPedidos(pool, A, simulado());
      assert.deepEqual(r, { leidos: 12, creados: 12, actualizados: 0 });
      assert.equal((await q("select count(*)::int n from public.pedidos where company_id=$1", [A]))[0].n, 12);
      assert.ok((await q("select count(*)::int n from public.pedido_historial where company_id=$1", [A]))[0].n >= 12);
      const s = (await q("select estado, leidos, creados from public.sincronizaciones where company_id=$1", [A]))[0];
      assert.deepEqual(s, { estado: "ok", leidos: 12, creados: 12 });
    });

    await t.test("repetir la sincronización es idempotente (no duplica pedidos ni historial)", async () => {
      const antes = (await q("select count(*)::int n from public.pedido_historial where company_id=$1", [A]))[0].n;
      const r = await sincronizarPedidos(pool, A, simulado());
      assert.equal(r.creados, 0);
      assert.equal(r.actualizados, 0);
      assert.equal((await q("select count(*)::int n from public.pedidos where company_id=$1", [A]))[0].n, 12);
      assert.equal((await q("select count(*)::int n from public.pedido_historial where company_id=$1", [A]))[0].n, antes);
    });

    await t.test("un cambio de estado actualiza el pedido y suma historial", async () => {
      const r = await sincronizarPedidos(pool, A, simulado(3));
      assert.ok(r.actualizados > 0);
      assert.equal(r.creados, 0);
      const multi = await q("select pedido_id from public.pedido_historial where company_id=$1 group by 1 having count(*) > 2 limit 1", [A]);
      assert.equal(multi.length, 1);
    });

    await t.test("los datos de una empresa no aparecen en otra", async () => {
      await sincronizarPedidos(pool, B, simulado());
      const veA = await conEmpresa(pool, A, async (c) => (await c.query("select distinct company_id from public.pedidos")).rows);
      assert.deepEqual(veA, [{ company_id: A }]);
      const sinContexto = await pool.query("select count(*)::int n from public.pedidos");
      assert.equal(sinContexto.rows[0].n, 0);
    });

    await t.test("el proveedor real se rechaza y no escribe nada", async () => {
      const antes = (await q("select count(*)::int n from public.sincronizaciones where company_id=$1", [A]))[0].n;
      await assert.rejects(sincronizarPedidos(pool, A, crearProveedorReal()), /simulado/);
      assert.equal((await q("select count(*)::int n from public.sincronizaciones where company_id=$1", [A]))[0].n, antes);
    });

    await t.test("si el proveedor falla, la sincronización queda en 'error' y la cola reintenta", async () => {
      const roto = { ...simulado(), listarPedidos: async () => { throw new Error("proveedor caído"); } };
      await assert.rejects(sincronizarPedidos(pool, A, roto), /caído/);
      const s = await q("select estado, error from public.sincronizaciones where company_id=$1 and estado='error'", [A]);
      assert.equal(s.length, 1);
      assert.match(s[0].error, /caído/);
      // Por la cola: un trabajo cuyo proveedor falla vuelve a 'pendiente' con espera.
      await conEmpresa(pool, A, (c) => c.query("select app.encolar('dropi.sincronizar', '{}', 'sim-falla')"));
      await procesarEmpresa(pool, A, { workerId: "t6", manejadores: manejadoresSincronizacion(pool, () => roto) });
      const tr = (await q("select estado, intentos from public.trabajos where company_id=$1 and clave_idempotencia='sim-falla'", [A]))[0];
      assert.deepEqual(tr, { estado: "pendiente", intentos: 1 });
    });

    await t.test("el trabajo 'dropi.sincronizar' de la cola sincroniza con el proveedor simulado", async () => {
      await q("delete from public.trabajos where company_id=$1", [A]);
      await conEmpresa(pool, A, (c) => c.query("select app.encolar('dropi.sincronizar', '{}', 'sim-ok')"));
      await procesarEmpresa(pool, A, { workerId: "t6", manejadores: manejadoresSincronizacion(pool, () => simulado()) });
      assert.equal((await q("select estado from public.trabajos where company_id=$1 and tipo='dropi.sincronizar'", [A]))[0].estado, "completado");
    });

    await t.test("sin conexión activa no se sincroniza", async () => {
      await q("update public.conexiones set estado='pausada' where company_id=$1", [B]);
      await assert.rejects(sincronizarPedidos(pool, B, simulado()), /sin conexión activa/);
    });
  } finally {
    await limpiar().catch(() => undefined);
    await pool.end(); await admin.end();
  }
});
