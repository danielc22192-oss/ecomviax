import test from "node:test";
import assert from "node:assert/strict";
import type { PedidoExterno } from "@ecomviax/core";
import { elegirParaHuella } from "./sincronizacion.js";

const p = (id: string, estado: string, creado: string, tel = "3001234567"): PedidoExterno => ({
  idExterno: id, estadoExterno: estado, transportadora: null, guia: null, total: 0, moneda: "COP",
  clienteNombre: "", clienteCiudad: "", clienteTelefono: tel, creadoEn: creado, actualizadoEn: creado, historial: [],
});

test("huella: también para pedidos terminados, primero los en curso y luego los terminados más recientes", () => {
  const lista = [
    p("E1", "ENTREGADO", "2026-11-01T00:00:00Z"), p("E2", "ENTREGADO", "2026-12-01T00:00:00Z"),
    p("V1", "PENDIENTE", "2026-10-01T00:00:00Z"), p("SIN", "ENTREGADO", "2026-12-10T00:00:00Z", ""),
    p("YA", "DEVOLUCION", "2026-12-20T00:00:00Z"),
  ];
  const ids = elegirParaHuella(lista, new Set(["YA"]), 10).map((x) => x.idExterno);
  assert.deepEqual(ids, ["V1", "E2", "E1"]);   // sin teléfono y con huella vigente quedan fuera
  assert.equal(elegirParaHuella(lista, new Set(), 2).length, 2);
});
