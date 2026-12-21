// Pruebas de integración de las Fases 10-12 (casos, resumen, control de costo de IA). Se omiten sin las variables de prueba.
import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { conEmpresa, crearPool } from "./db.js";

const adminUrl = process.env.TEST_ADMIN_URL;
const workerUrl = process.env.TEST_WORKER_URL;
const omitir = !adminUrl || !workerUrl;
const A = "00000000-0000-0000-0000-0000000010a0";
const B = "00000000-0000-0000-0000-0000000010b0";
const DUENO = "00000000-0000-0000-0000-0000000010a1";
const LECTOR = "00000000-0000-0000-0000-0000000010a2";
const DUENO_B = "00000000-0000-0000-0000-0000000010b1";

test("Fases 10-12: casos, resumen y control de costo de IA", { skip: omitir }, async (t) => {
  const admin = new pg.Pool({ connectionString: adminUrl, max: 3 });
  const pool = crearPool(workerUrl!);
  const q = async (s: string, p: unknown[] = []) => (await admin.query(s, p)).rows;
  const como = async (uid: string, sql: string, p: unknown[] = []) => {
    const c = await admin.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: "authenticated" })]);
      await c.query("set local role authenticated");
      const r = await c.query(sql, p);
      await c.query("commit");
      return r.rows;
    } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
  };
  const limpiar = async () => {
    for (const tb of ["ia_consumo", "ia_limites", "caso_notas", "casos", "pedidos"]) await q(`delete from public.${tb} where company_id in ($1,$2)`, [A, B]);
  };
  await q("insert into auth.users (id,email) values ($1,'d10@ficticio.test'),($2,'l10@ficticio.test'),($3,'b10@ficticio.test') on conflict do nothing", [DUENO, LECTOR, DUENO_B]);
  await q("insert into public.empresas (id,nombre) values ($1,'A10'),($2,'B10') on conflict do nothing", [A, B]);
  await q("insert into public.miembros (company_id,user_id,rol) values ($1,$2,'propietario'),($1,$3,'lector'),($4,$5,'propietario') on conflict do nothing", [A, DUENO, LECTOR, B, DUENO_B]);
  await limpiar();
  const ped = async (c: string, id: string, estado: string, h: number) => (await q(
    `insert into public.pedidos (company_id, proveedor, id_externo, estado, estado_externo, total, creado_externo, actualizado_externo)
     values ($1,'dropi',$2,$3,$3,1000,now() - interval '48 hours', now() - ($4 || ' hours')::interval) returning id`, [c, id, estado, String(h)]))[0].id as string;
  const p1 = await ped(A, "P1", "entregado", 0);   // 48 h de entrega
  await ped(A, "P2", "entregado", 24);              // 24 h
  await ped(A, "P3", "devuelto", 10);
  await ped(A, "P4", "en_transito", 1);
  await ped(B, "PB", "entregado", 0);

  try {
    await t.test("el resumen calcula solo sobre la empresa del usuario", async () => {
      const r = (await como(DUENO, "select public.resumen_operacion() as r"))[0].r;
      assert.equal(r.pedidos_total, 4);
      assert.equal(r.entregados, 2);
      assert.equal(Number(r.tasa_entrega), 66.7);          // 2 de 3 cerrados
      assert.equal(Number(r.horas_promedio_entrega), 36);   // (48 + 24) / 2
      assert.equal(Number(r.valor_en_curso), 1000);
      assert.equal((await como(DUENO_B, "select public.resumen_operacion() as r"))[0].r.pedidos_total, 1);
    });

    let caso = "";
    await t.test("abrir caso, anotar y cambiar estado: el lector y otra empresa no pueden", async () => {
      caso = (await como(DUENO, "select public.abrir_caso($1,'devolucion','Cliente pide devolución') as id", [p1]))[0].id;
      await como(DUENO, "select public.anotar_caso($1,'Llamé al cliente')", [caso]);
      await como(DUENO, "select public.cambiar_estado_caso($1,'en_gestion')", [caso]);
      assert.equal((await q("select estado from public.casos where id=$1", [caso]))[0].estado, "en_gestion");
      assert.equal((await q("select count(*)::int n from public.caso_notas where caso_id=$1", [caso]))[0].n, 1);
      await assert.rejects(como(LECTOR, "select public.abrir_caso($1,'otro','No debería')", [p1]), /sin permiso/);
      await assert.rejects(como(LECTOR, "select public.anotar_caso($1,'x')", [caso]), /sin permiso/);
      await assert.rejects(como(DUENO_B, "select public.cambiar_estado_caso($1,'cerrado')", [caso]), /sin permiso/);
      assert.equal((await como(DUENO_B, "select count(*)::int n from public.casos"))[0].n, 0);
    });

    await t.test("los cambios de un caso quedan en la auditoría", async () => {
      assert.ok((await q("select count(*)::int n from public.auditoria where tabla='casos' and company_id=$1", [A]))[0].n >= 2);
    });

    await t.test("IA: se reserva antes de llamar y se bloquea al pasar el tope por agente", async () => {
      const reservar = (agente: string, usd: number) => conEmpresa(pool, A, async (c) =>
        (await c.query<{ id: string | null }>("select app.reservar_costo_ia($1,$2) as id", [agente, usd])).rows[0]!.id);
      const a = await reservar("agente-pedidos", 6);
      assert.ok(a);
      assert.equal(await reservar("agente-pedidos", 5), null, "6 + 5 pasa el tope de 10 por agente");
      assert.ok(await reservar("agente-pedidos", 4), "6 + 4 cabe exactamente");
    });

    await t.test("IA: el tope mensual bloquea a todos los agentes y liberar devuelve el cupo", async () => {
      await q("update public.ia_consumo set estado='liberado' where company_id=$1", [A]);
      const reservar = (agente: string, usd: number) => conEmpresa(pool, A, async (c) =>
        (await c.query<{ id: string | null }>("select app.reservar_costo_ia($1,$2) as id", [agente, usd])).rows[0]!.id);
      assert.ok(await reservar("a1", 10)); assert.ok(await reservar("a2", 10)); assert.ok(await reservar("a3", 10));
      assert.equal(await reservar("a4", 0.01), null, "30 USD mensuales agotados");
      const id = (await q("select id from public.ia_consumo where company_id=$1 and agente='a1'", [A]))[0].id;
      await conEmpresa(pool, A, (c) => c.query("select app.cerrar_costo_ia($1, null)", [id]));   // la llamada no ocurrió: se libera
      assert.ok(await reservar("a4", 5));
    });

    await t.test("IA: el costo real reemplaza al estimado y el worker no escribe consumo directo", async () => {
      const id = (await q("select id from public.ia_consumo where company_id=$1 and agente='a2'", [A]))[0].id;
      await conEmpresa(pool, A, (c) => c.query("select app.cerrar_costo_ia($1, 2.5)", [id]));
      assert.equal(Number((await q("select costo_real_usd from public.ia_consumo where id=$1", [id]))[0].costo_real_usd), 2.5);
      await assert.rejects(conEmpresa(pool, A, (c) => c.query("insert into public.ia_consumo (company_id, agente, costo_estimado_usd) values ($1,'x',0)", [A])), /permission denied/);
      assert.equal((await pool.query("select count(*)::int n from public.ia_consumo")).rows[0].n, 0, "sin contexto no ve nada");
    });
  } finally {
    await limpiar().catch(() => undefined);
    await pool.end(); await admin.end();
  }
});
