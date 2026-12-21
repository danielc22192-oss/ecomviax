// Pruebas de integración de la Fase 07 (reglas y alertas). Se omiten sin TEST_ADMIN_URL / TEST_WORKER_URL.
import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { crearPool } from "./db.js";
import { evaluarReglas } from "./reglas.js";

const adminUrl = process.env.TEST_ADMIN_URL;
const workerUrl = process.env.TEST_WORKER_URL;
const omitir = !adminUrl || !workerUrl;
const A = "00000000-0000-0000-0000-0000000007a0";
const B = "00000000-0000-0000-0000-0000000007b0";
const ahora = new Date("2026-12-21T12:00:00Z");
const hace = (h: number) => new Date(ahora.getTime() - h * 3_600_000).toISOString();

test("Fase 07: reglas y alertas", { skip: omitir }, async (t) => {
  const admin = new pg.Pool({ connectionString: adminUrl, max: 3 });
  const pool = crearPool(workerUrl!);
  const q = async (s: string, p: unknown[] = []) => (await admin.query(s, p)).rows;
  const limpiar = async () => { for (const tb of ["alertas", "reglas", "pedido_historial", "pedidos"]) await q(`delete from public.${tb} where company_id in ($1,$2)`, [A, B]); };
  await q("insert into public.empresas (id,nombre) values ($1,'A7'),($2,'B7') on conflict do nothing", [A, B]);
  await limpiar();
  await q("select app.sembrar_reglas($1)", [A]);
  await q("select app.sembrar_reglas($1)", [B]);
  const pedido = (c: string, id: string, estado: string, creado: string, actualizado: string) => q(
    `insert into public.pedidos (company_id, proveedor, id_externo, estado, estado_externo, total, creado_externo, actualizado_externo)
     values ($1,'dropi',$2,$3,$3,1000,$4,$5)`, [c, id, estado, creado, actualizado]);
  await pedido(A, "P-viejo", "en_transito", hace(100), hace(60));
  await pedido(A, "P-novedad", "novedad", hace(30), hace(20));
  await pedido(A, "P-ok", "en_transito", hace(10), hace(2));
  await pedido(A, "P-entregado", "entregado", hace(200), hace(150));
  await pedido(B, "P-viejo-B", "en_transito", hace(100), hace(60));

  try {
    await t.test("sembrar reglas es idempotente", async () => {
      await q("select app.sembrar_reglas($1)", [A]);
      assert.equal((await q("select count(*)::int n from public.reglas where company_id=$1", [A]))[0].n, 3);
    });

    await t.test("crea alertas para lo que incumple y no para lo sano ni lo finalizado", async () => {
      const r = await evaluarReglas(pool, A, ahora);
      assert.equal(r.creadas, 2);
      const ids = (await q("select distinct p.id_externo from public.alertas a join public.pedidos p on p.id=a.pedido_id where a.company_id=$1 order by 1", [A])).map((x) => x.id_externo);
      assert.deepEqual(ids, ["P-novedad", "P-viejo"]);
    });

    await t.test("evaluar de nuevo no duplica", async () => {
      const antes = (await q("select count(*)::int n from public.alertas where company_id=$1", [A]))[0].n;
      const r = await evaluarReglas(pool, A, ahora);
      assert.equal(r.creadas, 0);
      assert.equal((await q("select count(*)::int n from public.alertas where company_id=$1", [A]))[0].n, antes);
    });

    await t.test("una alerta reconocida no se vuelve a crear y la resuelta sí se cierra sola", async () => {
      await q("update public.alertas set estado='reconocida' where company_id=$1", [A]);
      assert.equal((await evaluarReglas(pool, A, ahora)).creadas, 0);
      await q("update public.pedidos set estado='entregado', estado_externo='ENTREGADO' where company_id=$1 and id_externo='P-viejo'", [A]);
      const r = await evaluarReglas(pool, A, ahora);
      assert.ok(r.resueltas >= 1);
      assert.equal((await q("select count(*)::int n from public.alertas a join public.pedidos p on p.id=a.pedido_id where a.company_id=$1 and p.id_externo='P-viejo' and a.estado<>'resuelta'", [A]))[0].n, 0);
    });

    await t.test("una regla pausada no alerta y cierra sus alertas", async () => {
      await q("update public.reglas set activa=false where company_id=$1", [A]);
      await evaluarReglas(pool, A, ahora);
      assert.equal((await q("select count(*)::int n from public.alertas where company_id=$1 and estado<>'resuelta'", [A]))[0].n, 0);
    });

    await t.test("las empresas no se mezclan", async () => {
      await evaluarReglas(pool, B, ahora);
      assert.equal((await q("select count(*)::int n from public.alertas where company_id=$1", [B]))[0].n >= 1, true);
      const veB = await pool.query("select count(*)::int n from public.alertas");
      assert.equal(veB.rows[0].n, 0, "sin contexto no ve nada");
    });

    await t.test("el worker no puede cambiar el mensaje de una alerta", async () => {
      const id = (await q("select id from public.alertas where company_id=$1 limit 1", [B]))[0].id;
      const c = await pool.connect();
      try {
        await c.query("begin"); await c.query("select app.fijar_empresa($1)", [B]);
        await assert.rejects(c.query("update public.alertas set mensaje='x' where id=$1", [id]), /permission denied/);
      } finally { await c.query("rollback"); c.release(); }
    });
  } finally {
    await limpiar().catch(() => undefined);
    await pool.end(); await admin.end();
  }
});
