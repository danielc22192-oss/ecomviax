import { createHash, randomBytes } from "node:crypto";

export const DROPI_MCP = "https://mcp.dropi.co";
export const DROPI_ALCANCE = "read:orders"; // solo lectura de pedidos; nunca write:*

const b64url = (b: Buffer) => b.toString("base64url");
export const aleatorio = (bytes = 32) => b64url(randomBytes(bytes));
/** PKCE S256 (RFC 7636): base64url(sha256(verifier)). */
export const desafioPkce = (verificador: string) => b64url(createHash("sha256").update(verificador).digest());

/** Dirección pública de esta app, para el retorno de Dropi (solo se confía en https o localhost). */
export function origenDe(h: Headers): string {
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host)) throw new Error("host inválido");
  return `${proto}://${host}`;
}
