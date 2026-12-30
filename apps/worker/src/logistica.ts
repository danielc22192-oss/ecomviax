// Revisiones programadas de Logística (9 am, 2 pm y 5 pm, hora de Colombia). Reglas fijas, sin IA y SOLO lectura de lo ya sincronizado:
// crean avisos en `avisos_logistica`; no envían nada a clientes. Idempotente: revisar varias veces no duplica avisos.
import { causaFaltaEnDropi, colorHuella, mensajeCas, motivoRecomendado, NOMBRE_MOTIVO, PREFIJO_MENSAJE_CAS, proximaRevision, sugerirCaso, type EstadoPedido } from "@ecomviax/core";
import { conEmpresa, type Pool } from "./db.js";
import type { Manejador, Trabajo } from "./handlers.js";

type Tipo = "shopify_sin_dropi" | "en_reparto" | "oficina_esperando" | "sin_confirmar";
interface Candidato { tipo: Tipo; pedido?: string; shopify?: string; detalle: string; llamar: boolean }
export interface ResultadoRevision { creados: number; resueltos: number; abiertos: number; casosCreados: number; casosResueltos: number }

const GRACIA_SHOPIFY_H = 1;     // un pedido recién hecho aún puede estar subiéndose a Dropi
const SIN_CONFIRMAR_H = 2;      // pendiente de confirmar desde hace más de 2 horas

export async function revisarLogistica(pool: Pool, empresa: string): Promise<ResultadoRevision> {
  return conEmpresa(pool, empresa, async (c) => {
    const cand: Candidato[] = [];

    // 1) Pedidos de Shopify que no están en Dropi (últimos 7 días), con la causa probable.
    const sh = await c.query<{ id: string; tel: boolean; mismo: boolean }>(
      `select s.id, s.telefono_hash is not null as tel,
              exists (select 1 from public.pedidos p where p.company_id = s.company_id and p.telefono_hash = s.telefono_hash) as mismo
         from public.pedidos_shopify s
        where s.dropi_pedido_id is null and not s.cancelado
          and s.creado_externo between now() - interval '7 days' and now() - ($1 || ' hours')::interval`, [String(GRACIA_SHOPIFY_H)]);
    for (const r of sh.rows) cand.push({ tipo: "shopify_sin_dropi", shopify: r.id, detalle: causaFaltaEnDropi({ tieneTelefono: r.tel, hayPedidoDropiMismoTelefono: r.mismo }), llamar: false });

    // 2) Pedidos en reparto, o con el cliente por reclamar en oficina de la transportadora.
    const ped = await c.query<{ id: string; estado: string; oficina: boolean; transp: string | null; novedad: boolean }>(
      `select id, estado, coalesce(reclamar_oficina, false) as oficina, oficina_transportadora as transp, estado = 'novedad' as novedad
         from public.pedidos where estado in ('en_transito','en_reparto','novedad')`);
    for (const r of ped.rows) {
      if (r.oficina) cand.push({ tipo: "oficina_esperando", pedido: r.id, detalle: r.transp ? `Reclama en oficina de ${r.transp}` : "El cliente reclama en oficina", llamar: r.novedad });
      else if (r.estado === "en_reparto") cand.push({ tipo: "en_reparto", pedido: r.id, detalle: "En reparto hoy", llamar: false });
    }

    // 3) Pendientes sin confirmar. Huella roja o sin datos → van primero en la lista de llamadas.
    const pen = await c.query<{ id: string; e: number | null; d: number | null; horas: number }>(
      `select id, huella_entrega as e, huella_devolucion as d, extract(epoch from now() - creado_externo) / 3600 as horas
         from public.pedidos where estado = 'pendiente' and creado_externo < now() - ($1 || ' hours')::interval`, [String(SIN_CONFIRMAR_H)]);
    for (const r of pen.rows) {
      const col = colorHuella(r.e, r.d);
      const riesgo = col === "rojo" || col === "gris";
      cand.push({ tipo: "sin_confirmar", pedido: r.id, detalle: `Sin confirmar hace ${Math.floor(Number(r.horas))} h${riesgo ? col === "rojo" ? " · huella roja" : " · sin datos de huella" : ""}`, llamar: riesgo });
    }

    // Aplicar: crear los nuevos, actualizar el texto de los vivos y resolver los que ya no aplican.
    const vivos = (await c.query<{ id: string; tipo: Tipo; pedido_id: string | null; shopify_id: string | null }>(
      "select id, tipo, pedido_id, shopify_id from public.avisos_logistica where estado = 'abierto'")).rows;
    const clave = (t: string, p?: string | null, s?: string | null) => `${t}|${p ?? ""}|${s ?? ""}`;
    const idVivo = new Map(vivos.map((v) => [clave(v.tipo, v.pedido_id, v.shopify_id), v.id]));
    const siguen = new Set<string>();
    let creados = 0;
    for (const x of cand) {
      const k = clave(x.tipo, x.pedido, x.shopify);
      siguen.add(k);
      const id = idVivo.get(k);
      if (id) { await c.query("update public.avisos_logistica set detalle = $2, llamar = $3 where id = $1 and (detalle, llamar) is distinct from ($2, $3)", [id, x.detalle, x.llamar]); continue; }
      creados += (await c.query(
        `insert into public.avisos_logistica (company_id, tipo, pedido_id, shopify_id, detalle, llamar) values ($1,$2,$3,$4,$5,$6)
         on conflict do nothing`, [empresa, x.tipo, x.pedido ?? null, x.shopify ?? null, x.detalle, x.llamar])).rowCount ?? 0;
    }
    let resueltos = 0;
    for (const v of vivos) if (!siguen.has(clave(v.tipo, v.pedido_id, v.shopify_id)))
      resueltos += (await c.query("update public.avisos_logistica set estado = 'resuelto', resuelto_en = now() where id = $1", [v.id])).rowCount ?? 0;
    const { casosCreados, casosResueltos } = await generarCasos(c);
    return { creados, resueltos, abiertos: siguen.size, casosCreados, casosResueltos };
  });
}

