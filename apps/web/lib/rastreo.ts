// Rastreo de guías con la API oficial de 17TRACK (v2.4). Solo viajan el número de guía y el código de la transportadora: ningún dato del cliente.
// Documentación: https://asset.17track.net/api/document/v2.4_en/index.html. Registrar una guía gasta 1 cupo una sola vez; consultarla después es gratis.
const BASE = "https://api.17track.net/track/v2.4";

/** Códigos de la lista oficial de 17TRACK (apicarrier.all.json), revisados el 29-dic-2026. */
const CODIGO: Record<string, number> = { ENVIA: 100993, INTERRAPIDISIMO: 100491, COORDINADORA: 100493, VELOCES: 101473, TCC: 101181 };
export const codigoTransportadora = (t: string | null) => CODIGO[(t ?? "").trim().toUpperCase()] ?? null;

export interface PasoRastreo { cuando: string | null; texto: string; lugar: string | null }
export type Rastreo =
  | { tipo: "ok"; estado: string; motivo: string | null; pasos: PasoRastreo[]; consultado: string | null; falloTransportadora: boolean }
  | { tipo: "espera" }
  | { tipo: "error"; mensaje: string };

const ESTADO: Record<string, string> = {
  NotFound: "La transportadora no encuentra la guía", InfoReceived: "Guía creada, aún sin recoger", InTransit: "En camino", Expired: "Sin movimiento hace mucho tiempo",
  AvailableForPickup: "Listo para recoger en oficina", OutForDelivery: "En reparto", DeliveryFailure: "No se pudo entregar", Delivered: "Entregado", Exception: "Con problema",
};
const MOTIVO: Record<string, string> = {
  DeliveryFailure_NoBody: "No lograron contactar al cliente.", DeliveryFailure_Rejected: "El cliente no quiso recibirlo.", DeliveryFailure_InvalidAddress: "La dirección está mal o incompleta.",
  DeliveryFailure_Security: "Hubo un problema de seguridad o de cobro al entregar.", Exception_Returning: "El paquete viene devuelto.", Exception_Returned: "El paquete ya fue devuelto.",
  Exception_NoBody: "Los datos del cliente tienen un problema y no lo encontraron.", Exception_Rejected: "El cliente lo rechazó antes de la entrega.", Exception_Damage: "El paquete se dañó.",
  Exception_Lost: "El paquete se perdió.", Exception_Delayed: "Va retrasado.", Exception_Security: "Está retenido por seguridad o por un cobro.", Exception_Destroyed: "El paquete fue destruido.", Exception_Cancel: "El envío fue cancelado.",
};

interface Evento { time_iso?: string | null; description?: string | null; location?: string | null }
interface Proveedor { latest_sync_status?: string | null; latest_sync_time?: string | null; events?: Evento[] | null }
interface Aceptado { track_info?: { latest_status?: { status?: string | null; sub_status?: string | null } | null; tracking?: { providers?: Proveedor[] | null } | null } | null }
interface Respuesta { code?: number; data?: { accepted?: Aceptado[]; rejected?: { error?: { code?: number } }[]; errors?: { code?: number }[] } }

export function leerInfo(a: Aceptado): Rastreo {
  const provs = a.track_info?.tracking?.providers ?? [], s = a.track_info?.latest_status;
  if (!s?.status || !provs.some((p) => p.latest_sync_time)) return { tipo: "espera" };
  const pasos = provs.flatMap((p) => p.events ?? []).filter((e) => e.description)
    .map((e) => ({ cuando: e.time_iso ?? null, texto: e.description!, lugar: e.location || null }))
    .sort((x, y) => (Date.parse(y.cuando ?? "") || 0) - (Date.parse(x.cuando ?? "") || 0)).slice(0, 8);
  return {
    tipo: "ok", estado: ESTADO[s.status] ?? s.status, motivo: MOTIVO[s.sub_status ?? ""] ?? null, pasos,
    consultado: provs.map((p) => p.latest_sync_time).filter(Boolean).sort().at(-1) ?? null, falloTransportadora: provs.every((p) => p.latest_sync_status === "Failure"),
  };
}

const ERRORES: Record<number, string> = {
  [-18010002]: "17TRACK no aceptó la clave. Revísala en la configuración del servicio.",
  [-18019907]: "Se llegó al límite diario de guías de 17TRACK. Inténtalo mañana.",
  [-18019908]: "Se acabó el cupo de guías de 17TRACK. Hay que recargarlo para rastrear guías nuevas.",
  [-18019911]: "17TRACK no puede rastrear esta transportadora en este momento.",
};
const GENERICO = "No pude consultar el rastreo. Inténtalo de nuevo o abre la página de la transportadora.";

export async function rastrearGuia(guia: string, codigo: number, clave: string, pedir: typeof fetch = fetch): Promise<Rastreo> {
  const llamar = async (ruta: string): Promise<Respuesta> => {
    const r = await pedir(`${BASE}/${ruta}`, {
      method: "POST", headers: { "Content-Type": "application/json", "17token": clave }, body: JSON.stringify([{ number: guia, carrier: codigo }]), cache: "no-store", signal: AbortSignal.timeout(8000),
    });
    return await r.json() as Respuesta;
  };
  const fallo = (r: Respuesta) => r.data?.rejected?.[0]?.error?.code ?? r.data?.errors?.[0]?.code ?? null;
  const error = (c: number | null): Rastreo => ({ tipo: "error", mensaje: (c !== null && ERRORES[c]) || GENERICO });
  try {
    const info = await llamar("gettrackinfo");
    if (info.data?.accepted?.[0]) return leerInfo(info.data.accepted[0]);
    const c = fallo(info);
    if (c === -18019909) return { tipo: "espera" };       // registrada, aún sin datos
    if (c !== -18019902) return error(c);
    const reg = await llamar("register");                 // primera vez: aquí se gasta el cupo
    if (reg.data?.accepted?.length || fallo(reg) === -18019901) return { tipo: "espera" };
    return error(fallo(reg));
  } catch { return error(null); }
}
