// Texto real de las conversaciones, leído del MCP oficial de LucidBot (https://panel.lucidbot.co/mcp/).
// SOLO LECTURA: las únicas herramientas permitidas son `list_accounts` (qué cuenta de negocio usar) y `get_conversation` ("Read one page of message text and attachment types").
// Ninguna herramienta que envíe, cambie o borre algo puede llamarse desde aquí.
import { createHash } from "node:crypto";
import { conEmpresa, type Pool } from "./db.js";

export const LUCIDBOT = "https://panel.lucidbot.co";
export const LUCIDBOT_MCP = `${LUCIDBOT}/mcp/`;
const PERMITIDAS: ReadonlySet<string> = new Set(["list_accounts", "get_conversation"]);
const VERSION = "2025-11-25";                  // la misma que usa la conexión web (la que LucidBot declara)

/** Error que LucidBot devolvió al ejecutar una herramienta (no de red ni de permiso). */
export class ErrorHerramienta extends Error {}
/** Los mensajes de error de LucidBot se guardan sin números: podrían traer ids o teléfonos. */
export const sinNumeros = (t: string): string => t.replace(/\d+/g, "#").replace(/\s+/g, " ").trim();

export type Llamar = (herramienta: string, argumentos: Record<string, unknown>) => Promise<unknown>;

/** Cliente MCP mínimo (initialize → tools/call) con lista cerrada de herramientas de lectura. Nunca pone el permiso en un error. */
export function clienteLucidbot(token: string, f: typeof fetch = fetch): Llamar {
  let sesion: string | null = null, id = 0, listo = false;
  const pedir = async (method: string, params: unknown, aviso = false): Promise<unknown> => {
    const n = aviso ? undefined : ++id;
    const r = await f(LUCIDBOT_MCP, { method: "POST", signal: AbortSignal.timeout(20_000), body: JSON.stringify({ jsonrpc: "2.0", id: n, method, params }),
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": VERSION, ...(sesion ? { "mcp-session-id": sesion } : {}) } });
    sesion = r.headers.get("mcp-session-id") ?? sesion;
    if (!r.ok) throw new Error(`LucidBot respondió ${r.status}`);
    if (aviso) return null;
    const t = await r.text();
    const ms = ((r.headers.get("content-type") ?? "").includes("text/event-stream") ? t.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5)) as unknown) : [JSON.parse(t) as unknown]) as { id?: unknown; result?: unknown; error?: { message?: string } }[];
    const m = ms.find((x) => x.id === n);
    if (!m) throw new Error("LucidBot no devolvió respuesta");
    if (m.error) throw new Error(`LucidBot: ${String(m.error.message ?? "error").slice(0, 200)}`);
    return m.result;
  };
  return async (herramienta, argumentos) => {
    if (!PERMITIDAS.has(herramienta)) throw new Error(`herramienta de LucidBot no permitida (solo lectura): ${herramienta}`);
    if (!listo) {
      await pedir("initialize", { protocolVersion: VERSION, capabilities: {}, clientInfo: { name: "ecomviax", version: "0.1.0" } });
      await pedir("notifications/initialized", undefined, true);
      listo = true;
    }
    const res = (await pedir("tools/call", { name: herramienta, arguments: argumentos })) as { isError?: boolean; structuredContent?: unknown; content?: { type: string; text?: string }[] };
    const texto = (res.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
    if (res.isError) throw new ErrorHerramienta(`LucidBot: ${sinNumeros(texto).slice(0, 250)}`);
    if (res.structuredContent !== undefined && res.structuredContent !== null) return res.structuredContent;
    try { return JSON.parse(texto) as unknown; } catch { return texto; }
  };
}

