"use server";
import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { LUCIDBOT, LUCIDBOT_ALCANCE, LUCIDBOT_MCP } from "@/lib/lucidbot_mcp";
import { aleatorio, desafioPkce, origenDe } from "@/lib/oauth";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Vincula LucidBot y pide una lectura (solo GET) de etiquetas, flujos y campos. Solo propietario/admin; la base lo exige. */
export async function vincularLucidbot() {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("vincular_lucidbot");
  redirect(error ? "/integraciones?lucid=permiso" : "/integraciones?lucid=ok");
}

const volver = (q: string) => redirect(`/integraciones?lucid=${q}`);

/** Registra a ECOMVIAX en LucidBot y manda a la persona a iniciar sesión allá. Mismo camino que Dropi (OAuth con PKCE). */
export async function conectarConversaciones() {
  const redirectUri = `${origenDe(await headers())}/integraciones/lucidbot/callback`;
  let destino: string;
  try {
    const reg = await fetch(`${LUCIDBOT}/oauth/register`, {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ client_name: "ECOMVIAX", redirect_uris: [redirectUri], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none", scope: LUCIDBOT_ALCANCE }),
    });
    const { client_id } = (reg.ok ? await reg.json() : {}) as { client_id?: string };
    if (!client_id) return volver("registro");
    const state = aleatorio(24), verificador = aleatorio(48);
    const supabase = await crearClienteServidor();
    const { error } = await supabase.rpc("lucidbot_oauth_iniciar", { p_state: state, p_client_id: client_id, p_redirect: redirectUri, p_verifier: verificador });
    if (error) return volver("permiso");
    const u = new URL(`${LUCIDBOT}/oauth/authorize`);
    u.search = new URLSearchParams({ response_type: "code", client_id, redirect_uri: redirectUri, scope: LUCIDBOT_ALCANCE, state, code_challenge: desafioPkce(verificador), code_challenge_method: "S256", resource: LUCIDBOT_MCP }).toString();
    destino = u.toString();
  } catch (e) {
    unstable_rethrow(e);
    return volver("red");
  }
  redirect(destino);
}

export async function desconectarConversaciones() {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("lucidbot_oauth_desconectar");
  volver(error ? "permiso" : "desconectado");
}
