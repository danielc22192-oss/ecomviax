"use client";
import { useEffect, useRef, useState } from "react";
import type { Universo as Escena } from "@/lib/universo/universo.js";

const CLAVE = "ecomvia-movimiento";

/** Fondo espacial de toda la app. Three.js se descarga aparte, después de que la página ya se ve,
 *  así no retrasa la carga. Sin WebGL queda un degradado sencillo; con "menos movimiento" queda quieto. */
export function Universo() {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const escena = useRef<Escena | null>(null);
  const [mover, setMover] = useState(true);

  useEffect(() => {
    let vivo = true;
    const raiz = document.documentElement;
    const guardado = localStorage.getItem(CLAVE) !== "no";
    setMover(guardado);
    import("@/lib/universo/universo.js").then(({ iniciarUniverso }) => {
      if (!vivo || !lienzo.current) return;
      let u: Escena | null = null;
      try { u = iniciarUniverso(lienzo.current, { alRendirse: () => { setMover(false); raiz.classList.add("quieto"); } }); } catch { u = null; }
      if (!u) { raiz.classList.add("sin3d"); return; }
      escena.current = u; u.pausar(!guardado);
    }, () => raiz.classList.add("sin3d"));
    return () => { vivo = false; escena.current?.parar(); escena.current = null; };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("quieto", !mover);
    escena.current?.pausar(!mover);
  }, [mover]);

  const cambiar = () => setMover((m) => { localStorage.setItem(CLAVE, m ? "no" : "si"); return !m; });
  return (
    <>
      <canvas ref={lienzo} id="cielo" aria-hidden="true" />
      <button type="button" className="interruptor-mov" role="switch" aria-checked={mover} onClick={cambiar} title="Animación del fondo">
        <span className="interruptor" aria-hidden="true" /><span>Animación</span>
      </button>
    </>
  );
}
