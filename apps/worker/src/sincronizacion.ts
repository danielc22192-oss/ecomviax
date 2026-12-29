// Sincronización de pedidos (solo LECTURA del proveedor): simulado o real (Dropi por MCP, con el permiso OAuth de solo lectura).
import { ESTADOS_FINALES, detectarOficina, crearClienteMcp, crearProveedorDropiMcp, crearProveedorSimulado, normalizarEstado, type HuellaCliente, type PedidoExterno, type PedidoOficina, type ProveedorPedidos } from "@ecomviax/core";
import { conEmpresa, type Pool } from "./db.js";
import type { Manejador, Trabajo } from "./handlers.js";
import { apuntarPorConfirmar } from "./lucidbot_datos.js";
import { huella } from "./shopify.js";

export interface ResultadoSync { leidos: number; creados: number; actualizados: number }

const MAX_HUELLAS_POR_LECTURA = 60;   // tope por lectura (cada 10 min) para no saturar a Dropi
const HUELLA_VIGENTE_MS = 24 * 3600_000;            // pedidos en curso: se refresca cada día
const HUELLA_FINAL_VIGENTE_MS = 7 * 24 * 3600_000;  // pedidos terminados: basta una vez por semana

/** Orden de consulta: primero los pedidos en curso, luego los terminados del más reciente al más antiguo. Puro, para probarlo. */
export function elegirParaHuella(pedidos: PedidoExterno[], recientes: Set<string>, max: number): PedidoExterno[] {
  const conTel = pedidos.filter((p) => p.clienteTelefono && !recientes.has(p.idExterno));
  const esFinal = (p: PedidoExterno) => ESTADOS_FINALES.includes(normalizarEstado(p.estadoExterno, p.transportadora));
  const vivos = conTel.filter((p) => !esFinal(p));
  const finales = conTel.filter(esFinal).sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
  return [...vivos, ...finales].slice(0, max);
}

/** Pide la huella (solo lectura) de TODOS los pedidos leídos que la necesitan: los en curso cada 24 h y los terminados cada 7 días.
 *  Antes solo se pedía para los pedidos en curso, por eso casi ningún pedido entregado o devuelto la tenía.
 *  Mapa idExterno → huella (null = Dropi no la encontró). Un fallo de Dropi aquí nunca rompe la sincronización de pedidos. */
async function consultarHuellas(pool: Pool, empresa: string, proveedor: ProveedorPedidos, pedidos: PedidoExterno[]): Promise<Map<string, HuellaCliente | null>> {
  const mapa = new Map<string, HuellaCliente | null>();
  if (!proveedor.huellaDe) return mapa;
  const candidatos = pedidos.filter((p) => p.clienteTelefono);
  if (!candidatos.length) return mapa;
  const recientes = await conEmpresa(pool, empresa, async (c) => new Set((await c.query<{ id_externo: string }>(
    `select id_externo from public.pedidos where proveedor = $1 and id_externo = any($2)
       and huella_en > now() - (case when estado in ('entregado','devuelto','cancelado') then $4 else $3 end || ' milliseconds')::interval`,
    [proveedor.nombre, candidatos.map((p) => p.idExterno), String(HUELLA_VIGENTE_MS), String(HUELLA_FINAL_VIGENTE_MS)])).rows.map((r) => r.id_externo)));
  const porTelefono = new Map<string, HuellaCliente | null>();
  for (const p of elegirParaHuella(candidatos, recientes, MAX_HUELLAS_POR_LECTURA)) {
    const tel = p.clienteTelefono!;
    try {
      if (!porTelefono.has(tel)) porTelefono.set(tel, await proveedor.huellaDe(tel));
      mapa.set(p.idExterno, porTelefono.get(tel) ?? null);
    } catch { /* se reintenta en la próxima lectura */ }
  }
  return mapa;
}

const MAX_OFICINAS_POR_LECTURA = 40;

/** Para pedidos pendientes de confirmar: lee la dirección (solo lectura) y detecta "reclamar en oficina". El texto no se guarda.
 *  Mapa idExterno → resultado. Un fallo de Dropi nunca rompe la sincronización. */
