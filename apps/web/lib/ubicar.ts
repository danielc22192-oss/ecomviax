// Ubica en el mapa la ciudad que escribe Dropi. Si el nombre existe en varios departamentos y Dropi no dice cuál, no se adivina.
import { MUNICIPIOS } from "./municipios.ts";
import { CIUDADES } from "./colombia.ts";

export type Punto = [number, number];
export type Ubicacion =
  | { tipo: "exacta"; xy: Punto; nota?: string }
  | { tipo: "varias"; posibles: { departamento: string; xy: Punto }[] }
  | { tipo: "sin_ubicar" };

const DEP: Record<string, string> = {
  AMA: "Amazonas", ANT: "Antioquia", ARA: "Arauca", ATL: "Atlántico", BOG: "Bogotá", BOL: "Bolívar", BOY: "Boyacá", CAL: "Caldas", CAQ: "Caquetá", CAS: "Casanare",
  CAU: "Cauca", CES: "Cesar", CHO: "Chocó", COR: "Córdoba", CUN: "Cundinamarca", GUA: "Guainía", GUV: "Guaviare", HUI: "Huila", LAG: "La Guajira", MAG: "Magdalena",
  MET: "Meta", NAR: "Nariño", NDS: "Norte de Santander", PUT: "Putumayo", QUI: "Quindío", RIS: "Risaralda", SAI: "San Andrés y Providencia", SAN: "Santander",
  SUC: "Sucre", TOL: "Tolima", VAL: "Valle del Cauca", VAU: "Vaupés", VIC: "Vichada",
};
/** Sufijos que Dropi pone entre paréntesis, vistos en pedidos reales. "(C)" y "(M)" no se traducen: cambian de sentido según la ciudad. */
const SUFIJO: Record<string, string> = { Q: "QUI", ANT: "ANT", N: "NAR", NA: "NAR", CL: "CAL" };
/** Corregimientos que GeoNames no trae: se muestra el municipio al que pertenecen y se avisa. */
const CORREGIMIENTO: Record<string, [string, string, string]> = {
  doradal: ["puerto triunfo", "ANT", "Doradal pertenece a Puerto Triunfo, Antioquia; el punto marca el municipio."],
  currulao: ["turbo", "ANT", "Currulao pertenece a Turbo, Antioquia; el punto marca el municipio."],
};

/** Nombres cortos que usa Dropi para municipios con nombre oficial más largo. */
const CORTO: Record<string, string> = { tolu: "santiago de tolu", codazzi: "agustin codazzi", ubate: "villa de san diego de ubate", buga: "guadalajara de buga", leguizamo: "puerto leguizamo" };

const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

const indice = new Map(MUNICIPIOS.split(";").map((r) => {
  const [nombre, ...ps] = r.split("|");
  return [nombre!, ps.map((p) => { const [d, x, y] = p.split(","); return { dep: d!, xy: [Number(x), Number(y)] as Punto }; })];
}));

export function ubicar(ciudad: string | null | undefined): Ubicacion {
  const m = /^(.*?)\s*(?:\(([^)]*)\))?\s*$/.exec(ciudad ?? "");
  const leido = norm(m?.[1] ?? ""), nombre = indice.has(leido) ? leido : CORTO[leido] ?? leido, sufijo = m?.[2]?.trim().toUpperCase();
  if (!nombre) return { tipo: "sin_ubicar" };
  const c = CORREGIMIENTO[nombre];
  if (c) return { tipo: "exacta", xy: indice.get(c[0])!.find((p) => p.dep === c[1])!.xy, nota: c[2] };
  const ps = indice.get(nombre) ?? [];
  const dep = sufijo ? SUFIJO[sufijo] : undefined;
  if (dep) { const p = ps.find((q) => q.dep === dep); if (p) return { tipo: "exacta", xy: p.xy }; }
  // Capitales y ciudades grandes del mapa: sin sufijo, Dropi se refiere a ellas.
  if (!sufijo && CIUDADES[nombre]) return { tipo: "exacta", xy: CIUDADES[nombre]! };
  if (ps.length === 1) return { tipo: "exacta", xy: ps[0]!.xy };
  if (ps.length > 1) return { tipo: "varias", posibles: ps.map((p) => ({ departamento: DEP[p.dep] ?? p.dep, xy: p.xy })) };
  return { tipo: "sin_ubicar" };
}
