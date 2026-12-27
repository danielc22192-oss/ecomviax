import Link from "next/link";
import type { ReactNode } from "react";
import { cerrarSesion } from "../login/actions";
import { Campana } from "./Campana";
import { Tema } from "./Tema";

type Activo = "inicio" | "pedidos" | "mensajes" | "mas";

const icono = (d: string): ReactNode => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const ENLACES: { id: Activo; href: string; texto: string; d: string }[] = [
  { id: "inicio", href: "/", texto: "Inicio", d: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" },
  { id: "pedidos", href: "/pedidos", texto: "Pedidos", d: "M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8" },
  { id: "mensajes", href: "/mensajes", texto: "Mensajes", d: "M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z" },
  { id: "mas", href: "/mas", texto: "Más", d: "M5 12h.01M12 12h.01M19 12h.01" },
];

export function Menu({ activo }: { activo: Activo }) {
  return (
    <>
    <div className="barra-campana"><Tema /><Campana /></div>
    <nav className="menu" aria-label="Navegación principal">
      <div className="marca">ECOMVIAX</div>
      {ENLACES.map((e) => (
        <Link key={e.id} href={e.href} aria-current={activo === e.id ? "page" : undefined}>{icono(e.d)}<span>{e.texto}</span></Link>
      ))}
      <form action={cerrarSesion} className="menu-pie"><button type="submit">Cerrar sesión</button></form>
    </nav>
    </>
  );
}