/** Muestra la FORMA de una respuesta sin datos de clientes: deja las claves (palabra seguida de ":") y tapa todo lo demás. */
export function forma(v: unknown): string {
  const t = typeof v === "string" ? v : JSON.stringify(v) ?? "";
  return t.slice(0, 400).replace(/("?)([A-Za-z_][\w]*)\1(\s*:)|[\p{L}]+|\d+/gu, (m, q, k, dp) => (k ? `${q}${k}${q}${dp}` : /^\d+$/.test(m) ? "#" : "a")).replace(/\s+/g, " ");
}

export interface Mensaje { clave: string; de: "cliente" | "negocio"; texto: string | null; adjunto: string | null; enviadoEn: string }

const CLIENTE = /^(in|incoming|inbound|received|contact|user|customer|client|cliente|lead|subscriber)$/i;
const NEGOCIO = /^(out|outgoing|outbound|sent|bot|agent|admin|page|business|system|flow|ai|staff|operator|assistant|human|negocio)$/i;

function quien(m: Record<string, unknown>): "cliente" | "negocio" | null {
  for (const k of ["is_outgoing", "outgoing", "from_me", "fromMe", "is_echo", "sent_by_business"]) if (typeof m[k] === "boolean") return m[k] ? "negocio" : "cliente";
  for (const k of ["incoming", "is_incoming", "from_contact", "is_inbound"]) if (typeof m[k] === "boolean") return m[k] ? "cliente" : "negocio";
  for (const k of ["direction", "sender_type", "senderType", "from", "sender", "author", "role", "origin", "source", "type", "author_type"]) {
    const v = m[k];
    const s = typeof v === "string" ? v : v && typeof v === "object" ? (v as Record<string, unknown>).type ?? (v as Record<string, unknown>).role : null;
    if (typeof s === "string") { if (CLIENTE.test(s)) return "cliente"; if (NEGOCIO.test(s)) return "negocio"; }
  }
  return null;
}

function fecha(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v)) return new Date(v < 1e12 ? v * 1000 : v).toISOString();
  if (typeof v === "string" && /^\d+$/.test(v)) return fecha(Number(v));
  if (typeof v === "string" && v) { const n = Date.parse(v); return Number.isNaN(n) ? null : new Date(n).toISOString(); }
  return null;
}

const CLAVE_TEXTO = /^(text|content|body|message|caption|message_text|text_content|value|preview|plain_text|plaintext)$/i;
/** Busca el texto del mensaje: primero en las claves conocidas y luego dentro de objetos o listas (hasta 3 niveles). */
function texto(m: unknown, nivel = 0): string | null {
  if (nivel > 3 || !m || typeof m !== "object") return null;
  if (Array.isArray(m)) { const partes = m.map((x) => (typeof x === "string" ? x : texto(x, nivel + 1))).filter((x): x is string => !!x); return partes.length ? partes.join("\n").slice(0, 4000) : null; }
  const o = m as Record<string, unknown>;
  for (const [k, v] of Object.entries(o)) if (CLAVE_TEXTO.test(k) && typeof v === "string" && v.trim()) return v.slice(0, 4000);
  for (const [k, v] of Object.entries(o)) if (v && typeof v === "object" && !/^(sender|author|from|contact|user|agent|attachments?|media|metadata|meta|buttons?|quick_replies)$/i.test(k)) { const t = texto(v, nivel + 1); if (t) return t; }
  return null;
}

/** Las claves de un mensaje y el tipo de cada valor (sin los valores), para entender una forma nueva. */
export function claves(m: unknown, nivel = 0): string {
  if (Array.isArray(m)) return `[${m.length ? claves(m[0], nivel + 1) : ""}]`;
  if (!m || typeof m !== "object") return m === null ? "null" : typeof m;
  if (nivel > 2) return "obj";
  return `{${Object.entries(m as Record<string, unknown>).slice(0, 25).map(([k, v]) => `${k}:${claves(v, nivel + 1)}`).join(",")}}`;
}

function adjunto(m: Record<string, unknown>): string | null {
  for (const k of ["attachment_type", "attachmentType", "media_type", "mediaType"]) if (typeof m[k] === "string" && m[k]) return String(m[k]).slice(0, 40);
  const a = m.attachments ?? m.attachment ?? m.media;
  const x = Array.isArray(a) ? a[0] : a;
  if (x && typeof x === "object" && typeof (x as Record<string, unknown>).type === "string") return String((x as Record<string, unknown>).type).slice(0, 40);
  if (typeof x === "string" && x) return x.slice(0, 40);
  return null;
}

