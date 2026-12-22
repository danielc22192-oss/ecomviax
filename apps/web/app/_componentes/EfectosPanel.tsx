"use client";
import { useEffect } from "react";

/** Efectos del Inicio: foco de luz que sigue al puntero sobre cada cuadro y barrido de entrada escalonado.
 *  Solo toca variables CSS; con "reducir movimiento" no hace nada. */
export function EfectosPanel() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.querySelectorAll<HTMLElement>(".kpis .kpi").forEach((el, i) => el.style.setProperty("--ret", `${i * 70}ms`));
    const mover = (e: PointerEvent) => {
      const k = (e.target as HTMLElement | null)?.closest<HTMLElement>(".kpis .kpi");
      if (!k) return;
      const r = k.getBoundingClientRect();
      k.style.setProperty("--mx", `${e.clientX - r.left}px`);
      k.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointermove", mover, { passive: true });
    return () => document.removeEventListener("pointermove", mover);
  }, []);
  return null;
}
