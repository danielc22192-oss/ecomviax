// Detecta, con reglas fijas (sin IA), si el cliente pidió reclamar en una oficina de una transportadora.
// Solo se mira el texto de la dirección del pedido; el texto NO se guarda: solo el resultado.

export interface PedidoOficina { oficina: boolean; transportadora: string | null }

const CARRILES: ReadonlyArray<readonly [string, RegExp]> = [
  ["COORDINADORA", /\bcoordinadora\b|\bcoordi\b/],
  ["INTERRAPIDISIMO", /\binter ?rapidisimo\b|\binterrapidisimo\b|\binter\b/],
  ["ENVIA", /\benvia\b/],
  ["TCC", /\btcc\b/],
  ["DOMINA", /\bdomina\b/],
  ["99MINUTOS", /\b99 ?minutos\b/],
  ["VELOCES", /\bveloces\b/],
  ["WIILOG", /\bwiilog\b/],
];

const limpiar = (t: string): string => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** `oficina` = la dirección menciona oficina (reclamar/recoger/en oficina...). `transportadora` = la primera conocida que aparezca. */
export function detectarOficina(direccion: string | null | undefined): PedidoOficina {
  const t = limpiar(direccion ?? "");
  if (!/\boficina\b|\bofic\b|\bpunto de entrega\b/.test(t)) return { oficina: false, transportadora: null };
  const hit = CARRILES.find(([, re]) => re.test(t));
  return { oficina: true, transportadora: hit ? hit[0] : null };
}