function lista(v: unknown): unknown[] | null {
  if (Array.isArray(v)) return v;
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  for (const k of ["messages", "items", "data", "results", "conversation", "history", "accounts"]) { const l = lista(o[k]); if (l) return l; }
  return null;
}

/** Última forma sin texto vista (sin valores), para mostrarla en Integraciones. */
let avisoForma: string | null = null;

/** Convierte la respuesta de `get_conversation` en mensajes. Si no se entiende, falla con la forma (sin datos). */
export function parsearConversacion(v: unknown): Mensaje[] {
  const l = lista(v);
  if (!l) throw new Error(`get_conversation devolvió una forma que no se pudo leer: ${forma(v)}`);
  const out: Mensaje[] = [];
  for (const x of l) {
    if (!x || typeof x !== "object") continue;
    const m = x as Record<string, unknown>;
    const de = quien(m), cuando = fecha(m.created_at ?? m.createdAt ?? m.timestamp ?? m.date ?? m.sent_at ?? m.time ?? m.ts);
    if (!de || !cuando) throw new Error(`un mensaje de get_conversation no trae quién o cuándo: ${forma(m)}`);
    const a = adjunto(m), t = texto(m);
    const idm = m.id ?? m.message_id ?? m.messageId ?? m.mid;
    const clave = typeof idm === "string" || typeof idm === "number" ? String(idm).slice(0, 120) : createHash("sha256").update(`${de}|${cuando}|${t ?? ""}|${a ?? ""}`).digest("hex").slice(0, 32);
    out.push({ clave, de, texto: t, adjunto: a, enviadoEn: cuando });
  }
  if (out.length && out.every((m) => !m.texto && !m.adjunto)) avisoForma = `mensajes sin texto; forma: ${claves(l[0]).slice(0, 280)}`;
  return out;
}

/** Permiso de acceso de corta duración. Rota de inmediato el permiso renovable si LucidBot entrega uno nuevo. */
export async function accesoLucidbot(pool: Pool, empresa: string, f: typeof fetch = fetch): Promise<string | null> {
  const cred = await conEmpresa(pool, empresa, async (c) => (await c.query<{ client_id: string; refresh: string }>("select client_id, refresh from app.lucidbot_credenciales()")).rows[0]);
  if (!cred) return null;
  const r = await f(`${LUCIDBOT}/oauth/token`, { method: "POST", signal: AbortSignal.timeout(15_000), headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: cred.refresh, client_id: cred.client_id, resource: LUCIDBOT_MCP }).toString() });
  if (!r.ok) throw new Error(`LucidBot rechazó renovar el permiso (${r.status}); hay que volver a pulsar Conectar conversaciones`);
  const j = (await r.json()) as { access_token?: string; refresh_token?: string };
  if (!j.access_token) throw new Error("LucidBot no entregó permiso de acceso");
  if (j.refresh_token && j.refresh_token !== cred.refresh) await conEmpresa(pool, empresa, (c) => c.query("select app.lucidbot_refresh_rotar($1)", [j.refresh_token]));
  return j.access_token;
}

/** La cuenta de negocio para las llamadas: la misma que la API de LucidBot (lucidbot_vinculo.cuenta) o, si hay una sola, esa. */
export function elegirCuenta(v: unknown, preferida: string | null): string {
  const ids = (lista(v) ?? (v && typeof v === "object" ? [v] : [])).map((a) => {
    const o = a && typeof a === "object" ? (a as Record<string, unknown>) : {};
    const id = o.account_id ?? o.id ?? o.accountId;
    return typeof id === "string" || typeof id === "number" ? String(id) : null;
  }).filter((x): x is string => !!x);
  if (preferida && ids.includes(preferida)) return preferida;
  if (ids.length === 1) return ids[0]!;
  throw new Error(ids.length ? `LucidBot ofrece ${ids.length} cuentas y ninguna coincide con la vinculada` : `list_accounts devolvió una forma que no se pudo leer: ${forma(v)}`);
}