async function consultarOficinas(pool: Pool, empresa: string, proveedor: ProveedorPedidos, pedidos: PedidoExterno[]): Promise<Map<string, PedidoOficina>> {
  const mapa = new Map<string, PedidoOficina>();
  if (!proveedor.direccionDe) return mapa;
  const pendientes = pedidos.filter((p) => normalizarEstado(p.estadoExterno, p.transportadora) === "pendiente");
  if (!pendientes.length) return mapa;
  const recientes = await conEmpresa(pool, empresa, async (c) => new Set((await c.query<{ id_externo: string }>(
    "select id_externo from public.pedidos where proveedor = $1 and id_externo = any($2) and oficina_revisada_en > now() - ($3 || ' milliseconds')::interval",
    [proveedor.nombre, pendientes.map((p) => p.idExterno), String(HUELLA_VIGENTE_MS)])).rows.map((r) => r.id_externo)));
  for (const p of pendientes.filter((x) => !recientes.has(x.idExterno)).slice(0, MAX_OFICINAS_POR_LECTURA)) {
    try { mapa.set(p.idExterno, detectarOficina(await proveedor.direccionDe(p.idExterno))); } catch { /* se reintenta en la próxima lectura */ }
  }
  return mapa;
}

/** Lee del proveedor y guarda pedidos + historial dentro de la empresa fijada. Idempotente: repetirla no duplica nada. */
export async function sincronizarPedidos(pool: Pool, empresa: string, proveedor: ProveedorPedidos): Promise<ResultadoSync> {
  const sincId = await conEmpresa(pool, empresa, async (c) => {
    // El modo del proveedor debe coincidir con el de la conexión: lo real solo corre si el propietario lo activó (conectar_dropi_real).
    const con = await c.query("select 1 from public.conexiones where proveedor = $1 and estado = 'activa' and modo = $2", [proveedor.nombre, proveedor.modo]);
    if (!con.rowCount) throw new Error(proveedor.modo === "real" ? "lectura real no autorizada para esta empresa" : "sin conexión activa");
    return (await c.query<{ id: string }>(
      "insert into public.sincronizaciones (company_id, proveedor, modo) values ($1, $2, $3) returning id", [empresa, proveedor.nombre, proveedor.modo],
    )).rows[0]!.id;
  });

  try {
    const pedidos = await proveedor.listarPedidos({});
    const huellas = await consultarHuellas(pool, empresa, proveedor, pedidos);
    const oficinas = await consultarOficinas(pool, empresa, proveedor, pedidos);
    if (proveedor.modo === "real") await apuntarPorConfirmar(pool, empresa, pedidos
      .filter((p) => p.clienteTelefono && normalizarEstado(p.estadoExterno, p.transportadora) === "pendiente").map((p) => p.clienteTelefono!));
    return await conEmpresa(pool, empresa, async (c) => {
      let creados = 0, actualizados = 0;
      for (const p of pedidos) {
        const estado = normalizarEstado(p.estadoExterno, p.transportadora);
        const r = await c.query<{ id: string; creado: boolean }>(
          `insert into public.pedidos (company_id, proveedor, id_externo, estado, estado_externo, transportadora, guia, total, moneda,
                                       cliente_nombre, cliente_ciudad, creado_externo, actualizado_externo, simulado)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           on conflict (company_id, proveedor, id_externo) do update set
             estado = excluded.estado, estado_externo = excluded.estado_externo, transportadora = excluded.transportadora,
             guia = excluded.guia, total = excluded.total, actualizado_externo = excluded.actualizado_externo, sincronizado_en = now()
             where public.pedidos.actualizado_externo < excluded.actualizado_externo
               and (public.pedidos.estado_externo, public.pedidos.guia, public.pedidos.transportadora)
                   is distinct from (excluded.estado_externo, excluded.guia, excluded.transportadora)
           returning id, (xmax = 0) as creado`,
          [empresa, proveedor.nombre, p.idExterno, estado, p.estadoExterno, p.transportadora, p.guia, p.total, p.moneda,
           p.clienteNombre, p.clienteCiudad, p.creadoEn, p.actualizadoEn, proveedor.modo === "simulado"],
        );
        const fila = r.rows[0];
        if (fila) { if (fila.creado) creados++; else actualizados++; }
        // La huella del teléfono (nunca el número) sirve para cruzar con Shopify; se completa también en pedidos sin cambios.
        const h = huella(p.clienteTelefono ?? "");
        if (h) await c.query("update public.pedidos set telefono_hash = $1 where company_id = $2 and proveedor = $3 and id_externo = $4 and telefono_hash is distinct from $1", [h, empresa, proveedor.nombre, p.idExterno]);
        const hc = huellas.get(p.idExterno);
        if (hc !== undefined) await c.query(
          `update public.pedidos set huella_entrega = $4, huella_devolucion = $5, huella_en = now()
           where company_id = $1 and proveedor = $2 and id_externo = $3`,
          [empresa, proveedor.nombre, p.idExterno, hc ? Math.round(hc.entrega) : null, hc ? Math.round(hc.devolucion) : null]);   // Dropi entrega decimales (83.33); la columna es smallint
        const of = oficinas.get(p.idExterno);
        if (of) await c.query(
          `update public.pedidos set reclamar_oficina = ($4 or coalesce(reclamar_oficina, false)),
               oficina_transportadora = coalesce($5, oficina_transportadora), oficina_revisada_en = now()
           where company_id = $1 and proveedor = $2 and id_externo = $3`,
          [empresa, proveedor.nombre, p.idExterno, of.oficina, of.transportadora]);
        if (!fila) continue; // sin cambios: no se toca el historial (así no crece con cada lectura)
        const id = fila.id;
        for (const h of p.historial) {
          await c.query(
            `insert into public.pedido_historial (company_id, pedido_id, estado, estado_externo, ocurrido_en)
             values ($1, $2, $3, $4, $5) on conflict (company_id, pedido_id, estado_externo, ocurrido_en) do nothing`,
            [empresa, id, normalizarEstado(h.estadoExterno, p.transportadora), h.estadoExterno, h.ocurridoEn],
          );
        }
      }
      await c.query(
        "update public.sincronizaciones set estado = 'ok', terminada_en = now(), leidos = $2, creados = $3, actualizados = $4 where id = $1",
        [sincId, pedidos.length, creados, actualizados],
      );
      await c.query("select app.encolar('reglas.evaluar', '{}', $1)", [`reglas-${sincId}`]);   // tras cada lectura se revisan las reglas
      return { leidos: pedidos.length, creados, actualizados };
    });
  } catch (e) {
    await conEmpresa(pool, empresa, (c) => c.query(
      "update public.sincronizaciones set estado = 'error', terminada_en = now(), error = $2 where id = $1", [sincId, String(e).slice(0, 500)],
    ));
    throw e; // la cola reintenta con espera creciente
  }
}

