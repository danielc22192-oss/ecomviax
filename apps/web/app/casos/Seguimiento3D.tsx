"use client";
import { useEffect, useRef, useState } from "react";
import { MOTIVOS_CAS, NOMBRE_MOTIVO, type MotivoCas } from "@ecomviax/core";
import type { Seguimiento3D as Motor } from "@/lib/seguimiento3d/escena.js";
import { crearCasoSeguimiento } from "./actions";

export type ItemMapa = {
  id: string; pedido: string; ciudad: string; xy: [number, number] | null; transportadora: string | null; guia: string | null;
  tipo: "indemnizacion" | "devolucion" | "proveedor" | "transportadora"; etiqueta: string; critico: boolean;
  titulo: string; queOcurre: string; queHacer: string; posibleCausa: string | null; motivoCas: MotivoCas;
};
const TIPO: Record<ItemMapa["tipo"], string> = { indemnizacion: "Posible indemnización", devolucion: "Devolución", proveedor: "Proveedor sin confirmar", transportadora: "Transportadora" };
const CLAVE_INTRO = "ecomvia-seguimiento-intro";
/** Intro de carretera → salto al mapa: una vez por sesión, se puede saltar y se omite con "menos movimiento". */
const INTRO_ACTIVA = true;

/** Intro de carretera → mapa de Colombia con un camión detenido por cada pedido que necesita intervención.
 *  A la vista solo el total; al tocar un camión se abre el detalle con el botón para crear el caso. */
export function Seguimiento3D({ items }: { items: ItemMapa[] }) {
  const lienzo = useRef<HTMLCanvasElement>(null), caja = useRef<HTMLDivElement>(null), motor = useRef<Motor | null>(null);
  const [elegido, setElegido] = useState(-1), [fase, setFase] = useState<"intro" | "mapa">("mapa"), [sin3d, setSin3d] = useState(false), [vez, setVez] = useState(0);
  const sinUbicar = items.map((it, i) => ({ it, i })).filter(({ it }) => !it.xy);

  useEffect(() => {
    let vivo = true;
    const intro = INTRO_ACTIVA && (vez > 0 || !sessionStorage.getItem(CLAVE_INTRO));
    if (items.length === 0) { setFase("mapa"); }
    else setFase(intro ? "intro" : "mapa");
    import("@/lib/seguimiento3d/escena.js").then(({ iniciarSeguimiento }) => {
      if (!vivo || !lienzo.current || !caja.current) return;
      const m = iniciarSeguimiento(lienzo.current, caja.current, {
        camiones: items.map((it) => ({ transportadora: it.transportadora, ciudad: it.ciudad, etiqueta: it.etiqueta, critico: it.critico, xy: it.xy })),
        intro: intro && items.length > 0, alElegir: (i) => setElegido(i),
        alMapa: () => { sessionStorage.setItem(CLAVE_INTRO, "1"); setFase("mapa"); }, alRendirse: () => setSin3d(true),
      });
      if (!m) { setSin3d(true); return; }
      motor.current = m;
    }, () => setSin3d(true));
    return () => { vivo = false; motor.current?.parar(); motor.current = null; };
  }, [items, vez]);
  useEffect(() => { motor.current?.elegir(elegido); }, [elegido]);
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === "Escape") setElegido(-1); }; addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, []);

  const sel = elegido >= 0 ? items[elegido] : null;
  return (
    <section className="sg" aria-label="Pedidos detenidos">
      <div className="sg-resumen"><b>{items.length}</b><span>{items.length === 1 ? "pedido necesita intervención" : "pedidos necesitan intervención"}</span></div>
      <div className="sg-lienzo" ref={caja}>
        {!sin3d && <canvas ref={lienzo} aria-hidden="true" />}
        {items.length === 0 && <p className="sg-vacio">Nada detenido. Todo fluye.</p>}
        {fase === "intro" && <button type="button" className="sg-saltar" onClick={() => motor.current?.saltar()}>Saltar</button>}
        {INTRO_ACTIVA && fase === "mapa" && !sin3d && items.length > 0 && <button type="button" className="sg-saltar" onClick={() => { setElegido(-1); setVez((v) => v + 1); }}>Ver intro</button>}
        {sel && (
          <form action={crearCasoSeguimiento} className="sg-tarjeta" key={sel.id}>
            <button type="button" className="sg-cerrar" onClick={() => setElegido(-1)} aria-label="Cerrar detalle">×</button>
            <span className={`sg-pill${sel.critico ? "" : " sg-pill-ambar"}`}>{TIPO[sel.tipo]} · {sel.etiqueta} detenido</span>
            <h2>{sel.titulo}</h2>
            <p className="suave">{[sel.pedido, sel.ciudad, sel.transportadora, sel.guia ? `guía ${sel.guia}` : "sin guía"].filter(Boolean).join(" · ")}</p>
            <h3>Qué pasa</h3><p>{sel.queOcurre}</p>
            <h3>Qué hacer</h3><p>{sel.queHacer}</p>
            {sel.posibleCausa && <p className="sg-aviso"><b>Posible causa</b> (deducida del historial; Dropi no informa el motivo): {sel.posibleCausa}</p>}
            {(sel.tipo === "indemnizacion" || sel.tipo === "devolucion") && <p className="sg-aviso">Ninguna indemnización está garantizada: la decide la transportadora.</p>}
            <fieldset className="sg-motivos"><legend>Mensaje para el CAS de Dropi</legend>
              {MOTIVOS_CAS.map((m) => <label key={m}><input type="radio" name="motivo" value={m} defaultChecked={m === sel.motivoCas} /> {NOMBRE_MOTIVO[m]}</label>)}
            </fieldset>
            <input type="hidden" name="pedido" value={sel.id} />
            <button type="submit">Crear caso y preparar mensaje</button>
            <p className="suave sg-nota">Luego copias el mensaje y lo pegas en el CAS de Dropi (Dropi no permite abrirlo desde aquí).</p>
          </form>
        )}
      </div>
      {(sin3d || sinUbicar.length > 0) && (
        <div className="sg-lista">
          <h2>{sin3d ? "Pedidos detenidos" : "Sin ciudad en el mapa"}</h2>
          <ul>{(sin3d ? items.map((it, i) => ({ it, i })) : sinUbicar).map(({ it, i }) => (
            <li key={it.id}><button type="button" className="secundario" onClick={() => setElegido(i)}>{it.etiqueta} · {it.pedido}{it.ciudad ? ` · ${it.ciudad}` : ""}</button></li>
          ))}</ul>
        </div>
      )}
    </section>
  );
}
