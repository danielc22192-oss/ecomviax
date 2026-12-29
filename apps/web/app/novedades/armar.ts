import { causaNovedad, cuentaCliente, rastreoDe, type PasoHistorial } from "@/lib/novedades";
import { ubicar } from "@/lib/ubicar";
import type { Novedad } from "./AgenteNovedades";

export interface FilaNovedad {
  id: string; id_externo: string; estado_externo: string | null; transportadora: string | null; guia: string | null; cliente_nombre: string | null; cliente_ciudad: string | null;
  telefono_hash: string | null; huella_entrega: number | null; huella_devolucion: number | null; creado_externo: string; actualizado_externo: string; pedido_historial: PasoHistorial[] | null;
}

/** Une cada pedido en novedad con la cuenta de su comprador, la causa, el lugar y dónde se rastrea. `porCliente` null = no se pudo leer. */
export function armarNovedades(filas: FilaNovedad[], porCliente: Map<string, { estado: string }[]> | null): Novedad[] {
  return filas.map((p) => {
    const historial = [...(p.pedido_historial ?? [])].sort((a, b) => a.ocurrido_en.localeCompare(b.ocurrido_en));
    return {
      id: p.id, numero: p.id_externo, cliente: p.cliente_nombre, ciudad: p.cliente_ciudad, transportadora: p.transportadora, guia: p.guia, estado: p.estado_externo,
      cambio: p.actualizado_externo, dias: Math.max(0, Math.floor((Date.now() - Date.parse(p.creado_externo)) / 86_400_000)),
      entrega: p.huella_entrega, devolucion: p.huella_devolucion,
      cuenta: porCliente && p.telefono_hash ? cuentaCliente(porCliente.get(p.telefono_hash) ?? []) : null,
      causa: causaNovedad(p.estado_externo, historial), historial: historial.slice(-6), lugar: ubicar(p.cliente_ciudad), rastreo: rastreoDe(p.transportadora, p.guia),
    };
  });
}
