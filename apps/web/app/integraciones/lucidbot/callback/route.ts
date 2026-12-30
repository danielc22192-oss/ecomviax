import { NextResponse, type NextRequest } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { LUCIDBOT, LUCIDBOT_ALCANCE, LUCIDBOT_MCP, listarHerramientas, type Herramienta } from "@/lib/lucidbot_mcp";
import { origenDe } from "@/lib/oauth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** LucidBot vuelve aquí con un código de un solo uso. El permiso renovable va directo a Vault y se anota qué funciones ofrece. */
export async function GET(req: NextRequest) {
  const origen = origenDe(req.headers), fin = (q: string) => NextResponse.redirect(new URL(`/integraciones?lucid=${q}`, origen));
  const p = req.nextUrl.searchParams, code = p.get("code"), state = p.get("state"), iss = p.get("iss");
  if (p.get("error") || !code || !state) return fin("denegado");
  if (iss && iss !== LUCIDBOT) return fin("denegado");   // RFC 9207: la respuesta debe venir de LucidBot
  const supabase = await crearClienteServidor();
  const { data } = await supabase.rpc("lucidbot_oauth_pendiente_leer", { p_state: state });
  const fila = (data as { client_id: string; redirect_uri: string; code_verifier: string }[] | null)?.[0];
  if (!fila) return fin("estado");
  let t: { access_token?: string; refresh_token?: string; scope?: string };
  try {
    const r = await fetch(`${LUCIDBOT}/oauth/token`, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: fila.redirect_uri, client_id: fila.client_id, code_verifier: fila.code_verifier, resource: LUCIDBOT_MCP }),
    });
    if (!r.ok) return fin("canje");
    t = await r.json();
  } catch { return fin("red"); }
  if (!t.access_token || !t.refresh_token) return fin("canje");
  let lista: Herramienta[] = [];
  try { lista = await listarHerramientas(t.access_token); } catch (e) { console.error("lucidbot mcp: no se leyó la lista de funciones:", e instanceof Error ? e.message : "error"); }
  const { error } = await supabase.rpc("lucidbot_oauth_guardar", { p_client_id: fila.client_id, p_refresh: t.refresh_token, p_alcance: t.scope ?? LUCIDBOT_ALCANCE, p_herramientas: lista });
  if (error) console.error("lucidbot: no se guardó la conexión:", error.code, error.message);
  return fin(error ? (error.code === "42501" ? "permiso" : "guardar") : lista.length ? "conversaciones" : "sin_lista");
}
