// LucidBot (solo LECTURA): receptor de avisos (webhooks). Guarda cada aviso tal cual llega; no envía nada a los clientes.
// Se activa solo si existen LUCIDBOT_WEBHOOK_SECRET y LUCIDBOT_EMPRESA_ID. La clave va en la ruta: POST /webhooks/lucidbot/<clave>.
import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type Server } from "node:http";
import { conEmpresa, type Pool } from "./db.js";

export const LIMITE_CUERPO = 256 * 1024;

export interface EventoLucidbot { huella: string; tipo: string; contactoId: string | null; payload: unknown }

/** Compara la clave de la ruta con la esperada sin filtrar información por tiempo. */
export function claveValida(recibida: string, esperada: string): boolean {
  const a = createHash("sha256").update(recibida).digest(), b = createHash("sha256").update(esperada).digest();
  return esperada.length >= 16 && timingSafeEqual(a, b);
}

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : typeof v === "number" ? String(v) : null);

/** No inventa el formato de LucidBot: busca campos habituales y, si no los hay, guarda el aviso igualmente como "desconocido". */
export function normalizarEvento(cuerpo: string): EventoLucidbot | null {
  let j: unknown;
  try { j = JSON.parse(cuerpo); } catch { return null; }
  if (typeof j !== "object" || j === null || Array.isArray(j)) return null;
  const o = j as Record<string, unknown>;
  const contacto = (typeof o.contact === "object" && o.contact !== null ? (o.contact as Record<string, unknown>) : {});
  return {
    huella: createHash("sha256").update(cuerpo).digest("hex"),
    tipo: texto(o.event) ?? texto(o.type) ?? texto(o.event_type) ?? "desconocido",
    contactoId: texto(o.contact_id) ?? texto(contacto.id) ?? texto(o.user_id),
    payload: j,
  };
}

export async function guardarEvento(pool: Pool, empresa: string, e: EventoLucidbot): Promise<boolean> {
  return conEmpresa(pool, empresa, async (c) => {
    const r = await c.query(
      `insert into public.lucidbot_eventos (company_id, huella, tipo, contacto_id, payload) values ($1,$2,$3,$4,$5)
       on conflict (company_id, huella) do nothing`,
      [empresa, e.huella, e.tipo, e.contactoId, JSON.stringify(e.payload)]);
    return (r.rowCount ?? 0) > 0;
  });
}

export function servidorLucidbot(pool: Pool, empresa: string, clave: string, log: (m: string, x?: Record<string, unknown>) => void): Server {
  return createServer((req, res) => {
    const fin = (codigo: number, cuerpo = "") => { res.writeHead(codigo, { "content-type": "text/plain" }); res.end(cuerpo); };
    const m = /^\/webhooks\/lucidbot\/([^/?]+)$/.exec((req.url ?? "").split("?")[0] ?? "");
    if (req.method === "GET" && req.url === "/salud") return fin(200, "ok");
    if (req.method !== "POST" || !m || !claveValida(decodeURIComponent(m[1]!), clave)) return fin(404);
    let total = 0; const trozos: Buffer[] = [];
    req.on("data", (t: Buffer) => { total += t.length; if (total > LIMITE_CUERPO) { fin(413); req.destroy(); } else trozos.push(t); });
    req.on("end", () => {
      if (total > LIMITE_CUERPO) return;
      const e = normalizarEvento(Buffer.concat(trozos).toString("utf8"));
      if (!e) return fin(400);
      guardarEvento(pool, empresa, e).then((nuevo) => { log("aviso de lucidbot", { tipo: e.tipo, nuevo }); fin(200, "ok"); })
        .catch((err) => { log("error guardando aviso de lucidbot", { error: String(err) }); fin(500); });
    });
  });
}
