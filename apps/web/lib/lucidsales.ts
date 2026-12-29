// API oficial de Lucid Sales (https://panel.lucidsales.co/b/swagger/, revisada el 29-dic-2026). La clave va en Authorization, sin "Bearer".
// La API deja leer productos y crear o cambiar pedidos. No tiene lectura de pedidos ni envío de plantillas: eso se ve por LucidBot o en su panel.
export type Conexion = { ok: true; productos: number | null } | { ok: false; mensaje: string };

/** Comprueba la clave con una lectura (GET). No crea ni cambia nada. */
export async function probarLucidSales(clave: string, f: typeof fetch = fetch): Promise<Conexion> {
  try {
    const r = await f("https://panel.lucidsales.co/b/api/v1/products", { headers: { Authorization: clave.trim(), accept: "application/json" }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000) });
    if (r.status === 401 || r.status === 403) return { ok: false, mensaje: "Lucid Sales no aceptó la clave. Revisa que esté completa." };
    if (!r.ok) return { ok: false, mensaje: `Lucid Sales respondió con un error (${r.status}). Intenta más tarde.` };
    if (!r.headers.get("content-type")?.includes("json")) return { ok: false, mensaje: "Lucid Sales respondió algo inesperado. Intenta más tarde." };
    const j = (await r.json()) as { ok?: unknown; data?: unknown; products?: unknown } | unknown[];
    if (!Array.isArray(j) && j.ok === false) return { ok: false, mensaje: "Lucid Sales no aceptó la consulta. Revisa la clave." };
    const lista = Array.isArray(j) ? j : j.data ?? j.products;
    return { ok: true, productos: Array.isArray(lista) ? lista.length : null };
  } catch { return { ok: false, mensaje: "Lucid Sales no contestó. Intenta de nuevo en un momento." }; }
}
