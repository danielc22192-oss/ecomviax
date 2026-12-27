"use client";
import { useEffect, useState } from "react";

/** Botón claro/oscuro. La elección se guarda en el navegador (no en la base de datos). */
export function Tema() {
  const [tema, setTema] = useState<"oscuro" | "claro">("oscuro");
  useEffect(() => { setTema(document.documentElement.dataset.tema === "claro" ? "claro" : "oscuro"); }, []);
  function alternar() {
    const nuevo = tema === "oscuro" ? "claro" : "oscuro";
    document.documentElement.dataset.tema = nuevo;
    try { localStorage.setItem("tema-horizon", nuevo); } catch {}
    setTema(nuevo);
  }
  return (
    <button type="button" className="tema-boton" onClick={alternar} aria-label={tema === "oscuro" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"} title={tema === "oscuro" ? "Tema claro" : "Tema oscuro"}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {tema === "oscuro" ? <path d="M12 3v2M12 19v2M5 5l1.5 1.5M17.5 17.5L19 19M3 12h2M19 12h2M5 19l1.5-1.5M17.5 6.5L19 5M12 8a4 4 0 100 8 4 4 0 000-8z" /> : <path d="M21 13A9 9 0 1111 3a7 7 0 0010 10z" />}
      </svg>
    </button>
  );
}
