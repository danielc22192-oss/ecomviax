// Mensajes: quién necesita atención, por qué, y la línea de su conversación. Reglas fijas sobre lo leído de LucidBot y Dropi; nada se estima.
import { con, GRUPOS, nombreDe, nombrePlantilla, situacion, type Contacto, type Oportunidad } from "./lucidbot.ts";

export interface PedidoDe { id_externo: string; estado: string; estado_externo: string | null; transportadora: string | null; creado_externo: string; actualizado_externo: string }
export type Tema = "ia" | "responder" | "novedad" | "oficina" | "subir" | "garantia" | "reparto" | "camino" | "confirmar" | "entregado" | "devuelto" | "inactivo";
export type Nivel = "rayo" | "espera" | "calma";
export const TEMAS: Record<Tema, string> = {
  ia: "La IA no pudo responder", responder: "Esperan respuesta", novedad: "Pedido con novedad", oficina: "Reclamar en oficina", subir: "El pedido no subió a Lucid Sales", garantia: "Garantía",
  reparto: "En reparto", camino: "En camino", confirmar: "Por confirmar", entregado: "Entregado", devuelto: "Devuelto", inactivo: "Dejaron de contestar",
};
export const URGENTES: Tema[] = ["ia", "responder", "novedad", "oficina"];
const DIA = 86_400_000, RECIENTE = 7 * DIA;
const igual = (a: string, b: string) => a.trim().toLowerCase() === b.toLowerCase();

/** Todo lo que aplica a una persona. El estado del pedido sale del más reciente en Dropi. */
export function temasDe(c: Contacto, ops: Pick<Oportunidad, "pipeline" | "etapa">[], p: PedidoDe | null, ahora = Date.now()): Tema[] {
  const t: Tema[] = [];
  if (con(c, [GRUPOS.fallas[0]])) t.push("ia");
  if (situacion(c, ahora) === "sin_respuesta") t.push("responder");
  if (p?.estado === "novedad") t.push(/oficina/i.test(p.estado_externo ?? "") ? "oficina" : "novedad");
  // Si ya hay un pedido en Dropi, el fallo al subir quedó resuelto.
  if (!p && ops.some((o) => /^error al subir/i.test(o.etapa))) t.push("subir");
  if (ops.some((o) => igual(o.pipeline, "Garantía"))) t.push("garantia");
  if (p?.estado === "en_reparto") t.push("reparto");
  if (p?.estado === "en_transito") t.push("camino");
  if (p?.estado === "pendiente") t.push("confirmar");
  if (p?.estado === "entregado") t.push("entregado");
  if (p?.estado === "devuelto") t.push("devuelto");
  if (con(c, GRUPOS.seguimiento)) t.push("inactivo");
  return t;
}

/** Rayo: escribió, nadie le contestó y además es reciente, falló la IA o su pedido tiene un problema. */
export function nivelDe(c: Contacto, temas: Tema[], ahora = Date.now()): Nivel {
  const espera = temas.includes("responder");
  if (espera && (temas.some((t) => t === "ia" || t === "novedad" || t === "oficina") || ahora - Date.parse(c.ultima_interaccion!) <= RECIENTE)) return "rayo";
  return espera || temas.some((t) => t === "ia" || t === "novedad" || t === "oficina") ? "espera" : "calma";
}

export function hace(v: string, ahora = Date.now()): string {
  const m = Math.max(0, Math.floor((ahora - Date.parse(v)) / 60_000)), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return d ? `${d}\u00a0${d === 1 ? "día" : "días"}` : h ? `${h}\u00a0h` : m ? `${m}\u00a0min` : "un momento";
}

/** En qué quedó, en una frase. */
export function enQueQuedo(c: Contacto, temas: Tema[], ahora = Date.now()): string {
  const falla = temas.includes("ia");
  if (temas.includes("responder")) return `${falla ? "La IA no le pudo responder. Espera" : "Escribió y espera respuesta"} hace ${hace(c.ultima_interaccion!, ahora)}.`;
  if (falla) return "La IA falló al responderle, pero después sí se le envió un mensaje.";
  if (temas.includes("oficina")) return "Su pedido lo espera en la oficina.";
  if (temas.includes("novedad")) return "Su pedido tiene una novedad.";
  if (!c.ultimo_enviado && !c.ultima_interaccion) return "No consta ningún mensaje.";
  return `Atendido. El último mensaje fue nuestro${c.ultimo_enviado ? `, hace ${hace(c.ultimo_enviado, ahora)}` : ""}.`;
}

