// Pruebas de integración de la Fase 08 (mensajería simulada con aprobación humana). Se omiten sin las variables de prueba.
import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { crearMensajeriaReal, crearMensajeriaSimulada } from "@ecomviax/core";
import { crearPool } from "./db.js";
import { despacharMensajes } from "./mensajeria.js";

const adminUrl = process.env.TEST_ADMIN_URL;
const workerUrl = process.env.TEST_WORKER_URL;
const omitir = !adminUrl || !workerUrl;
const A = "00000000-0000-0000-0000-0000000008a0";
const B = "00000000-0000-0000-0000-0000000008b0";
const DUENO = "00000000-0000-0000-0000-0000000008a1";
const OPERADOR = "00000000-0000-0000-0000-0000000008a2";
const LECTOR = "00000000-0000-0000-0000-0000000008a3";
const DUENO_B = "00000000-0000-0000-0000-0000000008b1";

test("Fase 08: mensajería simulada con aprobación humana", { skip: omitir }, async (t) => {
  const admin = new pg.Pool({ connectionString: adminUrl, max: 3 });
  const pool = crearPool(workerUrl!);
  const q = async (s: string, p: unknown[] = []) => (await admin.query(s, p)).rows;
  /** Ejecuta SQL como un usuario autenticado (JWT ficticio) dentro de una transacción. */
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
    await q("delete from public.mensajes where company_id in ($1,$2)", [A, B]);
    for (const tb of ["aprobaciones", "acciones", "plantillas_mensaje", "pedido_historial", "pedidos"]) await q(`delete from public.${tb} where company_id in ($1,$2)`, [A, B]);
  };
  await q("insert into auth.users (id,email) values ($1,'d8@ficticio.test'),($2,'o8@ficticio.test'),($3,'l8@ficticio.test'),($4,'b8@ficticio.test') on conflict do nothing", [DUENO, OPERADOR, LECTOR, DUENO_B]);
  await q("insert into public.empresas (id,nombre) values ($1,'A8'),($2,'B8') on conflict do nothing", [A, B]);
  await q("insert into public.miembros (company_id,user_id,rol) values ($1,$2,'propietario'),($1,$3,'operador'),($1,$4,'lector'),($5,$6,'propietario') on conflict do nothing", [A, DUENO, OPERADOR, LECTOR, B, DUENO_B]);
  await limpiar();
  await q("select app.sembrar_plantillas($1)", [A]);
  const pedido = (await q(
    `insert into public.pedidos (company_id, proveedor, id_externo, estado, estado_externo, total, cliente_nombre, creado_externo, actualizado_externo)
     values ($1,'dropi','SIM-9','en_transito','EN_TRANSITO',1000,'Cliente Ficticio Uno',now(),now()) returning id`, [A]))[0].id;
  const plantilla = (await q("select id from public.plantillas_mensaje where company_id=$1 and nombre='Estado del pedido'", [A]))[0].id;
  const proponer = async (uid: string) => (await como(uid, "select public.proponer_mensaje($1,$2) as id", [pedido, plantilla]))[0].id as string;
  const estadoMsg = async (id: string) => (await q("select estado from public.mensajes where id=$1", [id]))[0].estado as string;

  try {
    let msg = "";
    await t.test("un operador propone y el texto sale de la plantilla; un lector no puede", async () => {
      msg = await proponer(OPERADOR);
      const m = (await q("select estado, texto, simulado from public.mensajes where id=$1", [msg]))[0];
      assert.equal(m.estado, "pendiente_aprobacion");
      assert.equal(m.texto, "Hola Cliente Ficticio Uno, tu pedido SIM-9 está en estado: en_transito.");
      assert.equal(m.simulado, true);
      await assert.rejects(proponer(LECTOR), /sin permiso/);
      await assert.rejects(proponer(DUENO_B), /sin permiso/);   // otra empresa: sin rol, debe rechazarse
    });

    await t.test("proponer de nuevo el mismo día no duplica", async () => {
      assert.equal(await proponer(OPERADOR), msg);
      assert.equal((await q("select count(*)::int n from public.mensajes where company_id=$1", [A]))[0].n, 1);
    });

    await t.test("sin aprobación no se envía nada", async () => {
      const prov = crearMensajeriaSimulada();
      assert.deepEqual(await despacharMensajes(pool, A, prov), { enviados: 0, cerrados: 0 });
      assert.equal(prov.enviados.length, 0);
    });

    await t.test("el operador y otra empresa no pueden aprobar", async () => {
      const accion = (await q("select accion_id from public.mensajes where id=$1", [msg]))[0].accion_id;
      await assert.rejects(como(OPERADOR, "select public.decidir_accion($1, true)", [accion]), /no encontrada/);
      await assert.rejects(como(DUENO_B, "select public.decidir_accion($1, true)", [accion]), /no encontrada/);
    });

    await t.test("el propietario aprueba, se envía una sola vez y queda registrado", async () => {
      const accion = (await q("select accion_id from public.mensajes where id=$1", [msg]))[0].accion_id;
      await como(DUENO, "select public.decidir_accion($1, true)", [accion]);
      const prov = crearMensajeriaSimulada();
      assert.deepEqual(await despacharMensajes(pool, A, prov), { enviados: 1, cerrados: 0 });
      assert.equal(prov.enviados[0]!.texto, "Hola Cliente Ficticio Uno, tu pedido SIM-9 está en estado: en_transito.");
      assert.equal(await estadoMsg(msg), "enviado");
      assert.deepEqual(await despacharMensajes(pool, A, prov), { enviados: 0, cerrados: 0 });
      assert.equal(prov.enviados.length, 1);
    });

    await t.test("un mensaje rechazado no se envía", async () => {
      await q("update public.acciones set clave_idempotencia = null where company_id=$1", [A]);   // permite una segunda propuesta en la prueba
      const otro = await proponer(OPERADOR);
      const accion = (await q("select accion_id from public.mensajes where id=$1", [otro]))[0].accion_id;
      await como(DUENO, "select public.decidir_accion($1, false)", [accion]);
      const prov = crearMensajeriaSimulada();
      assert.deepEqual(await despacharMensajes(pool, A, prov), { enviados: 0, cerrados: 1 });
      assert.equal(await estadoMsg(otro), "rechazado");
      assert.equal(prov.enviados.length, 0);
    });

    await t.test("un mensaje aprobado pero editado después no se envía (huella)", async () => {
      await q("update public.acciones set clave_idempotencia = null where company_id=$1", [A]);
      const otro = await proponer(OPERADOR);
      const accion = (await q("select accion_id from public.mensajes where id=$1", [otro]))[0].accion_id;
      await como(DUENO, "select public.decidir_accion($1, true)", [accion]);
      await q("update public.acciones set payload = jsonb_set(payload, '{texto}', '\"texto cambiado\"') where id=$1", [accion]);
      const prov = crearMensajeriaSimulada();
      const r = await despacharMensajes(pool, A, prov);
      assert.equal(r.enviados, 0);
      assert.equal(prov.enviados.length, 0);
    });

    await t.test("la mensajería real se rechaza y el worker no puede editar el texto", async () => {
      await assert.rejects(despacharMensajes(pool, A, crearMensajeriaReal()), /simulada/);
      const c = await pool.connect();
      try {
        await c.query("begin"); await c.query("select app.fijar_empresa($1)", [A]);
        await assert.rejects(c.query("update public.mensajes set texto='x' where id=$1", [msg]), /permission denied/);
      } finally { await c.query("rollback"); c.release(); }
    });
  } finally {
    await limpiar().catch(() => undefined);
    await pool.end(); await admin.end();
  }
});
