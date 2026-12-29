// Datos reales de LucidBot (solo LECTURA, solo GET): oportunidades del CRM y, de cada contacto, horas del último mensaje y etiquetas.
// La API no tiene una lista de contactos: los ids salen de las oportunidades y de los avisos recibidos.
import { conEmpresa, type Pool } from "./db.js";
import { aElementos, ErrorLucidbot, type Leer } from "./lucidbot_sync.js";

const PAGINA = 100, MAX_PAGINAS = 100, EN_PARALELO = 4;

export interface Oportunidad { id: string; pipelineId: string; pipeline: string; etapa: string; estado: string; contactoId: string | null; creada: Date | null; actualizada: Date | null }
/** 0 Messenger, 2 SMS, 5 WhatsApp, 8 Telegram, 9 chat web, 10 Instagram. LucidBot puede mandarlo como número o como texto. */
export const canal = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : typeof v === "string" && /^\d{1,3}$/.test(v) ? Number(v) : null);

export interface Contacto { id: string; nombre: string; canal: number | null; alta: Date | null; enviado: Date | null; interaccion: Date | null; etiquetas: string[] }

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : Array.isArray(obj(v).data) ? (obj(v).data as unknown[]) : []);

/** Marca Unix en milisegundos (como documenta LucidBot); acepta segundos. 0 o vacío = nunca. */
export function deUnix(v: unknown): Date | null {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n) || n <= 0) return null;
  return new Date(n < 1e11 ? n * 1000 : n);
}
/** "YYYY-MM-DD HH:MM:SS" en UTC, como documenta LucidBot. */
export function deUtc(v: unknown): Date | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(v.replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2000 ? null : d;
}

export function aOportunidad(v: unknown, p: { id: string; nombre: string }): Oportunidad | null {
  const o = obj(v), id = texto(o.id);
  if (!id) return null;
  const c = texto(o.contact_id);
  return { id, pipelineId: p.id, pipeline: p.nombre, etapa: texto(obj(o.stage).name), estado: texto(o.status), contactoId: c && c !== "0" ? c : null,
    creada: deUtc(o.created_at), actualizada: deUtc(o.updated_at) };
}
export function aContacto(v: unknown): Contacto | null {
  const envoltura = obj(v), o = envoltura.id === undefined ? obj(envoltura.data) : envoltura, id = texto(o.id);
  if (!id) return null;
  return { id, nombre: [texto(o.first_name), texto(o.last_name)].filter(Boolean).join(" ").slice(0, 120), canal: canal(o.channel),
    alta: deUtc(o.subscribed_date), enviado: deUnix(o.last_sent), interaccion: deUnix(o.last_interaction), etiquetas: aElementos(o.tags).map((t) => t.nombre) };
}

export async function leerOportunidades(leer: Leer): Promise<{ oportunidades: Oportunidad[] }> {
  const todas = new Map<string, Oportunidad>();
  for (const p of aElementos(lista(await leer("/pipelines")))) {
    const vistas = new Set<string>();
    for (let n = 0; n < MAX_PAGINAS; n++) {
      const filas = lista(await leer(`/pipelines/${encodeURIComponent(p.id)}/opportunities?limit=${PAGINA}&offset=${vistas.size}`));
      const antes = vistas.size;
      for (const f of filas) { const o = aOportunidad(f, p); if (o) { vistas.add(o.id); todas.set(o.id, o); } }
      if (vistas.size === antes) break;   // página vacía o repetida: no hay más
    }
  }
  return { oportunidades: [...todas.values()] };
}

async function guardarOportunidades(pool: Pool, empresa: string, ops: Oportunidad[]): Promise<void> {
  await conEmpresa(pool, empresa, async (c) => {
    for (const o of ops) {
      await c.query(
        `insert into public.lucidbot_oportunidades (company_id, id_externo, pipeline_id, pipeline, etapa, estado, contacto_id, creada_en, actualizada_en)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         on conflict (company_id, id_externo) do update set pipeline_id = excluded.pipeline_id, pipeline = excluded.pipeline, etapa = excluded.etapa,
           estado = excluded.estado, contacto_id = excluded.contacto_id, creada_en = excluded.creada_en, actualizada_en = excluded.actualizada_en, sincronizado_en = now()`,
        [empresa, o.id, o.pipelineId, o.pipeline, o.etapa, o.estado, o.contactoId, o.creada, o.actualizada]);
    }
    await c.query("delete from public.lucidbot_oportunidades where company_id = $1 and id_externo <> all($2::text[])", [empresa, ops.map((o) => o.id)]);
  });
}

