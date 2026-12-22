"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import { DROPI_ALCANCE, DROPI_MCP, aleatorio, desafioPkce, origenDe } from "@/lib/oauth";

const volver = (q: string) => redirect(`/integraciones?${q}`);

/** Paso 1: registra la app en Dropi, guarda estado + verificador PKCE y manda a la persona a iniciar sesión en Dropi. */
export async function conectarDropi() {
  const origen = origenDe(await headers());
  const redirectUri = `${origen}/integraciones/dropi/callback`;
  let destino: string;
  try {
    const reg = await fetch(`${DROPI_MCP}/oauth/register`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: "ECOMVIAX", redirect_uris: [redirectUri], grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"], token_endpoint_auth_method: "none", scope: DROPI_ALCANCE,
      }),
    });
    if (!reg.ok) return volver("error=registro");
    const { client_id } = (await reg.json()) as { client_id?: string };
    if (!client_id) return volver("error=registro");
    const state = aleatorio(24), verificador = aleatorio(48);
    const supabase = await crearClienteServidor();
    const { error } = await supabase.rpc("dropi_oauth_iniciar", { p_state: state, p_client_id: client_id, p_redirect: redirectUri, p_verifier: verificador });
    if (error) return volver("error=permiso");
    const u = new URL(`${DROPI_MCP}/login/authorize`);
    u.search = new URLSearchParams({
      response_type: "code", client_id, redirect_uri: redirectUri, scope: DROPI_ALCANCE, state,
      code_challenge: desafioPkce(verificador), code_challenge_method: "S256", resource: `${DROPI_MCP}/mcp`,
    }).toString();
    destino = u.toString();
  } catch {
    return volver("error=red");
  }
  redirect(destino);
}

export async function desconectarDropi() {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("dropi_oauth_desconectar");
  volver(error ? "error=permiso" : "desconectado=1");
}

/** Activa la lectura REAL (solo lectura) de pedidos de Dropi. Solo propietario/admin; la base exige Dropi conectada y sin datos simulados. */
export async function activarLecturaReal() {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("conectar_dropi_real");
  if (!error) return volver("real=activada");
  return volver(error.code === "P0001" ? "error=simulados" : error.code === "P0002" ? "error=sin_dropi" : "error=permiso");
}
