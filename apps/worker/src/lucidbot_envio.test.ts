import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { crearPool } from "./db.js";
import { ResultadoDesconocido } from "./handlers.js";
import { envioHttp, manejadoresLucidbotEnvio } from "./lucidbot_envio.js";

const adminUrl = process.env.TEST_ADMIN_URL, workerUrl = process.env.TEST_WORKER_URL;
const A = "00000000-0000-0000-0000-0000000009a0", U = "00000000-0000-0000-0000-0000000009a1", V = "00000000-0000-0000-0000-0000000009a2";

test("envioHttp: POST al contacto y flujo; distingue rechazo de resultado desconocido", async () => {
  let visto = "";
  const con = (r: () => Response | Promise<Response>) => envioHttp("https://x.test/api/", "tok", (async (u: string, i: RequestInit) => { visto = `${i.method} ${u}`; return r(); }) as never);
  await con(() => Response.json({ success: true }))("57", "9");
  assert.equal(visto, "POST https://x.test/api/contacts/57/send/9");
  await assert.rejects(con(() => new Response("", { status: 400 }))("57", "9"), (e) => !(e instanceof ResultadoDesconocido) && /400/.test(String(e)));
  await assert.rejects(con(() => Response.json({ success: false }))("57", "9"), /rechazó/);
  await assert.rejects(con(() => new Response("", { status: 502 }))("57", "9"), ResultadoDesconocido);
  await assert.rejects(con(() => Promise.reject(new Error("red")))("57", "9"), ResultadoDesconocido);
});

test("enviar plantilla: solo admin, solo plantillas permitidas, un envío por clic y sin repetir", { skip: !adminUrl || !workerUrl }, async (t) => {
  const admin = new pg.Pool({ connectionString: adminUrl, max: 2 }), pool = crearPool(workerUrl!);
  const q = async (s: string, p: unknown[] = []) => (await admin.query(s, p)).rows;
  t.after(async () => { await q("delete from public.empresas where id=$1", [A]).catch(() => undefined); await admin.end(); await pool.end(); });
  await q("insert into auth.users (id) values ($1),($2) on conflict do nothing", [U, V]);
  await q("insert into public.empresas (id,nombre) values ($1,'A9') on conflict do nothing", [A]);
  await q("insert into public.miembros (company_id,user_id,rol) values ($1,$2,'propietario'),($1,$3,'operador')", [A, U, V]);
  await q("insert into public.lucidbot_contactos (company_id,id_externo,nombre) values ($1,'57','Ana')", [A]);
  await q(`insert into public.lucidbot_catalogo (company_id,tipo,id_externo,nombre) values ($1,'flujo','1','Mensaje reparto - LucidSales'),($1,'flujo','2','Subir manual - LucidSales'),
           ($1,'flujo','3','Plantilla CARRITO 1'),($1,'flujo','4','Mensaje administrador - LucidSales'),($1,'etiqueta','5','Mensaje x')`, [A]);
  const pedir = async (u: string, contacto: string, flujo: string) => {
    const c = await admin.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)", [u, JSON.stringify({ sub: u })]);
      await c.query("set local role authenticated");
      const id = (await c.query("select public.enviar_plantilla_lucidbot($1,$2) id", [contacto, flujo])).rows[0].id as string;
      await c.query("commit");
      return id;
    } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
  };
  await assert.rejects(pedir(V, "57", "1"), /sin permiso/);
  for (const f of ["2", "4", "5", "99"]) await assert.rejects(pedir(U, "57", f), /plantilla no disponible/);
  await assert.rejects(pedir(U, "58", "1"), /contacto no disponible/);
  const enviados: string[] = []; let falla: Error | null = null;
  const m = manejadoresLucidbotEnvio(pool, { LUCIDBOT_API_TOKEN: "t", LUCIDBOT_BASE_URL: "http://x", LUCIDBOT_EMPRESA_ID: A },
    () => async (c, f) => { enviados.push(`${c}:${f}`); if (falla) throw falla; })["lucidbot.enviar"]!;
  const correr = (accion_id: string) => m({ company_id: A, id: "x", tipo: "lucidbot.enviar", payload: { accion_id }, intentos: 1 });
  const estado = async (id: string) => (await q("select estado from public.acciones where id=$1", [id]))[0].estado;
  const a = await pedir(U, "57", "1");
  await correr(a); await correr(a);                                  // la cola repite: no reenvía
  assert.deepEqual(enviados, ["57:1"]); assert.equal(await estado(a), "ejecutada");
  await assert.rejects(pedir(U, "57", "1"), /ya se envió/);
  falla = new Error("LucidBot rechazó el envío (400)");
  const b = await pedir(U, "57", "3"); await correr(b); assert.equal(await estado(b), "fallida");
  falla = new ResultadoDesconocido("?");
  const c = await pedir(U, "57", "3"); await correr(c); assert.equal(await estado(c), "resultado_desconocido");   // tras un rechazo claro sí se puede reintentar
  await assert.rejects(pedir(U, "57", "3"), /ya se envió/);                                                       // si no se sabe, no
  await q("insert into public.limites_empresa (company_id,max_acciones_por_hora) values ($1,3) on conflict (company_id) do update set max_acciones_por_hora=3", [A]);
  await q("insert into public.lucidbot_contactos (company_id,id_externo) values ($1,'59')", [A]);
  await assert.rejects(pedir(U, "59", "1"), /límite/);
});