async function guardarContacto(pool: Pool, empresa: string, x: Contacto): Promise<void> {
  await conEmpresa(pool, empresa, (c) => c.query(
    `insert into public.lucidbot_contactos (company_id, id_externo, nombre, canal, alta_en, ultimo_enviado, ultima_interaccion, etiquetas)
     values ($1,$2,$3,$4,$5,$6,$7,$8)
     on conflict (company_id, id_externo) do update set nombre = excluded.nombre, canal = excluded.canal, alta_en = excluded.alta_en,
       ultimo_enviado = excluded.ultimo_enviado, ultima_interaccion = excluded.ultima_interaccion, etiquetas = excluded.etiquetas, sincronizado_en = now()`,
    [empresa, x.id, x.nombre, x.canal, x.alta, x.enviado, x.interaccion, x.etiquetas]));
}

/** Campos de LucidBot que se leen SOLO para clientes por confirmar. Ninguno más: los demás traen direcciones, documentos o claves. */
export const CAMPOS_TEXTO = ["Agrupar mensajes", "Agrupar_mensajes", "Agrupar_mensajes_LucidSales", "Backup Agrupar Mensajes", "Respuesta Texto", "Respuesta", "Error_lucidsales"];

export function aTextos(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const x of lista(v)) {
    const o = obj(x), nombre = texto(o.name), valor = texto(o.value).trim();
    if (CAMPOS_TEXTO.includes(nombre) && valor) out[nombre] = valor.slice(0, 600);
  }
  return out;
}

/** Misma huella que guarda la sincronización de pedidos: sha256 de los últimos 10 dígitos. */
const HUELLA_SQL = "encode(sha256(convert_to(right(regexp_replace(k.id_externo, '\\D', '', 'g'), 10), 'UTF8')), 'hex')";
const MAX_CONFIRMAR = 60;

/** Deja apuntado en LucidBot al cliente de un pedido por confirmar aunque no esté en el CRM: en WhatsApp su id es el teléfono con indicativo.
 *  La fecha 'epoch' marca que nunca se ha leído; si LucidBot no lo conoce, la lectura borra el apunte. */
export async function apuntarPorConfirmar(pool: Pool, empresa: string, telefonos: string[]): Promise<void> {
  const ids = [...new Set(telefonos.map((t) => t.replace(/\D/g, "").slice(-10)).filter((t) => /^3\d{9}$/.test(t)).map((t) => `57${t}`))].slice(0, MAX_CONFIRMAR);
  if (!ids.length) return;
  await conEmpresa(pool, empresa, (c) => c.query(
    `insert into public.lucidbot_contactos (company_id, id_externo, sincronizado_en)
     select $1, i, 'epoch' from unnest($2::text[]) i where exists (select 1 from public.lucidbot_vinculo where company_id = $1)
     on conflict (company_id, id_externo) do nothing`, [empresa, ids]));
}

