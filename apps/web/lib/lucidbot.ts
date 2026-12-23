// Cálculos de LucidBot (solo lectura) a partir de los avisos recibidos. Sin datos personales: solo etiquetas y el id del contacto.
export const GRUPOS = {
  fallas: ["Error al responder", "Fallo al subir pedido LucidSales", "Fallo al modificar pedido LucidSales", "Fallo mensaje de confirmacion landing"],
  atencion: ["Novedad", "Oficina"],
  seguimiento: ["Inactividad 3"],
  tareas: ["Reparto", "Guia generada", "Entregado", "Devuelto", "Novedad solucionada"],
} as const;
export type Grupo = keyof typeof GRUPOS;
export const TODAS: string[] = Object.values(GRUPOS).flat();

export interface EventoLb { recibido_en: string; contacto_id: string | null; payload: unknown }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Etiquetas conocidas que aparecen en el aviso. Busca primero las más largas ("Novedad solucionada" antes que "Novedad") y no cuenta dos veces el mismo texto. */
export function etiquetasEn(payload: unknown, conocidas: string[] = TODAS): string[] {
  let texto = JSON.stringify(payload ?? "") ?? "";
  const halladas: string[] = [];
  for (const nombre of [...conocidas].sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc(nombre)}(?![\\p{L}\\p{N}])`, "giu");
    if (re.test(texto)) { halladas.push(nombre); texto = texto.replace(re, " "); }
  }
  return halladas;
}

export interface Metricas {
  contactos: number; fallas: number; atencion: number; sinRespuesta: number;
  novedades: number; solucionadas: number; entregados: number; devueltos: number;
  pctNovedades: number | null; pctEntrega: number | null; efectividad: number | null;
}
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);

export function metricas(eventos: EventoLb[], conocidas: string[] = TODAS): Metricas {
  const todos = new Set<string>(), porTag = new Map<string, Set<string>>();
  eventos.forEach((e, i) => {
    const clave = e.contacto_id ?? `aviso-${i}`;
    todos.add(clave);
    for (const t of etiquetasEn(e.payload, conocidas)) (porTag.get(t) ?? porTag.set(t, new Set()).get(t)!).add(clave);
  });
  const de = (t: string) => porTag.get(t) ?? new Set<string>();
  const union = (ts: readonly string[]) => new Set(ts.flatMap((t) => [...de(t)]));
  const malos = new Set([...union(GRUPOS.fallas), ...union(GRUPOS.seguimiento)]);
  const nov = de("Novedad").size, sol = de("Novedad solucionada").size, ent = de("Entregado").size, dev = de("Devuelto").size;
  return {
    contactos: todos.size, fallas: union(GRUPOS.fallas).size, atencion: union(GRUPOS.atencion).size, sinRespuesta: de("Inactividad 3").size,
    novedades: nov, solucionadas: sol, entregados: ent, devueltos: dev,
    pctNovedades: pct(Math.min(sol, Math.max(nov, sol)), Math.max(nov, sol)), pctEntrega: pct(ent, ent + dev),
    efectividad: todos.size ? Math.max(0, 100 - Math.round((malos.size / todos.size) * 100)) : null,
  };
}

export interface Fila { fecha: string; contacto: string; etiquetas: string[] }
/** Avisos que traen alguna etiqueta del grupo, del más nuevo al más viejo. */
export function filasDe(eventos: EventoLb[], grupo: Grupo, conocidas: string[] = TODAS): Fila[] {
  const g = GRUPOS[grupo] as readonly string[];
  return eventos.flatMap((e) => {
    const t = etiquetasEn(e.payload, conocidas).filter((x) => g.includes(x));
    return t.length ? [{ fecha: e.recibido_en, contacto: e.contacto_id ?? "sin id", etiquetas: t }] : [];
  });
}
