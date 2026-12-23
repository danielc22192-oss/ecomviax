// Datos reales de LucidBot (solo LECTURA, solo GET): oportunidades del CRM y, de cada contacto, horas del último mensaje y etiquetas.
// La API no tiene una lista de contactos: los ids salen de las oportunidades y de los avisos recibidos.
import { conEmpresa, type Pool } from "./db.js";
import { aElementos, ErrorLucidbot, type Leer } from "./lucidbot_sync.js";

const PAGINA = 100, MAX_PAGINAS = 100, EN_PARALELO = 4;

export interface Oportunidad { id: string; pipelineId: string; pipeline: string; etapa: string; estado: string; contactoId: string | null; creada: Date | null; actualizada: Date | null }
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
  return { id, nombre: [texto(o.first_name), texto(o.last_name)].filter(Boolean).join(" ").slice(0, 120), canal: typeof o.channel === "number" ? o.channel : null,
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

export interface ResultadoDatos { oportunidades: number; contactos: number; leidos: number; pendientes: number }

/** Lee todo el CRM y refresca contactos (primero los nunca leídos, luego los más antiguos) hasta agotar el tiempo; el resto queda para la próxima vuelta. */
export async function sincronizarDatos(pool: Pool, empresa: string, leer: Leer, presupuestoMs = 120_000): Promise<ResultadoDatos> {
  const inicio = Date.now(), { oportunidades } = await leerOportunidades(leer);
  await guardarOportunidades(pool, empresa, oportunidades);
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
        if (e instanceof ErrorLucidbot && (e.estado === 400 || e.estado === 404)) { inexistentes++; continue; }   // contacto borrado en LucidBot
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
