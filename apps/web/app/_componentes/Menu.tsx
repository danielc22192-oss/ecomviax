import Link from "next/link";
import { cerrarSesion } from "../login/actions";

export function Menu({ activo }: { activo: "inicio" | "integraciones" }) {
  return (
    <nav className="menu" aria-label="Navegación principal">
      <strong style={{ padding: ".5rem .75rem" }}>ECOMVIAX</strong>
      <Link href="/" aria-current={activo === "inicio" ? "page" : undefined}>Inicio</Link>
      <Link href="/integraciones" aria-current={activo === "integraciones" ? "page" : undefined}>Integraciones</Link>
      <form action={cerrarSesion}><button type="submit" style={{ marginTop: ".5rem" }}>Cerrar sesión</button></form>
    </nav>
  );
}
