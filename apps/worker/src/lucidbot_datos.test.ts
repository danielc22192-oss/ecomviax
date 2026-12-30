import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { crearPool } from "./db.js";
import { aContacto, apuntarPorConfirmar, aTextos, deUnix, deUtc, leerOportunidades } from "./lucidbot_datos.js";
import { ErrorLucidbot, manejadoresLucidbotSync, type Leer } from "./lucidbot_sync.js";

const adminUrl = process.env.TEST_ADMIN_URL, workerUrl = process.env.TEST_WORKER_URL;
const A = "00000000-0000-0000-0000-0000000008a0", B = "00000000-0000-0000-0000-0000000008b0";

test("fechas de LucidBot: milisegundos, segundos, vacías y UTC", () => {
  assert.equal(deUnix(1766458800000)!.getTime(), 1766458800000);
  assert.equal(deUnix(1766458800)!.getTime(), 1766458800000);
  assert.equal(deUnix(0), null); assert.equal(deUnix(undefined), null);
  assert.equal(deUtc("2026-12-01 10:00:00")!.toISOString(), "2026-12-01T10:00:00.000Z");
  assert.equal(deUtc("0000-00-00 00:00:00"), null);
});
test("aContacto guarda solo lo mínimo: ni teléfono ni correo", () => {
  const c = aContacto({ id: 5, first_name: "Ana", last_name: "P", phone: "300", email: "a@b", channel: 5, last_sent: 0, last_interaction: 1766458800000, tags: [{ id: 1, name: "Novedad" }] })!;
  assert.deepEqual(Object.keys(c).sort(), ["alta", "canal", "enviado", "etiquetas", "id", "interaccion", "nombre"]);
  assert.equal(c.nombre, "Ana P"); assert.equal(c.enviado, null); assert.deepEqual(c.etiquetas, ["Novedad"]);
});
test("aTextos solo deja pasar los campos permitidos", () => {
  assert.deepEqual(aTextos([{ name: "Agrupar mensajes", value: " Sí, confirmo " }, { name: "Direccion_1", value: "Calle 1" }, { name: "LucidVoice_Token", value: "x" }, { name: "Respuesta", value: "" }]), { "Agrupar mensajes": "Sí, confirmo" });
});

test("clientes por confirmar: se apuntan por teléfono, se lee el texto, se borra al salir de pendiente y no quedan apuntes de desconocidos", { skip: !adminUrl || !workerUrl }, async (t) => {
  const E = "00000000-0000-0000-0000-0000000008c0";
  const admin = new pg.Pool({ connectionString: adminUrl, max: 2 }), pool = crearPool(workerUrl!);
  const q = async (s: string, p: unknown[] = []) => (await admin.query(s, p)).rows;
  t.after(async () => { await q("delete from public.empresas where id = $1", [E]).catch(() => undefined); await admin.end(); await pool.end(); });
  await q("insert into public.empresas (id,nombre) values ($1,'C8')", [E]);
  await apuntarPorConfirmar(pool, E, ["3001112233"]);
  assert.equal((await q("select 1 from public.lucidbot_contactos where company_id=$1", [E])).length, 0);   // sin vínculo no se apunta a nadie
  await q("insert into public.lucidbot_vinculo (company_id) values ($1)", [E]);
  await q(`insert into public.pedidos (company_id,proveedor,id_externo,estado,estado_externo,total,moneda,cliente_nombre,creado_externo,actualizado_externo,simulado,telefono_hash)
           values ($1,'dropi','1','pendiente','PENDIENTE',1,'COP','Ana',now(),now(),true,encode(sha256('3001112233'),'hex'))`, [E]);
  await apuntarPorConfirmar(pool, E, ["+57 300 111 2233", "3009998877", "6011234567"]);
  assert.deepEqual((await q("select id_externo from public.lucidbot_contactos where company_id=$1 order by 1", [E])).map((r) => r.id_externo), ["573001112233", "573009998877"]);
  const leer: Leer = async (ruta) => {
    if (ruta.includes("573009998877")) throw new ErrorLucidbot(404, ruta);
    if (ruta.endsWith("/custom_fields") && ruta.startsWith("/contacts")) return [{ id: 1, name: "Agrupar mensajes", value: "Sí confirmo" }, { id: 2, name: "Direccion_1", value: "Calle 1" }];
    if (ruta.startsWith("/contacts/")) return { id: 573001112233, page_id: 77, first_name: "Ana", tags: [{ id: 1, name: "Bienvenida Enviada" }] };
    return [];
  };
  const m = manejadoresLucidbotSync(pool, { LUCIDBOT_API_TOKEN: "t", LUCIDBOT_BASE_URL: "http://x", LUCIDBOT_EMPRESA_ID: E }, () => leer, async () => undefined, () => undefined)["lucidbot.sincronizar"]!;
  const trabajo = { company_id: E, id: "x", tipo: "lucidbot.sincronizar", payload: {}, intentos: 1 };
  await m(trabajo);
  assert.deepEqual(await q("select id_externo, textos from public.lucidbot_contactos where company_id=$1", [E]), [{ id_externo: "573001112233", textos: { "Agrupar mensajes": "Sí confirmo" } }]);
  assert.equal((await q("select cuenta from public.lucidbot_vinculo where company_id=$1", [E]))[0].cuenta, "77");
  await q("update public.pedidos set estado='confirmado' where company_id=$1", [E]);
  await m(trabajo);
  assert.equal((await q("select textos from public.lucidbot_contactos where company_id=$1", [E]))[0].textos, null);
});