/** Clientes por confirmar: el texto del último mensaje, en cada vuelta. Al dejar de estar pendientes, el texto se borra. */
async function leerPorConfirmar(pool: Pool, empresa: string, leer: Leer): Promise<void> {
  const ids = await conEmpresa(pool, empresa, async (c) => {
    const pendiente = `exists (select 1 from public.pedidos p where p.company_id = k.company_id and p.estado = 'pendiente' and p.telefono_hash = ${HUELLA_SQL})`;
    await c.query(`update public.lucidbot_contactos k set textos = null where textos is not null and not ${pendiente}`);
    return (await c.query<{ id: string }>(`select k.id_externo id from public.lucidbot_contactos k where ${pendiente} order by k.sincronizado_en limit ${MAX_CONFIRMAR}`)).rows.map((r) => r.id);
  });
  for (const id of ids) {
    try {
      const ruta = `/contacts/${encodeURIComponent(id)}`, bruto = obj(await leer(ruta)), x = aContacto(bruto);
      if (!x) continue;
      if (!x.etiquetas.length) x.etiquetas = aElementos(lista(await leer(`${ruta}/tags`))).map((t) => t.nombre);
      const textos = aTextos(await leer(`${ruta}/custom_fields`));
      await guardarContacto(pool, empresa, { ...x, id });
      await conEmpresa(pool, empresa, (c) => c.query("update public.lucidbot_contactos set textos = $2 where id_externo = $1", [id, JSON.stringify(textos)]));
      const cuenta = texto(bruto.page_id ?? obj(bruto.data).page_id);
      if (/^\d+$/.test(cuenta)) await conEmpresa(pool, empresa, (c) => c.query("update public.lucidbot_vinculo set cuenta = $2 where company_id = $1 and cuenta is distinct from $2", [empresa, cuenta]));
    } catch (e) {
      if (!(e instanceof ErrorLucidbot)) throw e;
      if (e.estado === 400 || e.estado === 404) { await quitarApunte(pool, empresa, id); continue; }
      if (e.estado === 429) return;   // límite: sigue en la próxima vuelta
      throw e;
    }
  }
}
const quitarApunte = (pool: Pool, empresa: string, id: string) =>
  conEmpresa(pool, empresa, (c) => c.query("delete from public.lucidbot_contactos where id_externo = $1 and sincronizado_en = 'epoch'", [id]));

export interface ResultadoDatos { oportunidades: number; contactos: number; leidos: number; pendientes: number }

/** Lee todo el CRM y refresca contactos (primero los nunca leídos, luego los más antiguos) hasta agotar el tiempo; el resto queda para la próxima vuelta. */
export async function sincronizarDatos(pool: Pool, empresa: string, leer: Leer, presupuestoMs = 120_000): Promise<ResultadoDatos> {
  const inicio = Date.now(), { oportunidades } = await leerOportunidades(leer);
  await guardarOportunidades(pool, empresa, oportunidades);
  await leerPorConfirmar(pool, empresa, leer);
  const ids = (await conEmpresa(pool, empresa, (c) => c.query<{ id: string }>(
    `select i.id from (select contacto_id id from public.lucidbot_oportunidades where contacto_id is not null
                       union select contacto_id from public.lucidbot_eventos where contacto_id ~ '^[0-9]+$'
                       union select id_externo from public.lucidbot_contactos) i
       left join public.lucidbot_contactos k on k.id_externo = i.id
      order by k.sincronizado_en nulls first`))).rows.map((r) => r.id);
  let siguiente = 0, leidos = 0, inexistentes = 0, frenar = false;
  await Promise.all(Array.from({ length: EN_PARALELO }, async () => {
    while (!frenar && siguiente < ids.length && Date.now() - inicio < presupuestoMs) {
      const id = ids[siguiente++]!;
      try {
        const x = aContacto(await leer(`/contacts/${encodeURIComponent(id)}`));
        // El contacto llega sin etiquetas en la práctica: se leen de su propia ruta.
        if (x && !x.etiquetas.length) x.etiquetas = aElementos(lista(await leer(`/contacts/${encodeURIComponent(id)}/tags`))).map((t) => t.nombre);
        if (x) { await guardarContacto(pool, empresa, { ...x, id }); leidos++; }
      } catch (e) {
        if (e instanceof ErrorLucidbot && (e.estado === 400 || e.estado === 404)) { inexistentes++; await quitarApunte(pool, empresa, id); continue; }   // contacto borrado en LucidBot
        frenar = true;
        if (!(e instanceof ErrorLucidbot && e.estado === 429)) throw e;                                          // 429 = límite: se sigue en la próxima vuelta
      }
    }
  }));
  const pendientes = Math.max(0, ids.length - leidos - inexistentes);
  return conEmpresa(pool, empresa, async (c) => {
    const n = Number((await c.query<{ n: string }>("select count(*) n from public.lucidbot_contactos")).rows[0]!.n);
    await c.query("update public.lucidbot_vinculo set oportunidades = $2, contactos = $3, contactos_pendientes = $4 where company_id = $1",
      [empresa, oportunidades.length, n, pendientes]);
    return { oportunidades: oportunidades.length, contactos: n, leidos, pendientes };
  });
}
