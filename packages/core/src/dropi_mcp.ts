// Lectura REAL de pedidos desde el servidor MCP oficial de Dropi (https://mcp.dropi.co/mcp). Solo LECTURA:
// las únicas herramientas permitidas son `list_orders`, `get_customer_fingerprint_profile` (huella del comprador) y `get_order` (dirección del pedido); las tres de lectura; `create_order` y cualquier otra escritura quedan bloqueadas aquí.
// La forma de la respuesta se tomó de una llamada real de lectura (columnas order_id, status, customer_name, city, total, ...).
import { parsearHuella } from "./huella.ts";
import type { PedidoExterno, ProveedorPedidos } from "./pedidos.ts";

export const DROPI_MCP_URL = "https://mcp.dropi.co/mcp";
const HERRAMIENTAS_PERMITIDAS: ReadonlySet<string> = new Set(["list_orders", "get_customer_fingerprint_profile", "get_order"]);

export type Llamar = (herramienta: string, argumentos: Record<string, unknown>) => Promise<string>;

/** Separa una línea de valores separados por comas respetando comillas dobles. */
function separar(linea: string): string[] {
  const out: string[] = [];
  let actual = "", entre = false, hubo = false;
  for (let i = 0; i < linea.length; i++) {
    const ch = linea[i]!;
    if (entre) {
      if (ch === '"') { if (linea[i + 1] === '"') { actual += '"'; i++; } else entre = false; }
      else actual += ch;
    } else if (ch === '"') { entre = true; hubo = true; }
    else if (ch === ",") { out.push(actual); actual = ""; hubo = false; }
    else actual += ch;
  }
  out.push(actual);
  void hubo;
  return out.map((v) => v.trim());
}

function valor(v: string): string {
  const t = v.trim();
  return t.length >= 2 && t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1).replace(/\\(["\\])/g, "$1") : t;
}

/** Forma "lista" de la respuesta (la que Dropi usa cuando hay varios pedidos): `- clave: valor` y claves indentadas.
 *  Los objetos anidados (más indentados) se ignoran: solo importan los campos planos del pedido. */
function parsearLista(lineas: string[]): Record<string, string>[] {
  const filas: Record<string, string>[] = [];
  let actual: Record<string, string> | null = null;
  let sangriaGuion = -1, sangriaClave = -1;
  for (const l of lineas) {
    if (!l.trim()) continue;
    const sangria = l.length - l.trimStart().length;
    const guion = /^(\s*)- ([A-Za-z_]\w*):(?:\s(.*))?$/.exec(l);
    if (guion && (sangriaGuion < 0 || guion[1]!.length === sangriaGuion)) {
      sangriaGuion = guion[1]!.length;
      sangriaClave = sangriaGuion + 2;
      actual = {};
      filas.push(actual);
      if (guion[3]) actual[guion[2]!] = valor(guion[3]);
      continue;
    }
    if (sangriaGuion < 0 || sangria < sangriaGuion || (sangria === sangriaGuion && !l.trimStart().startsWith("-"))) break; // terminó la lista
    const clave = /^\s*([A-Za-z_]\w*):(?:\s(.*))?$/.exec(l);
    if (actual && clave && sangria === sangriaClave && clave[2]) actual[clave[1]!] = valor(clave[2]);
  }
  return filas;
}

/** Convierte la respuesta de `list_orders` (tabla `items[N]{col,col}:` o JSON) en filas con nombre de columna. */
export function parsearTabla(texto: string): Record<string, string>[] {
  const t = texto.trim();
  if (t.startsWith("{") || t.startsWith("[")) {
    const j = JSON.parse(t) as unknown;
    const lista = Array.isArray(j) ? j : ((j as { items?: unknown }).items as unknown[] | undefined) ?? [];
    return lista.map((o) => Object.fromEntries(Object.entries(o as Record<string, unknown>).map(([k, v]) => [k, v == null ? "" : String(v)])));
  }
  const lineas = texto.split(/\r?\n/);
  const j = lineas.findIndex((l) => /^\s*items\[\d+\]:\s*$/.test(l));
  if (j >= 0) return parsearLista(lineas.slice(j + 1));
  const i = lineas.findIndex((l) => /^\s*items\[\d+\]\{[^}]*\}:\s*$/.test(l));
  if (i < 0) return [];
  const cols = /\{([^}]*)\}/.exec(lineas[i]!)![1]!.split(",").map((c) => c.trim());
  const filas: Record<string, string>[] = [];
  for (const l of lineas.slice(i + 1)) {
    if (!/^\s+\S/.test(l)) break; // las filas van indentadas; "count:" y lo demás no
    const v = separar(l.trim());
    filas.push(Object.fromEntries(cols.map((c, k) => [c, v[k] ?? ""])));
  }
  return filas;
}

/** Saca `address` del bloque `customer` de la respuesta de `get_order` (texto `clave: valor` indentado). */
export function parsearDireccion(texto: string): string | null {
  const m = /^\s+address:\s*(.*?)\s*$/m.exec(texto);
  return m && m[1] ? valor(m[1]) : null;
}

interface Opciones { url?: string; token: string; fetch?: typeof fetch }