test("leerOportunidades pagina hasta agotar, aunque la API entregue páginas más cortas", async () => {
  const ops = Array.from({ length: 120 }, (_, i) => ({ id: i + 1, contact_id: i + 1, stage: { name: "Nueva" }, created_at: "2026-12-01 10:00:00" }));
  const r = await leerOportunidades(async (ruta) => {
    if (ruta === "/pipelines") return { data: [{ id: 9, name: "Confirmación" }] };
    const off = Number(new URL("http://x" + ruta).searchParams.get("offset"));
    return { data: ops.slice(off, off + 50) };
  });
  assert.equal(r.oportunidades.length, 120); assert.equal(r.oportunidades[0]!.pipeline, "Confirmación");
});

test("lucidbot.sincronizar guarda datos reales, aísla empresas, borra lo que ya no existe y no duplica la cadena", { skip: !adminUrl || !workerUrl }, async (t) => {
  const admin = new pg.Pool({ connectionString: adminUrl, max: 2 }), pool = crearPool(workerUrl!);
  const q = async (s: string, p: unknown[] = []) => (await admin.query(s, p)).rows;
  t.after(async () => { await q("delete from public.empresas where id in ($1,$2)", [A, B]).catch(() => undefined); await admin.end(); await pool.end(); });
  await q("insert into public.empresas (id,nombre) values ($1,'A8'),($2,'B8') on conflict do nothing", [A, B]);
  await q("insert into public.lucidbot_vinculo (company_id) values ($1),($2)", [A, B]);
  let ops = [{ id: 1, contact_id: 11, stage: { name: "Nueva" } }, { id: 2, contact_id: 12, stage: { name: "Confirmado" } }, { id: 3, contact_id: 13 }], falla = 0;
  const leer: Leer = async (ruta) => {
    if (falla) throw new ErrorLucidbot(falla, ruta);
    if (ruta === "/pipelines") return { data: [{ id: 9, name: "P" }] };
    if (ruta.startsWith("/pipelines/9/")) return { data: ruta.endsWith("offset=0") ? ops : [] };
    if (ruta === "/contacts/13") throw new ErrorLucidbot(404, ruta);
    if (ruta.endsWith("/tags")) return ruta === "/contacts/11/tags" ? [{ id: 1, name: "Novedad" }] : [];
    if (ruta.startsWith("/contacts/")) return { id: Number(ruta.slice(10)), first_name: "C", last_sent: 1766458800000, last_interaction: 1766458900000, tags: [] };
    return [{ id: 1, name: "x" }];
  };
  const m = manejadoresLucidbotSync(pool, { LUCIDBOT_API_TOKEN: "t", LUCIDBOT_BASE_URL: "http://x", LUCIDBOT_EMPRESA_ID: A }, () => leer, async () => undefined, () => undefined)["lucidbot.sincronizar"]!;
  const trabajo = (company_id: string) => ({ company_id, id: "x", tipo: "lucidbot.sincronizar", payload: {}, intentos: 1 });
  await assert.rejects(m(trabajo(B)), /no está asignado/);
  await m(trabajo(A));
  const v = async () => (await q("select estado, oportunidades, contactos, contactos_pendientes, ultimo_error from public.lucidbot_vinculo where company_id=$1", [A]))[0];
  assert.deepEqual(await v(), { estado: "ok", oportunidades: 3, contactos: 2, contactos_pendientes: 0, ultimo_error: null });
  assert.deepEqual((await q("select etiquetas from public.lucidbot_contactos where company_id=$1 order by id_externo", [A])).map((r) => r.etiquetas), [["Novedad"], []]);
  ops = ops.slice(0, 1);
  await m(trabajo(A));
  assert.equal((await v()).oportunidades, 1);
  assert.ok(Number((await q("select count(*) n from public.trabajos where company_id=$1 and tipo='lucidbot.sincronizar'", [A]))[0].n) <= 2);
  falla = 401;
  await m(trabajo(A));
  const e = await v(); assert.equal(e.estado, "error"); assert.match(e.ultimo_error, /401/); assert.equal(e.oportunidades, 1);
  assert.equal(Number((await q("select count(*) n from public.lucidbot_contactos where company_id=$1", [B]))[0].n), 0);
});

test("canal: acepta número o texto numérico y descarta lo demás", async () => {
  const { canal } = await import("./lucidbot_datos.js");
  assert.deepEqual([5, "5", "0", 10, "whatsapp", "", null, 1.5].map(canal), [5, 5, 0, 10, null, null, null, null]);
});
