import Link from "next/link";
import { cerrarSesion } from "../login/actions";
import { Menu } from "../_componentes/Menu";

export const dynamic = "force-dynamic";   // el menú muestra la campana de cada usuario

const OPCIONES = [
  ["/novedades", "Novedades", "El agente te muestra cada pedido con problemas, del más viejo al más nuevo"],
  ["/mensajes", "Mensajes", "Quién necesita atención, su conversación y las plantillas"],
  ["/casos", "Logística", "Novedades, retrasos y seguimiento de entregas"],
  ["/alertas", "Automatizaciones", "Reglas, alertas y avisos automáticos"],
  ["/integraciones", "Integraciones", "Dropi, Shopify y LucidBot"],
  ["/shopify", "Shopify", "Pedidos que faltan en Dropi"],
] as const;

export default function Mas() {
  return (
    <div className="app">
      <Menu activo="mas" />
      <main className="contenido">
        <div className="cabecera"><h1>Configuración</h1></div>
        <nav className="opciones" aria-label="Más opciones">
          {OPCIONES.map(([href, t, d]) => <Link key={href} href={href} className="tarjeta"><span><strong>{t}</strong><small className="suave">{d}</small></span><i aria-hidden="true">›</i></Link>)}
        </nav>
        <form action={cerrarSesion} className="salir"><button type="submit" className="secundario">Cerrar sesión</button></form>
      </main>
    </div>
  );
}
