// Sincronización de LucidBot (solo LECTURA, solo GET): etiquetas, flujos y campos personalizados.
// El token (LUCIDBOT_API_TOKEN) solo existe en el entorno del worker; nunca se guarda ni se registra.
import { conEmpresa, type Pool } from "./db.js";
import type { Manejador, Trabajo } from "./handlers.js";
import { sincronizarDatos } from "./lucidbot_datos.js";
import { vueltaMensajes } from "./lucidbot_mensajes.js";

export interface Elemento { id: string; nombre: string }
export interface Catalogo { etiqueta: Elemento[]; flujo: Elemento[]; campo: Elemento[] }
/** Error HTTP de LucidBot. No incluye el token. */
export class ErrorLucidbot extends Error {
  constructor(readonly estado: number, ruta: string) { super(`LucidBot respondió ${estado} en ${ruta.split("?")[0]}`); }
}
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
    if (!r.ok) throw new ErrorLucidbot(r.status, ruta);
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

/** Encola la próxima lectura. La clave usa bloques de 10 minutos: pulsar "Sincronizar ahora" no crea cadenas paralelas. */
async function reprogramar(pool: Pool, empresa: string): Promise<void> {
  await conEmpresa(pool, empresa, (c) => c.query(
    `select app.encolar('lucidbot.sincronizar', '{}'::jsonb, 'lucidbot-auto-' || $1::text || '-' || (floor(extract(epoch from now()) / 600) + 1)::bigint,
            to_timestamp((floor(extract(epoch from now()) / 600) + 1) * 600))`, [empresa]));
}

/** Cola `lucidbot.sincronizar`: solo para la empresa dueña del token (LUCIDBOT_EMPRESA_ID); se repite cada 10 minutos. */
export function manejadoresLucidbotSync(
  pool: Pool,
  env: NodeJS.ProcessEnv = process.env,
  crearLector: (base: string, token: string) => Leer = lectorHttp,
  leerTextos: (empresa: string, log: (m: string, e?: Record<string, unknown>) => void) => Promise<void> = (e, l) => vueltaMensajes(pool, e, l),
  log: (m: string, e?: Record<string, unknown>) => void = (m, e) => console.log(JSON.stringify({ at: new Date().toISOString(), service: "worker", message: m, ...e })),
): Record<string, Manejador> {
  return {
    "lucidbot.sincronizar": async (t: Trabajo) => {
      const { LUCIDBOT_API_TOKEN: token, LUCIDBOT_BASE_URL: base, LUCIDBOT_EMPRESA_ID: dueña } = env;
      if (!token || !base) throw new Error("faltan las variables de LucidBot en el worker");
      if (!dueña || dueña !== t.company_id) throw new Error("el token de LucidBot no está asignado a esta empresa (LUCIDBOT_EMPRESA_ID)");
      try {
        const leer = crearLector(base, token);
        const catalogo = await leerCatalogo(leer);
        const r = await sincronizarDatos(pool, t.company_id, leer);
        await guardarCatalogo(pool, t.company_id, catalogo);   // al final: deja el vínculo en "ok" solo si todo se leyó
        log("lucidbot sincronizado", { ...r });
        // Después de los contactos (de ahí sale quién tuvo actividad nueva). Solo si conectó conversaciones; nunca lanza.
        await leerTextos(t.company_id, log);
      } catch (e) {
        // No se relanza: el error queda visible en Integraciones y la siguiente vuelta (10 min) lo vuelve a intentar.
        const mensaje = e instanceof Error ? e.message : "error desconocido";
        await marcarError(pool, t.company_id, mensaje);
        log("lucidbot no se pudo sincronizar", { error: mensaje });
      }
      await reprogramar(pool, t.company_id);
    },
  };
}