export type Canal = "whatsapp" | "messenger" | "instagram" | "otros";
export const CANALES: Record<Canal, string> = { whatsapp: "WhatsApp", messenger: "Messenger", instagram: "Instagram", otros: "Otros canales" };
/** Código de canal de LucidBot. Sin código, un id con forma de teléfono es WhatsApp; el resto no se adivina. */
export const canalDe = (c: { id_externo: string; canal?: number | null }): Canal =>
  c.canal === 5 ? "whatsapp" : c.canal === 0 ? "messenger" : c.canal === 10 ? "instagram" : c.canal == null && /^\d{10,13}$/.test(c.id_externo) ? "whatsapp" : "otros";

/** Últimos contactos de los clientes, repartidos en `n` tramos iguales hasta ahora. */
export function pulso(cs: Pick<Contacto, "ultima_interaccion">[], dias = 14, n = 56, ahora = Date.now()): number[] {
  const r = Array<number>(n).fill(0), tramo = (dias * DIA) / n;
  for (const c of cs) { const i = c.ultima_interaccion ? Math.floor((ahora - Date.parse(c.ultima_interaccion)) / tramo) : -1; if (i >= 0 && i < n) r[n - 1 - i]!++; }
  return r;
}

/** `espera`: de 0 a 1, cuánto lleva esperando respuesta (1 = 7 días o más). */
export interface Persona { id: string; nombre: string; nivel: Nivel; temas: Tema[]; frase: string; fuera24h: boolean; canal: Canal; espera: number }
const PESO: Record<Nivel, number> = { rayo: 0, espera: 1, calma: 2 };
/** Primero los rayos y, dentro de cada nivel, quien escribió hace menos: es a quien todavía se alcanza a atender. */
export function personas(cs: Contacto[], ops: Oportunidad[], pedidoDe: (c: Contacto) => PedidoDe | null, ahora = Date.now()): Persona[] {
  const por = new Map<string, Oportunidad[]>();
  for (const o of ops) if (o.contacto_id) por.set(o.contacto_id, [...(por.get(o.contacto_id) ?? []), o]);
  return cs.map((c) => {
    const temas = temasDe(c, por.get(c.id_externo) ?? [], pedidoDe(c), ahora);
    return { orden: Date.parse(c.actividad_en ?? "") || 0, p: { id: c.id_externo, nombre: nombreDe(c), temas, nivel: nivelDe(c, temas, ahora), frase: enQueQuedo(c, temas, ahora),
      fuera24h: !c.ultima_interaccion || ahora - Date.parse(c.ultima_interaccion) > DIA,
      canal: canalDe(c), espera: temas.includes("responder") ? Math.min(1, (ahora - Date.parse(c.ultima_interaccion!)) / RECIENTE) : 0 } };
  }).sort((a, b) => PESO[a.p.nivel] - PESO[b.p.nivel] || b.orden - a.orden).map((x) => x.p);
}

export interface Burbuja { de: "cliente" | "bot" | "sistema"; texto: string | null; fecha: string; nota?: string }
export interface EventoBot { recibido_en: string; payload: unknown }
export interface EnvioDe { flujo: string; estado: string; creado_en: string }
export interface OportunidadDe { pipeline: string; etapa: string; creada_en: string | null; actualizada_en: string | null }
const ENVIOS: Record<string, string> = {
  aprobada: "En camino", ejecutando: "En camino", ejecutada: "Aceptada por LucidBot", fallida: "LucidBot la rechazó", vencida: "Venció sin enviarse", resultado_desconocido: "Sin confirmar, revísala en LucidBot",
};

/** Un aviso con texto. El formato lo definimos nosotros en el flujo de LucidBot: { event: "mensaje", contact_id, de: "cliente" | "bot", texto }. Otro aviso se ignora. */
export function mensajeDe(e: EventoBot): Burbuja | null {
  const p = (typeof e.payload === "object" && e.payload !== null ? e.payload : {}) as Record<string, unknown>;
  if (p.event !== "mensaje" || (p.de !== "cliente" && p.de !== "bot") || typeof p.texto !== "string" || !p.texto.trim()) return null;
  return { de: p.de, texto: p.texto.trim().slice(0, 4000), fecha: e.recibido_en };
}

