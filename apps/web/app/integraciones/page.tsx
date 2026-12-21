import { Menu } from "../_componentes/Menu";

export const dynamic = "force-dynamic";

// Fase 06: Dropi solo tiene conexión SIMULADA (ver /pedidos). Ninguna integración real está conectada.
const INTEGRACIONES = [
  { nombre: "Dropi", detalle: "Pedidos y logística" },
  { nombre: "Shopify", detalle: "Tienda y pedidos" },
  { nombre: "Lucid Bot (WhatsApp)", detalle: "Mensajería con clientes" },
];

export default function Integraciones() {
  return (
    <div className="app">
      <Menu activo="integraciones" />
      <main className="contenido">
        <h1>Integraciones</h1>
        <p className="suave">Ninguna integración real está conectada. Dropi puede probarse con datos simulados en <a href="/pedidos">Pedidos</a>.</p>
        {INTEGRACIONES.map((i) => (
          <section key={i.nombre} className="tarjeta">
            <strong>{i.nombre}</strong> <span className="suave">· {i.detalle}</span>
            <p style={{ margin: ".25rem 0 0" }}>Estado: no conectada</p>
          </section>
        ))}
      </main>
    </div>
  );
}