/** Cliente mínimo del protocolo MCP sobre HTTP (initialize → tools/call). Acepta respuesta JSON o text/event-stream. */
export function crearClienteMcp(o: Opciones): { llamar: Llamar } {
  const f = o.fetch ?? fetch;
  const url = o.url ?? DROPI_MCP_URL;
  let sesion: string | null = null;
  let id = 0;
  let listo = false;

  async function enviar(cuerpo: Record<string, unknown>, esperaRespuesta: boolean): Promise<unknown> {
    const cab: Record<string, string> = {
      authorization: `Bearer ${o.token}`, "content-type": "application/json", accept: "application/json, text/event-stream",
    };
    if (sesion) cab["mcp-session-id"] = sesion;
    const r = await f(url, { method: "POST", headers: cab, body: JSON.stringify(cuerpo) });
    const s = r.headers.get("mcp-session-id");
    if (s) sesion = s;
    if (!r.ok) throw new Error(`Dropi respondió ${r.status}`);
    if (!esperaRespuesta) return null;
    const texto = await r.text();
    const tipo = r.headers.get("content-type") ?? "";
    const mensajes: unknown[] = tipo.includes("text/event-stream")
      ? texto.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5).trim()) as unknown)
      : [JSON.parse(texto) as unknown];
    const esperado = cuerpo.id;
    const m = mensajes.find((x) => (x as { id?: unknown }).id === esperado) as { result?: unknown; error?: { message?: string } } | undefined;
    if (!m) throw new Error("Dropi no devolvió respuesta");
    if (m.error) throw new Error(`Dropi: ${m.error.message ?? "error"}`);
    return m.result;
  }

  async function iniciar(): Promise<void> {
    if (listo) return;
    await enviar({ jsonrpc: "2.0", id: ++id, method: "initialize",
      params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "ecomviax", version: "0.1.0" } } }, true);
    await enviar({ jsonrpc: "2.0", method: "notifications/initialized" }, false);
    listo = true;
  }

  return {
    async llamar(herramienta, argumentos) {
      if (!HERRAMIENTAS_PERMITIDAS.has(herramienta)) throw new Error(`herramienta de Dropi no permitida (solo lectura): ${herramienta}`);
      await iniciar();
      const res = (await enviar({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name: herramienta, arguments: argumentos } }, true)) as
        { isError?: boolean; content?: { type: string; text?: string }[] };
      const texto = (res.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
      if (res.isError) throw new Error(`Dropi: ${texto.slice(0, 200)}`);
      return texto;
    },
  };
}

const dia = (d: Date): string => d.toISOString().slice(0, 10);

/** Proveedor real. Dropi no informa la fecha de la última actualización: se toma la hora en que ECOMVIAX vio el estado actual. */
export function crearProveedorDropiMcp(o: { llamar: Llamar; ahora?: () => Date; dias?: number; maxPaginas?: number }): ProveedorPedidos {
  const ahora = o.ahora ?? (() => new Date());
  const dias = Math.min(Math.max(o.dias ?? 60, 1), 89);
  const maxPaginas = o.maxPaginas ?? 30;
  return {
    nombre: "dropi",
    modo: "real",
    async direccionDe(idExterno) {
      if (!/^\d{1,20}$/.test(idExterno)) return null;
      return parsearDireccion(await o.llamar("get_order", { id: idExterno }));
    },
    async huellaDe(telefono) {
      const digitos = telefono.replace(/\D/g, "");
      if (digitos.length < 7 || digitos.length > 15) return null;
      return parsearHuella(await o.llamar("get_customer_fingerprint_profile", { phone: digitos }));
    },
    async listarPedidos({ limite }) {
      const hoy = ahora();
      const desde = dia(new Date(hoy.getTime() - (dias - 1) * 86_400_000));
      const hasta = dia(new Date(hoy.getTime() + 86_400_000));
      const visto = hoy.toISOString();
      const lista: PedidoExterno[] = [];
      const ids = new Set<string>();
      for (let p = 0; p < maxPaginas; p++) {
        const texto = await o.llamar("list_orders", { from: desde, until: hasta, start: p * 100, result_number: 100 });
        const filas = parsearTabla(texto);
        // Si Dropi contestó algo que no se entiende, se falla en voz alta (con la forma, sin datos) en vez de "leer 0 pedidos" en silencio.
        if (!filas.length && texto.trim() && !/items\[0\]|"items"\s*:\s*\[\s*\]|count:\s*0\b/.test(texto))
          throw new Error(`Dropi devolvió un formato que no se pudo leer (${texto.length} caracteres): ${texto.trim().slice(0, 90).replace(/\d/g, "#").replace(/\s+/g, " ")}`);
        if (filas.length && !filas.some((f) => f.order_id))
          throw new Error(`Dropi devolvió pedidos sin la columna order_id; columnas: ${Object.keys(filas[0]!).join(",").slice(0, 200)}`);
        for (const f of filas) {
          const idExterno = f.order_id;
          if (!idExterno || ids.has(idExterno) || !f.status) continue;
          ids.add(idExterno);
          const transportadora = f.shipping_company ? f.shipping_company.toUpperCase() : null;
          const creado = /^\d{4}-\d{2}-\d{2}T[\d:]+$/.test(f.created_at ?? "") ? `${f.created_at}-05:00` : (f.created_at ?? "");
          const creadoEn = Number.isNaN(Date.parse(creado)) ? visto : new Date(creado).toISOString();
          lista.push({
            idExterno, estadoExterno: f.status, transportadora, guia: f.tracking_code || null,
            total: Number(f.total) || 0, moneda: f.currency || "COP",
            clienteNombre: f.customer_name ?? "", clienteCiudad: f.city ?? "", clienteTelefono: f.customer_phone ?? "",
            creadoEn, actualizadoEn: visto, historial: [{ estadoExterno: f.status, ocurridoEn: visto }],
          });
          if (limite && lista.length >= limite) return lista;
        }
        if (filas.length < 100) break;
      }
      return lista;
    },
  };
}