const DROPI_TOKEN = "https://mcp.dropi.co/oauth/token";

/** Obtiene un permiso de acceso de corta duración a partir del permiso renovable guardado cifrado (Vault) y lo rota si Dropi entrega uno nuevo. */
export async function crearProveedorRealParaEmpresa(pool: Pool, empresa: string, f: typeof fetch = fetch): Promise<ProveedorPedidos> {
  const cred = await conEmpresa(pool, empresa, async (c) =>
    (await c.query<{ client_id: string; refresh: string }>("select client_id, refresh from app.dropi_credenciales()")).rows[0]);
  if (!cred) throw new Error("Dropi no está conectada (falta volver a conectar)");
  const r = await f(DROPI_TOKEN, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: cred.refresh, client_id: cred.client_id }).toString(),
  });
  if (!r.ok) throw new Error(`Dropi rechazó renovar el permiso (${r.status}); hay que volver a conectar Dropi`);
  const j = (await r.json()) as { access_token?: string; refresh_token?: string };
  if (!j.access_token) throw new Error("Dropi no entregó permiso de acceso");
  // Se guarda de inmediato el permiso renovable nuevo: si no, se perdería la conexión.
  if (j.refresh_token && j.refresh_token !== cred.refresh)
    await conEmpresa(pool, empresa, (c) => c.query("select app.dropi_refresh_rotar($1)", [j.refresh_token]));
  return crearProveedorDropiMcp({ llamar: crearClienteMcp({ token: j.access_token, fetch: f }).llamar });
}

/** Manejador de la cola `dropi.sincronizar`. Simulado: el avance = cuántas sincronizaciones correctas hubo antes.
 *  Real: lee Dropi (solo lectura) y se reprograma sola cada 10 minutos. */
export function manejadoresSincronizacion(
  pool: Pool,
  crear: (avance: number) => ProveedorPedidos = (a) => crearProveedorSimulado({ avance: () => a }),
  crearReal: (empresa: string) => Promise<ProveedorPedidos> = (e) => crearProveedorRealParaEmpresa(pool, e),
): Record<string, Manejador> {
  return {
    "dropi.sincronizar": async (t: Trabajo) => {
      if (t.payload.modo === "real") {
        await sincronizarPedidos(pool, t.company_id, await crearReal(t.company_id));
        await conEmpresa(pool, t.company_id, (c) => c.query(
          `select app.encolar('dropi.sincronizar', '{"modo":"real"}'::jsonb,
                  'dropi-real-auto-' || $1::text || '-' || to_char(now() + interval '10 minutes', 'YYYYMMDDHH24MI'), now() + interval '10 minutes')`, [t.company_id]));
        return;
      }
      const avance = await conEmpresa(pool, t.company_id, async (c) =>
        Number((await c.query<{ n: string }>("select count(*) as n from public.sincronizaciones where estado = 'ok'")).rows[0]!.n));
      await sincronizarPedidos(pool, t.company_id, crear(avance));
    },
  };
}
