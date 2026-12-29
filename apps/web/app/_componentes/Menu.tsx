import Link from "next/link";
import type { ReactNode } from "react";
import { Campana } from "./Campana";
import { Tema } from "./Tema";

type Activo = "inicio" | "operacion" | "pedidos" | "logistica" | "automatizaciones" | "novedades" | "mensajes" | "integraciones" | "mas";
type Enlace = { id: Activo; href: string; texto: string; corto?: string; d: string };

const icono = (d: string): ReactNode => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
// Cada sección lleva a una página que ya existe: el menú cambia de forma, no de funciones.
const SECCIONES: Enlace[] = [
  { id: "inicio", href: "/", texto: "Dashboard", corto: "Inicio", d: "M12 8a4 4 0 100 8 4 4 0 000-8zM2.6 15.4C1.4 12.4 6 8.3 12.6 6.2s11.4-.6 10.2 2.4M21.4 8.6" },
  { id: "operacion", href: "/operacion", texto: "Operación", d: "M3 12h4l3-8 4 16 3-8h4" },
  { id: "pedidos", href: "/pedidos", texto: "Pedidos", d: "M4 7h16l-1.5 12h-13zM9 7a3 3 0 016 0" },
  { id: "logistica", href: "/casos", texto: "Logística", corto: "Logística", d: "M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19.1a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2zM17 19.1a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2z" },
  { id: "automatizaciones", href: "/alertas", texto: "Automatizaciones", d: "M4 12a8 8 0 0113.7-5.7L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 01-13.7 5.7L4 15.5M4 20v-4.5h4.5" },
  { id: "novedades", href: "/novedades", texto: "Novedades", d: "M12 3v2M6 9a4 4 0 014-4h4a4 4 0 014 4v5a4 4 0 01-4 4h-4a4 4 0 01-4-4zM10 11v1.5M14 11v1.5M3 10.5v3M21 10.5v3M9.5 21h5" },
  { id: "mensajes", href: "/mensajes", texto: "Mensajes", d: "M12 8.2a3.8 3.8 0 100 7.6 3.8 3.8 0 000-7.6zM4.6 15.4C2.4 12.7 5 8.6 9.8 6.3M19.4 8.6c2.200 2.700-.4 6.800-5.200 9.100M17.200 5.200h.01M6.800 18.800h.01" },
  { id: "integraciones", href: "/integraciones", texto: "Integraciones", d: "M9 7V3M15 7V3M7 7h10v4a5 5 0 01-10 0zM12 16v5" },
  { id: "mas", href: "/mas", texto: "Configuración", d: "M12 15a3 3 0 100-6 3 3 0 000 6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4" },
];
const EN_CELULAR: Activo[] = ["inicio", "operacion", "pedidos", "logistica"];
const MAS = "M5 12h.01M12 12h.01M19 12h.01";

function Marca() {
  return (
    <Link href="/" className="marca" aria-label="ECOMVIAX, inicio">
      <svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="8" className="marca-planeta" /><ellipse cx="16" cy="16" rx="14.5" ry="5.2" transform="rotate(-24 16 16)" className="marca-orbita" /><circle cx="28.2" cy="11" r="1.6" className="marca-luna" /></svg>
      <span><b>ECOMVIAX</b><small>Orbital Intelligence</small></span>
    </Link>
  );
}

export function Menu({ activo }: { activo: Activo }) {
  const enCelular = EN_CELULAR.includes(activo);
  return (
    <>
      <aside className="lado" aria-label="Navegación principal">
        <Marca />
        <nav className="nav">
          {SECCIONES.map((e) => (
            <Link key={e.id} href={e.href} title={e.texto} aria-current={activo === e.id ? "page" : undefined} className={e.id === "integraciones" ? "nav-sep" : undefined}>{icono(e.d)}<span>{e.texto}</span></Link>
          ))}
        </nav>
      </aside>
      <div className="barra-campana"><Marca /><Tema /><Campana /></div>
      <nav className="menu" aria-label="Navegación">
        {SECCIONES.filter((e) => EN_CELULAR.includes(e.id)).map((e) => (
          <Link key={e.id} href={e.href} aria-current={activo === e.id ? "page" : undefined}>{icono(e.d)}<span>{e.corto ?? e.texto}</span></Link>
        ))}
        <Link href="/mas" aria-current={!enCelular ? "page" : undefined}>{icono(MAS)}<span>Más</span></Link>
      </nav>
    </>
  );
}
