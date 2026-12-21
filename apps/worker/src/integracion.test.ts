// Pruebas de integración de la Fase 04 contra un Postgres con las migraciones aplicadas.
// Variables: TEST_ADMIN_URL (superusuario, solo para preparar datos) y TEST_WORKER_URL (rol restringido, el que usa el worker).
// Sin ellas, las pruebas se omiten.
import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { conEmpresa, crearPool } from "./db.js";
import { ResultadoDesconocido, type Manejador } from "./handlers.js";
import { ejecutarAccion } from "./ejecutor.js";
import { ciclo, procesarEmpresa } from "./runner.js";

const adminUrl = process.env.TEST_ADMIN_URL;
const workerUrl = process.env.TEST_WORKER_URL;
const omitir = !adminUrl || !workerUrl;

const A = "00000000-0000-0000-0000-0000000000a0";
const B = "00000000-0000-0000-0000-0000000000b0";
const USUARIO = "00000000-0000-0000-0000-0000000000a9";
const LECTOR = "00000000-0000-0000-0000-0000000000a8";

const sql = async (admin: pg.Pool, q: string, p: unknown[] = []) => (await admin.query(q, p)).rows;
const estados = async (admin: pg.Pool, company: string) =>
  (await sql(admin, "select estado, count(*)::int n from public.trabajos where company_id=$1 group by 1 order by 1", [company]));