/** Lee el texto de quienes tuvieron actividad nueva (máx. `tope` personas por vuelta, últimos 60 días) y lo guarda. */
export async function leerMensajes(pool: Pool, empresa: string, llamar: Llamar, tope = 40): Promise<{ personas: number; mensajes: number }> {
  const pendientes = await conEmpresa(pool, empresa, async (c) => (await c.query<{ id_externo: string; ultima_interaccion: string }>(
    `select id_externo, ultima_interaccion from public.lucidbot_contactos
      where ultima_interaccion > now() - interval '60 days' and (mensajes_hasta is null or ultima_interaccion > mensajes_hasta)
      order by ultima_interaccion desc limit $1`, [tope])).rows);
  if (!pendientes.length) return { personas: 0, mensajes: 0 };
  const preferida = await conEmpresa(pool, empresa, async (c) => (await c.query<{ cuenta: string | null }>("select cuenta::text as cuenta from public.lucidbot_vinculo where company_id = $1", [empresa])).rows[0]?.cuenta ?? null);
  const cuenta = elegirCuenta(await llamar("list_accounts", { limit: 50 }), preferida);
  // El tipo de contact_id no está documentado: primero como número y, si LucidBot lo rechaza, como texto.
  let comoTexto = false;
  const leer = async (id: string): Promise<unknown> => {
    if (comoTexto || !/^\d+$/.test(id)) return llamar("get_conversation", { contact_id: id, limit: 50, account_id: cuenta });
    try { return await llamar("get_conversation", { contact_id: Number(id), limit: 50, account_id: cuenta }); }
    catch (e) { if (!(e instanceof ErrorHerramienta)) throw e; comoTexto = true; return llamar("get_conversation", { contact_id: id, limit: 50, account_id: cuenta }); }
  };
  let mensajes = 0;
  for (const p of pendientes) {
    const ms = parsearConversacion(await leer(p.id_externo));
    await conEmpresa(pool, empresa, async (c) => {
      for (const m of ms) await c.query(
        `insert into public.lucidbot_mensajes (company_id, contacto_id, clave, de, texto, adjunto, enviado_en) values ($1,$2,$3,$4,$5,$6,$7)
         on conflict (company_id, contacto_id, clave) do update set texto = excluded.texto, adjunto = excluded.adjunto, leido_en = now()`,
        [empresa, p.id_externo, m.clave, m.de, m.texto, m.adjunto, m.enviadoEn]);
      await c.query("update public.lucidbot_contactos set mensajes_hasta = $3 where company_id = $1 and id_externo = $2", [empresa, p.id_externo, p.ultima_interaccion]);
    });
    mensajes += ms.length;
  }
  await conEmpresa(pool, empresa, (c) => c.query("delete from public.lucidbot_mensajes where company_id = $1 and enviado_en < now() - interval '60 days'", [empresa]));
  return { personas: pendientes.length, mensajes };
}

/** Una vuelta completa. Nunca lanza: el resultado queda en lucidbot_oauth (visible en Integraciones) y en el log, sin datos de clientes. */
export async function vueltaMensajes(pool: Pool, empresa: string, log: (m: string, e?: Record<string, unknown>) => void, f: typeof fetch = fetch): Promise<void> {
  try {
    const token = await accesoLucidbot(pool, empresa, f);
    if (!token) return;   // no conectó conversaciones
    const r = await leerMensajes(pool, empresa, clienteLucidbot(token, f));
    await conEmpresa(pool, empresa, (c) => c.query("select app.lucidbot_mensajes_marcar('ok', $1)", [avisoForma]));
    avisoForma = null;
    log("lucidbot mensajes leídos", r);
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : "error desconocido";
    await conEmpresa(pool, empresa, (c) => c.query("select app.lucidbot_mensajes_marcar('error', $1)", [mensaje])).catch(() => undefined);
    log("lucidbot mensajes no se pudieron leer", { error: mensaje.slice(0, 300) });
  }
}
