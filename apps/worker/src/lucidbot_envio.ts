// Envío de UNA plantilla (flujo) de LucidBot a UN contacto. Solo ejecuta acciones ya aprobadas por una persona; nunca reintenta solo.
import { conEmpresa, type Pool } from "./db.js";
import { ejecutarAccion } from "./ejecutor.js";
import { ResultadoDesconocido, type Manejador, type Trabajo } from "./handlers.js";

export type Enviar = (contacto: string, flujo: string) => Promise<void>;

export function envioHttp(base: string, token: string, f: typeof fetch = fetch): Enviar {
  const raiz = base.replace(/\/+$/, "");
  return async (contacto, flujo) => {
    let r: Response;
    try {
      r = await f(`${raiz}/contacts/${encodeURIComponent(contacto)}/send/${encodeURIComponent(flujo)}`, {
        method: "POST", headers: { "X-ACCESS-TOKEN": token, accept: "application/json", "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new ResultadoDesconocido("LucidBot no contestó: no se sabe si salió");
    }
    if (r.status >= 500) throw new ResultadoDesconocido(`LucidBot respondió ${r.status}: no se sabe si salió`);
    if (!r.ok) throw new Error(`LucidBot rechazó el envío (${r.status})`);
    const cuerpo = (await r.json().catch(() => null)) as { success?: unknown; error?: unknown } | null;
    if (cuerpo && (cuerpo.success === false || cuerpo.error)) throw new Error("LucidBot rechazó el envío");
  };
}

/** Cola `lucidbot.enviar`: solo para la empresa dueña del token. */
export function manejadoresLucidbotEnvio(
  pool: Pool, env: NodeJS.ProcessEnv = process.env, crear: (base: string, token: string) => Enviar = envioHttp,
): Record<string, Manejador> {
  return {
    "lucidbot.enviar": async (t: Trabajo) => {
      const { LUCIDBOT_API_TOKEN: token, LUCIDBOT_BASE_URL: base, LUCIDBOT_EMPRESA_ID: dueña } = env;
      if (!token || !base) throw new Error("faltan las variables de LucidBot en el worker");
      if (!dueña || dueña !== t.company_id) throw new Error("el token de LucidBot no está asignado a esta empresa (LUCIDBOT_EMPRESA_ID)");
      const id = String(t.payload.accion_id ?? "");
      const a = (await conEmpresa(pool, t.company_id, (c) => c.query<{ contacto: string; flujo: string }>(
        "select payload->>'contacto_id' contacto, payload->>'flujo_id' flujo from public.acciones where id = $1 and tipo = 'lucidbot.enviar_plantilla'", [id]))).rows[0];
      if (!a?.contacto || !a.flujo) throw new Error("envío no encontrado");
      const r = await ejecutarAccion(pool, t.company_id, id, () => crear(base, token)(a.contacto, a.flujo));
      if (r.motivo === "limite") throw new Error("límite de acciones por hora");   // la cola lo reintenta; si pasan 15 minutos, vence sin enviarse
    },
  };
}
