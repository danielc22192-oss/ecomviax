// Pruebas de integración de la Fase 06 (datos simulados). Mismas variables que integracion.test.ts; sin ellas se omiten.
import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { crearProveedorSimulado, crearProveedorDropiMcp } from "@ecomviax/core";
import { conEmpresa, crearPool } from "./db.js";
import { sincronizarPedidos, manejadoresSincronizacion, crearProveedorRealParaEmpresa } from "./sincronizacion.js";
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

    await t.test("el proveedor real se rechaza si la empresa no lo activó, y no escribe nada", async () => {
      const antes = (await q("select count(*)::int n from public.sincronizaciones where company_id=$1", [A]))[0].n;
      const real = crearProveedorDropiMcp({ llamar: async () => { throw new Error("no debe llamarse"); } });
      await assert.rejects(sincronizarPedidos(pool, A, real), /no autorizada/);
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

const COLS = "order_id,status,customer_name,customer_phone,city,total,currency,payment_method,shipping_company,rate_type,created_at,tracking_code";
const tabla = (filas: string[]) => `items[${filas.length}]{${COLS}}:\n${filas.map((f) => "  " + f).join("\n")}\ncount: ${filas.length}`;

test("Dropi real (solo lectura): guarda pedidos reales, detecta cambios por estado y se reprograma", { skip: omitir }, async (t) => {
  const admin = new pg.Pool({ connectionString: adminUrl, max: 3 });
  const pool = crearPool(workerUrl!);
  const q = async (s: string, p: unknown[] = []) => (await admin.query(s, p)).rows;
  const R = "00000000-0000-0000-0000-0000000006c0";
  const limpiar = async () => {
    for (const tabla of ["pedido_historial", "pedidos", "sincronizaciones", "conexiones", "trabajos", "dropi_oauth"])
      await q(`delete from public.${tabla} where company_id = $1`, [R]);
  };
  await q("insert into public.empresas (id,nombre) values ($1,'R6') on conflict do nothing", [R]);
  await limpiar();
  let hoy = new Date("2026-12-22T10:00:00Z");
  let filas = [`"9001",PENDIENTE,Cliente Uno,"3000000000",BOGOTA,100000,COP,"",,X,"2026-12-20T08:00:00",""`,
               `"9002",GUIA_GENERADA,Cliente Dos,"",CALI,50000,COP,"",ENVIA,X,"2026-12-19T08:00:00","TRK9"`];
  const proveedor = () => crearProveedorDropiMcp({ ahora: () => hoy, llamar: async (h, a) => { assert.equal(h, "list_orders"); void a; return tabla(filas); } });
  try {
    await t.test("sin conexión real activada, el proveedor real no escribe", async () => {
      await q("insert into public.conexiones (company_id, proveedor) values ($1,'dropi')", [R]);
      await assert.rejects(sincronizarPedidos(pool, R, proveedor()), /no autorizada/);
      assert.equal((await q("select count(*)::int n from public.pedidos where company_id=$1", [R]))[0].n, 0);
    });
    await q("update public.conexiones set modo='real' where company_id=$1", [R]);
    await t.test("con la conexión real guarda pedidos reales (sin teléfono) y marca simulado=false", async () => {
      const r = await sincronizarPedidos(pool, R, proveedor());
      assert.deepEqual(r, { leidos: 2, creados: 2, actualizados: 0 });
      const p = await q("select id_externo, simulado, estado, guia, cliente_nombre from public.pedidos where company_id=$1 order by id_externo", [R]);
      assert.deepEqual(p.map((x) => [x.id_externo, x.simulado, x.estado]), [["9001", false, "pendiente"], ["9002", false, "enviado"]]);
      assert.equal(JSON.stringify(await q("select * from public.pedidos where company_id=$1", [R])).includes("3000000000"), false);
    });
    await t.test("repetir sin cambios no toca nada: la fecha de actualización conserva la del último cambio visto", async () => {
      const antes = (await q("select actualizado_externo from public.pedidos where company_id=$1 and id_externo='9001'", [R]))[0].actualizado_externo;
      hoy = new Date("2026-12-22T12:00:00Z");
      const r = await sincronizarPedidos(pool, R, proveedor());
      assert.equal(r.creados, 0); assert.equal(r.actualizados, 0);
      assert.deepEqual((await q("select actualizado_externo from public.pedidos where company_id=$1 and id_externo='9001'", [R]))[0].actualizado_externo, antes);
    });
    await t.test("un cambio de estado en Dropi actualiza el pedido y suma historial", async () => {
      hoy = new Date("2026-12-23T09:00:00Z");
      filas = [filas[0]!, `"9002",ENTREGADO,Cliente Dos,"",CALI,50000,COP,"",ENVIA,X,"2026-12-19T08:00:00","TRK9"`];
      const r = await sincronizarPedidos(pool, R, proveedor());
      assert.deepEqual(r, { leidos: 2, creados: 0, actualizados: 1 });
      assert.equal((await q("select estado from public.pedidos where company_id=$1 and id_externo='9002'", [R]))[0].estado, "entregado");
      assert.equal((await q("select count(*)::int n from public.pedido_historial h join public.pedidos p on p.company_id = h.company_id and p.id = h.pedido_id where h.company_id=$1 and p.id_externo='9002'", [R]))[0].n, 2);
    });
    await t.test("el manejador real renueva el permiso (rotándolo), lee solo con list_orders y se reprograma a 10 minutos", async () => {
      await q("delete from public.trabajos where company_id=$1", [R]);
      await q("insert into public.dropi_oauth (company_id, client_id, estado) values ($1,'cli-r','conectada')", [R]);
      const sec = (await q("select vault.create_secret('refresh-viejo', 'prueba-r6') as id"))[0].id;
      await q("update public.dropi_oauth set secreto_id=$2 where company_id=$1", [R, sec]);
      const visto: string[] = [];
      const f = (async (url: string, init: { body: string }) => {
        visto.push(url);
        if (url.endsWith("/oauth/token")) {
          assert.match(init.body, /grant_type=refresh_token/); assert.match(init.body, /refresh_token=refresh-viejo/);
          return new Response(JSON.stringify({ access_token: "AT", refresh_token: "refresh-nuevo" }), { status: 200 });
        }
        const c = JSON.parse(init.body);
        if (c.method === "notifications/initialized") return new Response(null, { status: 202 });
        const result = c.method === "initialize" ? {} : { content: [{ type: "text", text: tabla(filas) }] };
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: c.id, result }), { status: 200, headers: { "content-type": "application/json" } });
      }) as unknown as typeof fetch;
      await conEmpresa(pool, R, (c) => c.query("select app.encolar('dropi.sincronizar', '{\"modo\":\"real\"}', 'real-1')"));
      await procesarEmpresa(pool, R, { workerId: "t7", manejadores: manejadoresSincronizacion(pool, undefined, (e) => crearProveedorRealParaEmpresa(pool, e, f)) });
      assert.ok(visto.some((u) => u.endsWith("/oauth/token")));
      assert.equal((await q("select decrypted_secret from vault.decrypted_secrets where id=$1", [sec]))[0].decrypted_secret, "refresh-nuevo");
      const tr = await q("select estado, clave_idempotencia, ejecutar_desde > now() + interval '5 minutes' as futuro from public.trabajos where company_id=$1 and tipo='dropi.sincronizar' order by creado_en", [R]).catch(() => []);
      assert.ok(tr.some((x: { clave_idempotencia: string; futuro: boolean }) => x.clave_idempotencia?.startsWith("dropi-real-auto-") && x.futuro), "debe reprogramarse");
    });
  } finally {
    await limpiar().catch(() => undefined);
    await q("delete from vault.secrets where name='prueba-r6'").catch(() => undefined);
    await pool.end(); await admin.end();
  }
});
