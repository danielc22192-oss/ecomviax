// Conexión de ECOMVIAX al MCP oficial de LucidBot. Aquí solo se autoriza y se pregunta qué funciones ofrece; no se ejecuta ninguna.
export const LUCIDBOT = "https://panel.lucidbot.co", LUCIDBOT_MCP = `${LUCIDBOT}/mcp/`;
export const LUCIDBOT_ALCANCE = "mcp:tools";   // LucidBot solo ofrece este permiso, que cubre todo: la lista de funciones permitidas la limita ECOMVIAX
const VERSION = "2025-11-25";                  // versión del protocolo que el servidor declara soportar

/** Resumen de una función de LucidBot: nombre, descripción corta, nombres de sus campos y si solo lee. Sin el esquema completo (puede pesar cientos de KB). */
export interface Herramienta { name: string; description: string; campos: string[]; soloLectura: boolean | null }

const LIMITE_LISTA = 400_000;
/** Deja la lista por debajo del límite que acepta la base (500 KB): primero recorta descripciones, luego quita campos. */
export function compactar(lista: Herramienta[]): Herramienta[] {
  const pesa = (l: Herramienta[]) => JSON.stringify(l).length;
  if (pesa(lista) <= LIMITE_LISTA) return lista;
  let l = lista.map((t) => ({ ...t, description: t.description.slice(0, 120) }));
  if (pesa(l) <= LIMITE_LISTA) return l;
  l = l.map((t) => ({ ...t, campos: t.campos.slice(0, 10) }));
  if (pesa(l) <= LIMITE_LISTA) return l;
  return l.map((t) => ({ name: t.name.slice(0, 200), description: "", campos: [], soloLectura: t.soloLectura }));
}

/** initialize → tools/list. Acepta respuesta JSON o text/event-stream. Nunca incluye el permiso en un error. */
export async function listarHerramientas(token: string, f: typeof fetch = fetch): Promise<Herramienta[]> {
  let sesion: string | null = null, id = 0;
  const pedir = async (method: string, params?: unknown, aviso = false): Promise<unknown> => {
    const n = aviso ? undefined : ++id;
    const r = await f(LUCIDBOT_MCP, { method: "POST", signal: AbortSignal.timeout(15_000), body: JSON.stringify({ jsonrpc: "2.0", id: n, method, params }),
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": VERSION, ...(sesion ? { "mcp-session-id": sesion } : {}) } });
    sesion = r.headers.get("mcp-session-id") ?? sesion;
    if (!r.ok) throw new Error(`LucidBot respondió ${r.status}`);
    if (aviso) return null;
    const t = await r.text();
    const ms = ((r.headers.get("content-type") ?? "").includes("text/event-stream") ? t.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5)) as unknown) : [JSON.parse(t) as unknown]) as { id?: unknown; result?: unknown }[];
    const m = ms.find((x) => x.id === n);
    if (!m?.result) throw new Error("LucidBot no devolvió la lista");
    return m.result;
  };
  await pedir("initialize", { protocolVersion: VERSION, capabilities: {}, clientInfo: { name: "ecomviax", version: "0.1.0" } });
  await pedir("notifications/initialized", undefined, true);
  const todas: Herramienta[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 20; i++) {
    const r = (await pedir("tools/list", cursor ? { cursor } : {})) as { tools?: HerramientaMcp[]; nextCursor?: string };
    for (const t of r.tools ?? []) if (t.name) todas.push(resumir(t));
    if (!(cursor = r.nextCursor)) break;
  }
  return compactar(todas);
}

interface HerramientaMcp { name?: string; description?: unknown; inputSchema?: { properties?: Record<string, unknown> } | null; annotations?: { readOnlyHint?: unknown } | null }
function resumir(t: HerramientaMcp): Herramienta {
  const props = t.inputSchema && typeof t.inputSchema === "object" && t.inputSchema.properties && typeof t.inputSchema.properties === "object" ? Object.keys(t.inputSchema.properties) : [];
  const ro = t.annotations?.readOnlyHint;
  return { name: String(t.name), description: String(t.description ?? "").slice(0, 500), campos: props.slice(0, 40).map((k) => k.slice(0, 80)), soloLectura: typeof ro === "boolean" ? ro : null };
}
