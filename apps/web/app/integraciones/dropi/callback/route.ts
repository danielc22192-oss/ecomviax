import { NextResponse, type NextRequest } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { DROPI_MCP, origenDe } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/** Paso 2: Dropi vuelve aquí con un código de un solo uso. Se canjea en el servidor; el permiso renovable va directo a Vault. */
export async function GET(req: NextRequest) {
  const origen = origenDe(req.headers);
  const fin = (q: string) => NextResponse.redirect(new URL(`/integraciones?${q}`, origen));
  const p = req.nextUrl.searchParams;
  const code = p.get("code"), state = p.get("state");
  if (p.get("error") || !code || !state) return fin("error=denegado");

  const supabase = await crearClienteServidor();
  const { data: pend } = await supabase.rpc("dropi_oauth_pendiente_leer", { p_state: state });
  const fila = (pend as { client_id: string; redirect_uri: string; code_verifier: string }[] | null)?.[0];
  if (!fila) return fin("error=estado");

  let tokens: { refresh_token?: string; scope?: string };
  try {
    const r = await fetch(`${DROPI_MCP}/oauth/token`, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code", code, redirect_uri: fila.redirect_uri, client_id: fila.client_id,
        code_verifier: fila.code_verifier, resource: `${DROPI_MCP}/mcp`,
      }),
    });
    if (!r.ok) return fin("error=canje");
    tokens = await r.json();
  } catch {
    return fin("error=red");
  }
  if (!tokens.refresh_token) return fin("error=sin_renovable");
  // Nunca se escribe el token en logs ni en la respuesta.
  const { error } = await supabase.rpc("dropi_oauth_guardar", { p_client_id: fila.client_id, p_refresh: tokens.refresh_token, p_alcance: tokens.scope ?? "read:orders" });
  return fin(error ? "error=permiso" : "ok=1");
}