test("Fase 04: cola, eventos, programador y acciones", { skip: omitir }, async (t) => {
  const admin = new pg.Pool({ connectionString: adminUrl, max: 3 });
  const pool = crearPool(workerUrl!);
  const limpiar = async () => {
    await sql(admin, "delete from public.trabajos where company_id in ($1,$2)", [A, B]);
    await sql(admin, "delete from public.acciones where company_id in ($1,$2)", [A, B]);
    await sql(admin, "delete from public.programaciones where company_id in ($1,$2)", [A, B]);
    await sql(admin, "delete from public.limites_empresa where company_id in ($1,$2)", [A, B]);
  };
  // Datos ficticios
  await sql(admin, "insert into auth.users (id,email) values ($1,'p@ficticio.test'),($2,'l@ficticio.test') on conflict do nothing", [USUARIO, LECTOR]);
  await sql(admin, "insert into public.empresas (id,nombre) values ($1,'A'),($2,'B') on conflict do nothing", [A, B]);
  await sql(admin, "insert into public.miembros (company_id,user_id,rol) values ($1,$2,'propietario'),($1,$3,'lector') on conflict do nothing", [A, USUARIO, LECTOR]);
  await limpiar();
  const opciones = (workerId: string, manejadores: Record<string, Manejador>, arriendoSegundos = 300) => ({ workerId, manejadores, arriendoSegundos });
  const encolar = (empresa: string, tipo: string, clave?: string, payload: object = {}) =>
    conEmpresa(pool, empresa, async (c) =>
      (await c.query<{ id: string }>("select app.encolar($1,$2,$3) as id", [tipo, JSON.stringify(payload), clave ?? null])).rows[0]!.id);

  try {
    await t.test("el worker conecta con un rol sin BYPASSRLS", async () => {
      const r = await pool.query("select rolbypassrls, rolsuper from pg_roles where rolname = current_user");
      assert.deepEqual(r.rows[0], { rolbypassrls: false, rolsuper: false });
    });

    await t.test("encolar con la misma clave no duplica", async () => {
      const a = await encolar(A, "verificacion.eco", "k1");
      const b = await encolar(A, "verificacion.eco", "k1");
      assert.equal(a, b);
      assert.equal((await sql(admin, "select count(*)::int n from public.trabajos where company_id=$1", [A]))[0].n, 1);
      await limpiar();
    });

    await t.test("una tarea fallida se reintenta con espera y termina 'muerta' sin duplicarse", async () => {
      const id = await encolar(A, "verificacion.falla");
      await sql(admin, "update public.trabajos set max_intentos = 3 where id=$1", [id]);
      for (let i = 1; i <= 3; i++) {
        await procesarEmpresa(pool, A, opciones("w1", { "verificacion.falla": async () => { throw new Error("x"); } }));
        const [f] = await sql(admin, "select estado, intentos, ejecutar_desde > now() as espera from public.trabajos where id=$1", [id]);
        if (i < 3) { assert.equal(f.estado, "pendiente"); assert.equal(f.espera, true); await sql(admin, "update public.trabajos set ejecutar_desde = now() where id=$1", [id]); }
        else { assert.equal(f.estado, "muerto"); assert.equal(f.intentos, 3); }
      }
      await limpiar();
    });

    await t.test("una caída no pierde trabajos: otro worker lo recupera y el zombi no puede completarlo", async () => {
      const id = await encolar(A, "verificacion.eco");
      // w1 reclama y "se cae" (nunca completa)
      const reclamado = await conEmpresa(pool, A, async (c) => (await c.query("select * from app.reclamar_trabajo('w1', '1 second')")).rows[0]);
      assert.equal(reclamado.id, id);
      assert.equal((await procesarEmpresa(pool, A, opciones("w2", { "verificacion.eco": async () => undefined }))), 0, "aún con arriendo vigente nadie más lo toma");
      await new Promise((r) => setTimeout(r, 1300));
      assert.equal(await procesarEmpresa(pool, A, opciones("w2", { "verificacion.eco": async () => undefined })), 1);
      const [f] = await sql(admin, "select estado, intentos, reservado_por from public.trabajos where id=$1", [id]);
      assert.equal(f.estado, "completado"); assert.equal(f.intentos, 2);
      const tarde = await conEmpresa(pool, A, async (c) => (await c.query("select app.completar_trabajo($1,'w1') as ok", [id])).rows[0].ok);
      assert.equal(tarde, false);
      await limpiar();
    });

    await t.test("límite de concurrencia por empresa", async () => {
      await sql(admin, "insert into public.limites_empresa (company_id, max_trabajos_simultaneos) values ($1, 2)", [A]);
      for (let i = 0; i < 5; i++) await encolar(A, "verificacion.eco");
      const tomados = [];
      for (let i = 0; i < 4; i++) tomados.push(await conEmpresa(pool, A, async (c) => (await c.query("select * from app.reclamar_trabajo('w1')")).rows.length));
      assert.deepEqual(tomados, [1, 1, 0, 0]);
      await limpiar();
    });

    await t.test("dos workers en paralelo procesan cada trabajo exactamente una vez", async () => {
      for (let i = 0; i < 30; i++) await encolar(A, "verificacion.eco");
      const veces = new Map<string, number>();
      const m: Manejador = async (tr) => { veces.set(tr.id, (veces.get(tr.id) ?? 0) + 1); await new Promise((r) => setTimeout(r, 5)); };
      await sql(admin, "insert into public.limites_empresa (company_id, max_trabajos_simultaneos) values ($1, 50)", [A]);
      const [x, y] = await Promise.all([
        procesarEmpresa(pool, A, opciones("wa", { "verificacion.eco": m })),
        procesarEmpresa(pool, A, opciones("wb", { "verificacion.eco": m })),
      ]);
      assert.equal(x + y, 30);
      assert.equal(veces.size, 30);
      assert.ok([...veces.values()].every((n) => n === 1));
      assert.deepEqual(await estados(admin, A), [{ estado: "completado", n: 30 }]);
      await limpiar();
    });

    await t.test("aislamiento: el contexto de B no ve ni reclama trabajos de A", async () => {
      await encolar(A, "verificacion.eco");
      const visibles = await conEmpresa(pool, B, async (c) => (await c.query("select count(*)::int n from public.trabajos")).rows[0].n);
      assert.equal(visibles, 0);
      assert.equal(await conEmpresa(pool, B, async (c) => (await c.query("select * from app.reclamar_trabajo('w1')")).rows.length), 0);
      await assert.rejects(pool.query("select * from app.reclamar_trabajo('w1')"), /sin empresa fijada/);
      await limpiar();
    });

    await t.test("el programador crea el trabajo una sola vez aunque corra varias veces", async () => {
      await sql(admin, "insert into public.programaciones (company_id,tipo,cada,proxima_ejecucion) values ($1,'verificacion.eco','5 minutes', now() - interval '1 minute')", [A]);
      const n = [];
      for (let i = 0; i < 3; i++) n.push(await conEmpresa(pool, A, async (c) => (await c.query("select app.ejecutar_programaciones() as n")).rows[0].n));
      assert.deepEqual(n, [1, 0, 0]);
      assert.equal((await sql(admin, "select count(*)::int n from public.trabajos where company_id=$1", [A]))[0].n, 1);
      const [p] = await sql(admin, "select proxima_ejecucion > now() as futura from public.programaciones where company_id=$1", [A]);
      assert.equal(p.futura, true);
      await limpiar();
    });

    await t.test("un evento queda guardado y genera un solo trabajo", async () => {
      const id = await conEmpresa(pool, A, async (c) => (await c.query("select app.publicar_evento('pedido.creado','{}') as id")).rows[0].id);
      assert.equal((await sql(admin, "select count(*)::int n from public.trabajos where company_id=$1 and clave_idempotencia=$2", [A, `evento:${id}`]))[0].n, 1);
      await assert.rejects(sql(admin, "update public.eventos set tipo='x' where id=$1", [id]), /solo añadir/);
      await limpiar();
      await sql(admin, "alter table public.eventos disable trigger eventos_solo_anadir");
      await sql(admin, "delete from public.eventos where company_id in ($1,$2)", [A, B]);
      await sql(admin, "alter table public.eventos enable trigger eventos_solo_anadir");
    });

    await t.test("ciclo completo: latido y procesamiento de todas las empresas con trabajo", async () => {
      await encolar(A, "verificacion.eco"); await encolar(B, "verificacion.eco");
      const hechos = await ciclo(pool, opciones("wc", { "verificacion.eco": async () => undefined }));
      assert.equal(hechos, 2);
      assert.equal((await sql(admin, "select count(*)::int n from public.latidos_worker where worker_id='wc'"))[0].n, 1);
      await limpiar();
    });

    // --- Ejecutor de acciones (D05) ---
    const proponer = (clave: string, payload: object = { x: 1 }) =>
      conEmpresa(pool, A, async (c) => (await c.query<{ id: string }>("select app.proponer_accion('verificacion.accion',$1,$2,'worker') as id", [JSON.stringify(payload), clave])).rows[0]!.id);
    const decidir = async (usuario: string, accion: string, aprobar: boolean) => {
      const c = await admin.connect();
      try {
        await c.query("begin");
        await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: usuario, role: "authenticated" })]);
        await c.query("set local role authenticated");
        const r = await c.query("select public.decidir_accion($1,$2) as r", [accion, aprobar]);
        await c.query("commit");
        return r.rows[0].r as string;
      } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
    };
    let efectos = 0;
    const efecto = async () => { efectos++; return { ok: true }; };

    await t.test("sin aprobación no se ejecuta nada", async () => {
      const id = await proponer("a1");
      assert.deepEqual(await ejecutarAccion(pool, A, id, efecto), { resultado: "no_ejecutada", motivo: "no_aprobada" });
      assert.equal(efectos, 0);
    });

    await t.test("solo propietario o admin decide; el lector no", async () => {
      const id = await proponer("a2");
      await assert.rejects(decidir(LECTOR, id, true), /no encontrada/);
      assert.equal(await decidir(USUARIO, id, true), "aprobada");
      await assert.rejects(decidir(USUARIO, id, true), /ya fue decidida/);
    });

    await t.test("aprobada se ejecuta una sola vez (un solo uso) y queda auditada", async () => {
      const id = await proponer("a3");
      await decidir(USUARIO, id, true);
      assert.equal((await ejecutarAccion(pool, A, id, efecto)).resultado, "ejecutada");
      assert.equal(efectos, 1);
      assert.deepEqual(await ejecutarAccion(pool, A, id, efecto), { resultado: "no_ejecutada", motivo: "no_aprobada" });
      assert.equal(efectos, 1);
      const aud = await sql(admin, "select count(*)::int n from public.auditoria where company_id=$1 and registro_id=$2 and tabla='acciones'", [A, id]);
      assert.ok(aud[0].n >= 3, "propuesta, aprobación y resultado auditados");
    });

    await t.test("cambiar el contenido después de aprobar bloquea la ejecución (atada a una acción concreta)", async () => {
      const id = await proponer("a4");
      await decidir(USUARIO, id, true);
      await sql(admin, `update public.acciones set payload = '{"x": 999}' where id=$1`, [id]);
      const antes = efectos;
      assert.deepEqual(await ejecutarAccion(pool, A, id, efecto), { resultado: "no_ejecutada", motivo: "huella_distinta" });
      assert.equal(efectos, antes);
      // y el worker no puede cambiar el contenido por su cuenta
      await assert.rejects(conEmpresa(pool, A, (c) => c.query("update public.acciones set payload='{}' where id=$1", [id])), /permission denied/);
    });

    await t.test("la aprobación vence a las 24 h", async () => {
      const id = await proponer("a5");
      await decidir(USUARIO, id, true);
      await sql(admin, "update public.acciones set vence_en = now() - interval '1 second' where id=$1", [id]);
      await sql(admin, "update public.aprobaciones set vence_en = now() - interval '1 second' where accion_id=$1", [id]);
      const antes = efectos;
      assert.deepEqual(await ejecutarAccion(pool, A, id, efecto), { resultado: "no_ejecutada", motivo: "vencida" });
      assert.equal(efectos, antes);
      const v = await proponer("a5b");
      await sql(admin, "update public.acciones set vence_en = now() - interval '1 second' where id=$1", [v]);
      await assert.rejects(decidir(USUARIO, v, true).then((r) => { if (r === "vencida") throw new Error("vencida"); }), /vencida/);
    });

    await t.test("resultado desconocido y worker caído nunca se reintentan solos", async () => {
      const id = await proponer("a6");
      await decidir(USUARIO, id, true);
      const r = await ejecutarAccion(pool, A, id, async () => { throw new ResultadoDesconocido("tiempo agotado"); });
      assert.equal(r.resultado, "resultado_desconocido");
      assert.equal((await ejecutarAccion(pool, A, id, efecto)).resultado, "no_ejecutada");
      // worker se cae durante la ejecución: queda 'ejecutando' y el mantenimiento la marca desconocida
      const id2 = await proponer("a7");
      await decidir(USUARIO, id2, true);
      await conEmpresa(pool, A, (c) => c.query("select app.reservar_ejecucion($1)", [id2]));
      await sql(admin, "update public.acciones set iniciada_en = now() - interval '1 hour' where id=$1", [id2]);
      await conEmpresa(pool, A, (c) => c.query("select app.mantener_acciones()"));
      assert.equal((await sql(admin, "select estado from public.acciones where id=$1", [id2]))[0].estado, "resultado_desconocido");
    });

    await t.test("límite de acciones por hora", async () => {
      await sql(admin, "insert into public.limites_empresa (company_id, max_acciones_por_hora) values ($1, 1) on conflict (company_id) do update set max_acciones_por_hora = 1", [A]);
      await sql(admin, "update public.acciones set iniciada_en = null where company_id=$1", [A]);
      const a = await proponer("a8"), b = await proponer("a9");
      await decidir(USUARIO, a, true); await decidir(USUARIO, b, true);
      assert.equal((await ejecutarAccion(pool, A, a, efecto)).resultado, "ejecutada");
      assert.deepEqual(await ejecutarAccion(pool, A, b, efecto), { resultado: "no_ejecutada", motivo: "limite" });
    });
  } finally {
    await limpiar().catch(() => undefined);
    await pool.end(); await admin.end();
  }
});
