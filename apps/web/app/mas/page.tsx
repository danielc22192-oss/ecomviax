import Link from "next/link";
import { cerrarSesion } from "../login/actions";
import { Menu } from "../_componentes/Menu";

export const dynamic = "force-dynamic";   // el menú muestra la campana de cada usuario

const OPCIONES = [
  ["/resumen", "Resumen completo", "Todas las cifras, el mapa y la actividad"],
  ["/alertas", "Alertas", "Avisos automáticos sobre tus pedidos"],
  ["/casos", "Casos", "Seguimiento de novedades y retrasos"],
  ["/shopify", "Shopify", "Pedidos que faltan en Dropi"],
  ["/integraciones", "Integraciones", "Dropi, Shopify y LucidBot"],
] as const;

export default function Mas() {
  return (
    <div className="app">
      <Menu activo="mas" />
      <main className="contenido">
        <div className="cabecera"><h1>Más</h1></div>
        <nav className="opciones" aria-label="Más opciones">
          {OPCIONES.map(([href, t, d]) => <Link key={href} href={href} className="tarjeta"><span><strong>{t}</strong><small className="suave">{d}</small></span><i aria-hidden="true">›</i></Link>)}
        </nav>
        <form action={cerrarSesion} className="solo-movil"><button type="submit" className="secundario">Cerrar sesión</button></form>
      </main>
    </div>
  );
}