/** Casos automáticos: un caso por pedido que cumple las reglas fijas (24 h / 72 h, sin guía, novedad). Sin IA; no envía nada a Dropi. */
async function generarCasos(c: { query: <R>(sql: string, p?: unknown[]) => Promise<{ rows: R[]; rowCount: number | null }> }) {
  const ahora = new Date();
  const vivos = await c.query<{ id: string; id_externo: string; estado: string; guia: string | null; transportadora: string | null; creado_externo: Date; actualizado_externo: Date }>(
    `select id, id_externo, estado, guia, transportadora, creado_externo, actualizado_externo from public.pedidos
      where estado not in ('entregado','devuelto','cancelado')`);
  let casosCreados = 0;
  for (const p of vivos.rows) {
    const pc = { idExterno: p.id_externo, estado: p.estado as EstadoPedido, guia: p.guia, transportadora: p.transportadora,
      creadoExterno: new Date(p.creado_externo).toISOString(), actualizadoExterno: new Date(p.actualizado_externo).toISOString() };
    const s = sugerirCaso(pc, ahora);
    if (!s) continue;
    const motivo = motivoRecomendado(pc, ahora);
    const notas = [
      `Caso creado automáticamente. Motivo: ${s.motivo} Solución sugerida: ${s.solucion} (Caso interno de ECOMVIAX; en Dropi se abre con el botón flotante.)`,
      `${PREFIJO_MENSAJE_CAS} (${NOMBRE_MOTIVO[motivo]}): ${mensajeCas(motivo, pc, ahora)}`,
    ];
    const r = await c.query<{ id: string | null }>("select app.crear_caso_automatico($1, $2, $3, $4) as id", [p.id, s.tipo, s.titulo, notas]);
    if (r.rows[0]?.id) casosCreados++;
  }
  const cerrados = await c.query<{ n: number }>("select app.resolver_casos_automaticos() as n");
  return { casosCreados, casosResueltos: Number(cerrados.rows[0]?.n ?? 0) };
}

/** Cola `logistica.revisar`: revisa y se reprograma sola para la próxima de las 9, 14 o 17 (hora de Colombia). */
export function manejadoresLogistica(
  pool: Pool,
  log: (m: string, e?: Record<string, unknown>) => void = (m, e) => console.log(JSON.stringify({ at: new Date().toISOString(), service: "worker", message: m, ...e })),
): Record<string, Manejador> {
  return {
    "logistica.revisar": async (t: Trabajo) => {
      const r = await revisarLogistica(pool, t.company_id);
      log("logística revisada", { ...r });
      const sig = proximaRevision(new Date());
      await conEmpresa(pool, t.company_id, (c) => c.query(
        "select app.encolar('logistica.revisar', '{}'::jsonb, 'logistica-' || $1::text || '-' || $2::text, $3)", [t.company_id, sig.toISOString(), sig]));
    },
  };
}
