"use client";
import { useEffect, useState, type ReactNode } from "react";

/** Saludo del Dashboard en forma de nube: se ve unos segundos al entrar y se recoge sola en una nube pequeña.
 *  Con un clic se vuelve a abrir (o a cerrar). */
export function Nube({ saludo, titulo, children }: { saludo: string; titulo: string; children?: ReactNode }) {
  const [abierta, setAbierta] = useState(true);
  useEffect(() => { const t = setTimeout(() => setAbierta(false), 4000); return () => clearTimeout(t); }, []);
  return (
    <div className={abierta ? "nube abierta" : "nube"}>
      <button type="button" className="nube-boton" aria-expanded={abierta} aria-controls="nube-texto" onClick={() => setAbierta((a) => !a)}
        aria-label={abierta ? "Recoger el saludo" : "Ver el saludo"} title={abierta ? "Recoger" : "Ver el saludo"}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 18a4.5 4.5 0 01-.6-9A6 6 0 0118 8.5a4.5 4.5 0 01-.5 9.5z" /></svg>
        <span>{saludo}</span>
      </button>
      <div id="nube-texto" className="nube-texto" role="status">
        <p className="nube-titulo">{titulo}</p>
        {children}
      </div>
    </div>
  );
}