const CLIENTE = ["Agrupar mensajes", "Agrupar_mensajes_LucidSales", "Agrupar_mensajes", "Backup Agrupar Mensajes"], BOT = ["Respuesta Texto", "Respuesta"];
/** La conversación en orden de tiempo con lo que consta. Un mensaje sin texto lleva texto null: la pantalla lo dice, nunca se inventa. */
export function conversacion(d: { contacto: Pick<Contacto, "ultimo_enviado" | "ultima_interaccion"> & { alta_en: string | null; textos: Record<string, string> | null }; ops: OportunidadDe[]; envios: EnvioDe[]; eventos: EventoBot[]; pedidos: PedidoDe[] }): Burbuja[] {
  const { contacto: c } = d, r: Burbuja[] = [], sistema = (texto: string, fecha: string | null) => { if (fecha) r.push({ de: "sistema", texto, fecha }); };
  const primero = (ks: string[]) => ks.map((k) => c.textos?.[k]).find(Boolean) ?? null;
  sistema("Llegó a LucidBot", c.alta_en);
  for (const o of d.ops) sistema(`${o.pipeline}: ${o.etapa || "sin etapa"}`, o.actualizada_en ?? o.creada_en);
  for (const p of d.pedidos) {
    sistema(`Pedido ${p.id_externo} creado en Dropi`, p.creado_externo);
    if (p.estado_externo && p.actualizado_externo !== p.creado_externo) sistema(`Pedido ${p.id_externo}: ${p.estado_externo.toLowerCase()}`, p.actualizado_externo);
  }
  for (const e of d.envios) r.push({ de: "bot", texto: `Plantilla «${nombrePlantilla(e.flujo)}»`, fecha: e.creado_en, nota: ENVIOS[e.estado] ?? e.estado });
  for (const e of d.eventos) { const m = mensajeDe(e); if (m) r.push(m); }
  // La hora que da LucidBot y la de un mensaje ya mostrado pueden diferir unos segundos: no se repite.
  const cerca = (de: Burbuja["de"], v: string) => r.some((b) => b.de === de && Math.abs(Date.parse(b.fecha) - Date.parse(v)) < 3 * 60_000);
  if (c.ultima_interaccion && !cerca("cliente", c.ultima_interaccion)) r.push({ de: "cliente", texto: primero(CLIENTE), fecha: c.ultima_interaccion });
  if (c.ultimo_enviado && !cerca("bot", c.ultimo_enviado)) r.push({ de: "bot", texto: primero(BOT), fecha: c.ultimo_enviado });
  return r.sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
}

const FAMILIAS: [string, RegExp][] = [
  ["Confirmar pedido", /recaudo/i], ["Carrito abandonado", /carrito/i], ["Oficina", /oficina/i], ["Novedad", /novedad|direcci|reprogram/i],
  ["Entrega", /reparto|guia|guía|entregado|devuelto|estados/i], ["Dejó de contestar", /inactividad/i],
];
export interface Familia { nombre: string; plantillas: { id: string; nombre: string }[] }
/** Todas las plantillas, ordenadas por para qué sirven. Lo que no encaja queda en "Otras": ninguna se pierde. */
export function familias(ps: { id: string; nombre: string }[]): Familia[] {
  const m = new Map<string, Familia["plantillas"]>([...FAMILIAS.map(([n]) => [n, []] as [string, Familia["plantillas"]]), ["Otras", []]]);
  for (const p of ps) m.get(FAMILIAS.find(([, re]) => re.test(p.nombre))?.[0] ?? "Otras")!.push(p);
  return [...m].filter(([, l]) => l.length).map(([nombre, plantillas]) => ({ nombre, plantillas }));
}
/** Familia que se abre primero según lo que le pasa a la persona. Solo la deja a mano; el envío siempre lo decide una persona. */
export const familiaPara = (ts: Tema[]): string | null =>
  ts.includes("oficina") ? "Oficina" : ts.includes("novedad") ? "Novedad" : ts.includes("reparto") || ts.includes("camino") ? "Entrega" : ts.includes("confirmar") ? "Confirmar pedido" : ts.includes("inactivo") ? "Dejó de contestar" : null;
