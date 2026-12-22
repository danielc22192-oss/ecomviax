import Link from "next/link";
import type { ReactNode } from "react";
import { cerrarSesion } from "../login/actions";
import { Campana } from "./Campana";
import { Tema } from "./Tema";

type Activo = "inicio" | "pedidos" | "alertas" | "mensajes" | "casos" | "shopify" | "integraciones";

const icono = (d: string): ReactNode => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const ENLACES: { id: Activo; href: string; texto: string; d: string }[] = [
  { id: "inicio", href: "/", texto: "Inicio", d: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" },
  { id: "pedidos", href: "/pedidos", texto: "Pedidos", d: "M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8" },
  { id: "alertas", href: "/alertas", texto: "Alertas", d: "M18 8a6 6 0 10-12 0c0 7-3 8-3 8h18s-3-1-3-8M13.7 20a2 2 0 01-3.4 0" },
  { id: "mensajes", href: "/mensajes", texto: "Mensajes", d: "M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z" },
  { id: "casos", href: "/casos", texto: "Casos", d: "M9 5h6M9 3h6a1 1 0 011 1v2H8V4a1 1 0 011-1zM6 5H5a2 2 0 00-2 2v12a2 2 0 002 2h14a2 2 0 002-2V7a2 2 0 00-2-2h-1M8 12h8M8 16h5" },
  { id: "shopify", href: "/shopify", texto: "Shopify", d: "M6 2l-3 4v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4H6zM3 6h18M16 10a4 4 0 01-8 0" },
  { id: "integraciones", href: "/integraciones", texto: "Integraciones", d: "M10 13a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1M14 11a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1" },
];

export function Menu({ activo }: { activo: Activo }) {
  return (
    <>
    <div className="barra-campana"><Tema /><Campana /></div>
    <nav className="menu" aria-label="Navegación principal">
      <div className="marca"><span className="marca-logo" aria-hidden="true">E</span>ECOMVIAX</div>
      {ENLACES.map((e) => (
        <Link key={e.id} href={e.href} aria-current={activo === e.id ? "page" : undefined}>{icono(e.d)}<span>{e.texto}</span></Link>
      ))}
      <form action={cerrarSesion} className="menu-pie"><button type="submit">Cerrar sesión</button></form>
    </nav>
    </>
  );
}
