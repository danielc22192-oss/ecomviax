// Novedades: qué reporta Dropi, cuál es la posible causa y dónde se rastrea. Reglas fijas, sin IA: nada se inventa.
export interface PasoHistorial { estado_externo: string; ocurrido_en: string }
export interface Causa {
  /** Frase corta para la lista. */
  titulo: string;
  texto: string;
  /** true = lo dice el estado de Dropi (o no se propone ninguna causa); false = es lo más probable según el historial. */
  confirmada: boolean;
  hacer: string;
}

const en = (t: string | null | undefined, re: RegExp) => re.test(t ?? "");

export function causaNovedad(estado: string | null, historial: PasoHistorial[] = []): Causa {
  const h = [...historial].sort((a, b) => a.ocurrido_en.localeCompare(b.ocurrido_en));
  if (en(estado, /oficina/i)) return {
    titulo: "Espera en oficina", confirmada: true,
    texto: "El paquete está en una oficina de la transportadora, esperando a que el cliente lo recoja.",
    hacer: "Avísale al cliente en qué oficina está. Si no lo recoge a tiempo, puede terminar en devolución.",
  };
  if (en(estado, /intento/i)) return {
    titulo: "Intento de entrega fallido", confirmada: false,
    texto: "La transportadora fue a entregar y no lo logró. Lo más común es que no hubiera nadie, que la dirección esté incompleta o que el cliente no contestara.",
    hacer: "Confirma con el cliente la dirección y a qué hora puede recibir, y pide un nuevo intento.",
  };
  if (en(estado, /espera de ruta/i)) return {
    titulo: "Espera ruta de la transportadora", confirmada: true,
    texto: "El paquete está quieto esperando que salga una ruta hacia el destino. Es una demora de la transportadora, no del cliente.",
    hacer: "Rastréalo. Si lleva varios días igual, vale la pena abrir un caso con la transportadora.",
  };
  if (en(estado, /novedad/i)) {
    // El paso anterior a la última novedad dice de dónde venía el paquete.
    const i = h.findLastIndex((p) => en(p.estado_externo, /^novedad$/i));
    const previo = i > 0 ? h[i - 1]!.estado_externo : null;
    const veces = h.filter((p) => en(p.estado_externo, /^novedad$/i)).length;
    const otra = veces > 1 ? ` Ya van ${veces} novedades en este pedido.` : "";
    if (en(previo, /reparto/i)) return {
      titulo: "Falló la entrega en reparto", confirmada: false,
      texto: `Dropi solo dice "NOVEDAD", pero justo antes estaba en reparto: lo más probable es que intentaran entregarlo y no pudieran.${otra}`,
      hacer: "Rastréalo para ver el motivo exacto y confirma dirección y horario con el cliente.",
    };
    if (en(previo, /solucionada/i)) return {
      titulo: "La novedad volvió a aparecer", confirmada: false,
      texto: `Dropi solo dice "NOVEDAD". Ya se había marcado como solucionada y volvió: lo que se hizo no alcanzó.${otra}`,
      hacer: "Rastréalo para ver el motivo exacto antes de volver a solucionarla.",
    };
    return {
      titulo: "Dropi no dice el motivo", confirmada: true,
      texto: `Dropi solo reporta "NOVEDAD", sin explicar la causa.${otra}`,
      hacer: "Rastréalo: el motivo exacto lo tiene la transportadora.",
    };
  }
  return {
    titulo: "Causa sin identificar", confirmada: true,
    texto: `Dropi reporta "${estado || "sin estado"}" y no explica la causa.`,
    hacer: "Rastréalo: el motivo exacto lo tiene la transportadora.",
  };
}

/** Páginas públicas de rastreo de cada transportadora, revisadas el 29-dic-2026. Coordinadora recibe la guía en el enlace; en las otras se pega. */
const RASTREO: Record<string, { nombre: string; url: string; conGuia?: boolean }> = {
  COORDINADORA: { nombre: "Coordinadora", url: "https://coordinadora.com/rastreo/rastreo-de-guia/detalle-de-rastreo-de-guia/?guia=", conGuia: true },
  INTERRAPIDISIMO: { nombre: "Interrapidísimo", url: "https://siguetuenvio.interrapidisimo.com/principal/" },
  ENVIA: { nombre: "Envía", url: "https://envia.co/rastreo" },
};
export function rastreoDe(transportadora: string | null, guia: string | null) {
  const r = RASTREO[(transportadora ?? "").trim().toUpperCase()];
  return r ? { nombre: r.nombre, url: r.conGuia ? r.url + encodeURIComponent(guia ?? "") : r.url, conGuia: Boolean(r.conGuia) } : null;
}

/** Cuántos pedidos ha hecho este comprador en la tienda y cómo terminaron. */
export function cuentaCliente(ps: { estado: string }[]) {
  const n = (e: string) => ps.filter((p) => p.estado === e).length;
  const entregados = n("entregado"), devueltos = n("devuelto"), cancelados = n("cancelado");
  return { total: ps.length, entregados, devueltos, cancelados, enCurso: ps.length - entregados - devueltos - cancelados };
}
export type CuentaCliente = ReturnType<typeof cuentaCliente>;
