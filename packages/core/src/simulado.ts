// Proveedor SIMULADO de pedidos (datos 100 % ficticios, deterministas). No contacta ningún servicio externo.
import type { PedidoExterno, ProveedorPedidos } from "./pedidos.ts";

const NOMBRES = ["Cliente Ficticio Uno", "Cliente Ficticio Dos", "Cliente Ficticio Tres", "Cliente Ficticio Cuatro", "Cliente Ficticio Cinco"];
const CIUDADES = ["Bogotá", "Medellín", "Cali", "Barranquilla", "Bucaramanga", "Cartagena"];
const TRANSPORTADORAS = ["COORDINADORA", "ENVIA", null];
// Estados reales del catálogo de Dropi (genéricos y de transportadora).
const RUTA = ["PENDIENTE", "GENERANDO_GUIA", "PREPARADO PARA TRANSPORTADORA", "GUIA_GENERADA", "EN TRANSITO", "EN REPARTO", "ENTREGADO"];

/** `ahora` se inyecta para que las pruebas sean estables. `avance` sube cada vez que se sincroniza (simula el paso del tiempo). */
export function crearProveedorSimulado(opciones: { cantidad?: number; ahora?: () => Date; avance?: () => number } = {}): ProveedorPedidos {
  const cantidad = opciones.cantidad ?? 12;
  const ahora = opciones.ahora ?? (() => new Date());
  const avance = opciones.avance ?? (() => 0);
  return {
    nombre: "dropi",
    modo: "simulado",
    async listarPedidos({ desde, limite }) {
      const base = ahora().getTime();
      const paso = avance();
      const lista: PedidoExterno[] = [];
      for (let i = 1; i <= Math.min(cantidad, limite ?? cantidad); i++) {
        const transportadora = TRANSPORTADORAS[i % TRANSPORTADORAS.length] ?? null;
        const pos = Math.min(RUTA.length - 1, (i + paso) % (RUTA.length + 2));
        const cancelado = i % 11 === 0;
        const estados = cancelado ? ["PENDIENTE", "CANCELADO"] : RUTA.slice(0, pos + 1);
        const creado = base - (cantidad - i + 1) * 86_400_000;
        const historial = estados.map((estadoExterno, k) => ({
          estadoExterno,
          ocurridoEn: new Date(creado + k * 3_600_000 * 6).toISOString(),
        }));
        const ultimo = historial[historial.length - 1]!;
        if (desde && ultimo.ocurridoEn < desde) continue;
        lista.push({
          idExterno: `SIM-${String(i).padStart(5, "0")}`,
          estadoExterno: ultimo.estadoExterno,
          transportadora: ["PENDIENTE", "GENERANDO_GUIA", "PREPARADO PARA TRANSPORTADORA", "CANCELADO"].includes(ultimo.estadoExterno) ? null : transportadora,
          guia: ["EN TRANSITO", "EN REPARTO", "ENTREGADO", "GUIA_GENERADA"].includes(ultimo.estadoExterno) ? `GUIA-SIM-${i}` : null,
          total: 50_000 + i * 12_500,
          moneda: "COP",
          clienteNombre: NOMBRES[i % NOMBRES.length]!,
          clienteCiudad: CIUDADES[i % CIUDADES.length]!,
          creadoEn: historial[0]!.ocurridoEn,
          actualizadoEn: ultimo.ocurridoEn,
          historial,
        });
      }
      return lista;
    },
  };
}

/** Proveedor real: NO implementado a propósito. Falla siempre hasta que el propietario autorice la lectura de datos reales. */
export function crearProveedorReal(): ProveedorPedidos {
  return {
    nombre: "dropi",
    modo: "real",
    async listarPedidos() {
      throw new Error("Lectura de datos reales no autorizada ni implementada (Fase 06 usa solo datos simulados)");
    },
  };
}
