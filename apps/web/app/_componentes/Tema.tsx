"use client";
import { useEffect, useState } from "react";
import { aplicarTema, CLAVE_TEMA, type NombreTema } from "@/lib/tema";

/** Cambia entre fondo oscuro y claro. La elección se guarda en este navegador; el script del layout la aplica antes de pintar. */
export function Tema({ suelto = false }: { suelto?: boolean }) {
  const [tema, setTema] = useState<NombreTema>("oscuro");
  useEffect(() => {
    setTema(document.documentElement.dataset.tema === "claro" ? "claro" : "oscuro");
    const otra = (e: StorageEvent) => { if (e.key === CLAVE_TEMA) { const t = e.newValue === "claro" ? "claro" : "oscuro"; aplicarTema(t); setTema(t); } };
    addEventListener("storage", otra);
    return () => removeEventListener("storage", otra);
  }, []);
  const cambiar = () => {
    const t = tema === "claro" ? "oscuro" : "claro";
    aplicarTema(t); setTema(t);
    try { localStorage.setItem(CLAVE_TEMA, t); } catch { /* sin almacenamiento: vale para esta visita */ }
  };
  const texto = tema === "claro" ? "Usar fondo oscuro" : "Usar fondo claro";
  return (
    <button type="button" className={`tema${suelto ? " tema-suelto" : ""}`} onClick={cambiar} aria-label={texto} title={texto}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {tema === "claro" ? <path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z" /> : <path d="M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />}
      </svg>
    </button>
  );
}
