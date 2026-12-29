// Cálculos de LucidBot sobre datos leídos de su API (solo lectura). Nada se estima: sin datos, el resultado es null.
export const GRUPOS = {
  fallas: ["Error al responder", "Fallo al subir pedido LucidSales", "Fallo al modificar pedido LucidSales", "Fallo mensaje de confirmacion landing"],
  seguimiento: ["Inactividad 1", "Inactividad 2", "Inactividad 3"],
  tareas: ["Pedido subido LucidSales", "Guia generada", "Reparto", "Entregado", "Devuelto", "Novedad solucionada"],
} as const;

export interface Contacto { id_externo: string; nombre: string; etiquetas: string[]; ultimo_enviado: string | null; ultima_interaccion: string | null; actividad_en: string | null; canal?: number | null }
export interface Oportunidad { pipeline: string; etapa: string; contacto_id: string | null }
export type Situacion = "sin_mensaje" | "sin_respuesta" | "atendido";

const MARGEN_MS = 5 * 60_000;   // hasta 5 minutos después de escribir, el cliente aún no cuenta como "sin respuesta"
export const con = (c: Contacto, ts: readonly string[]) => c.etiquetas.some((e) => ts.some((t) => t.toLowerCase() === e.trim().toLowerCase()));

/** Con las horas que entrega LucidBot: ¿el último movimiento fue del cliente y nadie le ha escrito después? */
export function situacion(c: Contacto, ahora = Date.now()): Situacion {
  const env = c.ultimo_enviado ? Date.parse(c.ultimo_enviado) : 0, inter = c.ultima_interaccion ? Date.parse(c.ultima_interaccion) : 0;
  if (inter > env && ahora - inter > MARGEN_MS) return "sin_respuesta";
  return env || inter ? "atendido" : "sin_mensaje";
}

export interface Metricas { contactos: number; atendidos: number; sinRespuesta: number; sinMensaje: number; fallas: number; efectividad: number | null }
export function metricas(cs: Contacto[], ahora = Date.now()): Metricas {
  const n = { atendido: 0, sin_respuesta: 0, sin_mensaje: 0 };
  for (const c of cs) n[situacion(c, ahora)]++;
  return { contactos: cs.length, atendidos: n.atendido, sinRespuesta: n.sin_respuesta, sinMensaje: n.sin_mensaje,
    fallas: cs.filter((c) => con(c, GRUPOS.fallas)).length, efectividad: cs.length ? Math.floor((n.atendido / cs.length) * 100) : null };
}

export interface ResumenPipeline { pipeline: string; total: number; efectividad: number | null; etapas: { etapa: string; n: number }[] }
/** Oportunidades del CRM cuyos contactos tuvieron actividad en el periodo, por pipeline y etapa. */
export function porPipeline(ops: Oportunidad[], cs: Contacto[], ahora = Date.now()): ResumenPipeline[] {
  const ids = new Map(cs.map((c) => [c.id_externo, c])), g = new Map<string, Oportunidad[]>();
  for (const o of ops) if (o.contacto_id && ids.has(o.contacto_id)) g.set(o.pipeline, [...(g.get(o.pipeline) ?? []), o]);
  return [...g].map(([pipeline, os]) => {
    const et = new Map<string, number>();
    for (const o of os) et.set(o.etapa || "Sin etapa", (et.get(o.etapa || "Sin etapa") ?? 0) + 1);
    const unicos = [...new Set(os.map((o) => o.contacto_id!))].map((i) => ids.get(i)!);
    return { pipeline, total: os.length, efectividad: metricas(unicos, ahora).efectividad, etapas: [...et].map(([etapa, n]) => ({ etapa, n })).sort((a, b) => b.n - a.n) };
  }).sort((a, b) => b.total - a.total);
}

export interface Consejo { nivel: "urgente" | "revisar" | "mejorar"; titulo: string; detalle: string; vista?: string }
/** Agente de mensajes: reglas fijas sobre los datos leídos (sin IA ni costo). Cada consejo dice de qué conteo sale. */
export function consejos(cs: Contacto[], pipelines: ResumenPipeline[], ahora = Date.now()): Consejo[] {
  const r: Consejo[] = [], m = metricas(cs, ahora), n = (k: number) => `${k} ${k === 1 ? "contacto" : "contactos"}`;
  if (m.sinRespuesta) {
    const viejo = Math.min(...cs.filter((c) => situacion(c, ahora) === "sin_respuesta").map((c) => Date.parse(c.ultima_interaccion!)));
    const h = Math.floor((ahora - viejo) / 3600_000);
    r.push({ nivel: "urgente", titulo: `Responde a ${n(m.sinRespuesta)}`, vista: "alertas",
      detalle: `Escribieron y no han recibido mensaje después. El que más espera lleva ${h >= 48 ? `${Math.floor(h / 24)} días` : h >= 1 ? `${h} h` : "menos de 1 h"}.` });
  }
  if (m.fallas) r.push({ nivel: "urgente", titulo: `Revisa fallas del bot en ${n(m.fallas)}`, vista: "alertas", detalle: "Tienen una etiqueta de error de LucidBot o LucidSales." });
  const nov = cs.filter((c) => con(c, ["Novedad"]) && !con(c, ["Novedad solucionada", "Entregado", "Devuelto"])).length;
  if (nov) r.push({ nivel: "urgente", titulo: `Resuelve la novedad de ${n(nov)}`, vista: "alertas", detalle: "Tienen la etiqueta Novedad y aún no la de Novedad solucionada, Entregado o Devuelto." });
  const ofi = cs.filter((c) => con(c, ["Oficina"]) && !con(c, ["Entregado", "Devuelto"])).length;
  if (ofi) r.push({ nivel: "revisar", titulo: `Recuérdale a ${n(ofi)} que recoja en oficina`, vista: "alertas", detalle: "Tienen la etiqueta Oficina y aún no Entregado ni Devuelto." });
  if (m.sinMensaje) r.push({ nivel: "revisar", titulo: `${n(m.sinMensaje)} sin ningún mensaje`, vista: "alertas", detalle: "Están en LucidBot pero no figura ningún mensaje enviado ni recibido." });
  const ina = cs.filter((c) => con(c, ["Inactividad 3"])).length;
  if (ina) r.push({ nivel: "revisar", titulo: `${n(ina)} dejaron de contestar`, vista: "seguimiento", detalle: "Llegaron a Inactividad 3, el último recordatorio automático." });
  const flojo = pipelines.filter((p) => p.total >= 5 && p.efectividad !== null && p.efectividad < 90).sort((a, b) => a.efectividad! - b.efectividad!)[0];
  if (flojo) r.push({ nivel: "mejorar", titulo: `Mejora el pipeline ${flojo.pipeline}`, detalle: `Es el de menor efectividad: ${flojo.efectividad} % de sus contactos atendidos.` });
  return r;
}

/** En WhatsApp el id es el teléfono: sin nombre, solo se muestran los últimos 4 dígitos. */
export const nombreDe = (c: { id_externo: string; nombre: string }) => c.nombre || `Contacto terminado en ${c.id_externo.slice(-4)}`;
export const nombrePlantilla = (n: string) => n.replace(/\s*-\s*LucidSales$/i, "");
