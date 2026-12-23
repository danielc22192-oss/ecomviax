// Sincronización de LucidBot (solo LECTURA, solo GET): etiquetas, flujos y campos personalizados.
// El token (LUCIDBOT_API_TOKEN) solo existe en el entorno del worker; nunca se guarda ni se registra.
import { conEmpresa, type Pool } from "./db.js";
import type { Manejador, Trabajo } from "./handlers.js";

export interface Elemento { id: string; nombre: string }
export interface Catalogo { etiqueta: Elemento[]; flujo: Elemento[]; campo: Elemento[] }
export type Leer = (ruta: string) => Promise<unknown>;

/** Convierte la respuesta de LucidBot (lista de { id, name }) en elementos; ignora lo que no encaja. */
export function aElementos(v: unknown): Elemento[] {
  const lista = Array.isArray(v) ? v : [];
  const out: Elemento[] = [];
  for (const x of lista) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const nombre = o.name ?? o.nombre;
    if ((typeof o.id === "number" || typeof o.id === "string") && typeof nombre === "string" && nombre) out.push({ id: String(o.id), nombre });
  }
  return out;
}

export async function leerCatalogo(leer: Leer): Promise<Catalogo> {
  return {
    etiqueta: aElementos(await leer("/accounts/tags")),
    flujo: aElementos(await leer("/accounts/flows")),
    campo: aElementos(await leer("/accounts/custom_fields")),
  };
}

export function lectorHttp(base: string, token: string, f: typeof fetch = fetch): Leer {
  const raiz = base.replace(/\/+$/, "");
  return async (ruta) => {
    const r = await f(`${raiz}${ruta}`, { method: "GET", headers: { "X-ACCESS-TOKEN": token, accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`LucidBot respondió ${r.status} en ${ruta}`);
    return r.json();
  };
}

export async function guardarCatalogo(pool: Pool, empresa: string, c: Catalogo): Promise<void> {
  await conEmpresa(pool, empresa, async (db) => {
    for (const tipo of ["etiqueta", "flujo", "campo"] as const) {
      for (const e of c[tipo]) {
        await db.query(
          `insert into public.lucidbot_catalogo (company_id, tipo, id_externo, nombre) values ($1,$2,$3,$4)
           on conflict (company_id, tipo, id_externo) do update set nombre = excluded.nombre, sincronizado_en = now()`,
          [empresa, tipo, e.id, e.nombre]);
      }
      await db.query(`delete from public.lucidbot_catalogo where company_id = $1 and tipo = $2 and id_externo <> all($3::text[])`,
        [empresa, tipo, c[tipo].map((e) => e.id)]);
    }
    await db.query(
      `update public.lucidbot_vinculo set estado = 'ok', ultimo_error = null, ultima_sincronizacion = now(), etiquetas = $2, flujos = $3, campos = $4 where company_id = $1`,
      [empresa, c.etiqueta.length, c.flujo.length, c.campo.length]);
  });
}

async function marcarError(pool: Pool, empresa: string, mensaje: string): Promise<void> {
  await conEmpresa(pool, empresa, (db) => db.query(
    `update public.lucidbot_vinculo set estado = 'error', ultimo_error = $2 where company_id = $1`, [empresa, mensaje.slice(0, 300)]));
}

/** Cola `lucidbot.sincronizar`: solo para la empresa dueña del token (LUCIDBOT_EMPRESA_ID). */
export function manejadoresLucidbotSync(
  pool: Pool,
  env: NodeJS.ProcessEnv = process.env,
  crearLector: (base: string, token: string) => Leer = lectorHttp,
): Record<string, Manejador> {
  return {
    "lucidbot.sincronizar": async (t: Trabajo) => {
      const { LUCIDBOT_API_TOKEN: token, LUCIDBOT_BASE_URL: base, LUCIDBOT_EMPRESA_ID: dueña } = env;
      if (!token || !base) throw new Error("faltan las variables de LucidBot en el worker");
      if (!dueña || dueña !== t.company_id) throw new Error("el token de LucidBot no está asignado a esta empresa (LUCIDBOT_EMPRESA_ID)");
      try {
        await guardarCatalogo(pool, t.company_id, await leerCatalogo(crearLector(base, token)));
      } catch (e) {
        await marcarError(pool, t.company_id, e instanceof Error ? e.message : "error desconocido");
        throw e;
      }
    },
  };
}
