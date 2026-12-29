"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CANALES, TEMAS, type Canal, type Familia, type Nivel, type Persona, type Tema } from "@/lib/atencion";
import { iniciales } from "./comun";
import { IconoCanal } from "./IconoCanal";
import { Nexus } from "./Nexus";
import { Telefono } from "./Telefono";
import "./mensajes.css";

export type Filtro = "todas" | "rayos" | Tema;
const GRUPOS: [string, Filtro[]][] = [
  ["Personas", ["todas", "rayos"]], ["Necesitan atención", ["ia", "responder", "novedad", "oficina", "subir", "garantia"]],
  ["Su pedido", ["confirmar", "camino", "reparto", "entregado", "devuelto"]], ["Seguimiento", ["inactivo"]],
];
const NOMBRE: Record<Filtro, string> = { todas: "Todas las personas", rayos: "Lo más urgente", ...TEMAS };
const TANDA = 24;
const pasa = (p: Persona, f: Filtro) => f === "todas" || (f === "rayos" ? p.nivel === "rayo" : p.temas.includes(f));
const PASTILLA: Record<Nivel, string> = { rayo: "Atender ya", espera: "Pendiente", calma: "Al día" };

export function CentroMensajes({ gente, plantillas, inicial, pulso, hasta, leido }: { gente: Persona[]; plantillas: Familia[]; inicial: Filtro; pulso: number[]; hasta: string; leido: string | null }) {
  const [filtro, setFiltro] = useState<Filtro>(inicial), [q, setQ] = useState(""), [tope, setTope] = useState(TANDA), [abierta, setAbierta] = useState<string | null>(null), [canal, setCanal] = useState<Canal | null>(null);
  const lista = useRef<HTMLElement>(null);
  const b = q.trim().toLowerCase(), vistas = gente.filter((p) => pasa(p, filtro) && (!canal || p.canal === canal) && (!b || p.nombre.toLowerCase().includes(b)));
  const cuenta = (f: Filtro) => gente.reduce((a, p) => a + (pasa(p, f) ? 1 : 0), 0);
  const elegir = (f: Filtro) => { setFiltro(f); setTope(TANDA); setQ(""); };
  const sel = gente.find((p) => p.id === abierta) ?? null;
  return (
    <>
      <Nexus gente={gente} cuantas={cuenta} pulso={pulso} hasta={hasta} leido={leido} canal={canal} alCanal={(c) => { setCanal(c); setTope(TANDA); }} alAbrir={setAbierta}
        alFiltrar={(f) => { elegir(f); setCanal(null); lista.current?.scrollIntoView({ block: "start", behavior: document.documentElement.classList.contains("quieto") ? "auto" : "smooth" }); }} />
      <section ref={lista} className="msj-lista" aria-label="Personas">
        <div className="msj-barra">
          <Desplegable filtro={filtro} cuenta={cuenta} elegir={elegir} />
          <input type="search" placeholder="Buscar por nombre" aria-label="Buscar persona" value={q} onChange={(e) => { setQ(e.target.value); setTope(TANDA); }} />
        </div>
        {canal && <p className="msj-solo"><IconoCanal c={canal} />Solo {CANALES[canal]}<button type="button" onClick={() => setCanal(null)}>Ver todos los canales</button></p>}
        <div className="msj-gente">
          {vistas.slice(0, tope).map((p) => (
            <button key={p.id} type="button" className={`msj-persona n-${p.nivel}`} aria-haspopup="dialog" onClick={() => setAbierta(p.id)}>
              <span className="msj-cara" style={{ ["--e" as string]: p.espera }} aria-hidden="true">{iniciales(p.nombre)}<IconoCanal c={p.canal} /></span>
              <span className="msj-datos"><strong>{p.nombre}</strong><span className="suave">{p.frase}</span></span>
              <span className="msj-pastilla">{PASTILLA[p.nivel]}</span>
            </button>
          ))}
        </div>
        {!vistas.length && <p className="suave">{gente.length ? "Nadie coincide con esa búsqueda." : "Todavía no hay personas leídas de LucidBot."}</p>}
        {vistas.length > tope && <button type="button" className="secundario msj-mas" onClick={() => setTope((n) => n + TANDA * 2)}>Ver más ({vistas.length - tope})</button>}
      </section>
      <Telefono persona={sel} plantillas={plantillas} cerrar={() => setAbierta(null)} />
    </>
  );
}

/** El único filtro de la sección. Las opciones vacías no se muestran. */
function Desplegable({ filtro, cuenta, elegir }: { filtro: Filtro; cuenta: (f: Filtro) => number; elegir: (f: Filtro) => void }) {
  const [abierto, setAbierto] = useState(false), caja = useRef<HTMLDivElement>(null), boton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") { setAbierto(false); boton.current?.focus(); } };
    document.addEventListener("pointerdown", fuera); document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("pointerdown", fuera); document.removeEventListener("keydown", tecla); };
  }, [abierto]);
  return (
    <div className="msj-filtro" ref={caja}>
      <button ref={boton} type="button" className="msj-elegido" aria-expanded={abierto} aria-controls="msj-opciones" onClick={() => setAbierto((a) => !a)}>
        <span>{NOMBRE[filtro]}</span><b>{cuenta(filtro)}</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {abierto && <div id="msj-opciones" className="msj-opciones">
        {GRUPOS.map(([g, fs]) => {
          const con = fs.map((f) => ({ f, n: cuenta(f) })).filter((x) => x.n || x.f === "todas");
          return con.length > 0 && <div key={g} role="group" aria-label={g}><p>{g}</p>
            {con.map(({ f, n }) => <button key={f} type="button" aria-pressed={f === filtro} onClick={() => { elegir(f); setAbierto(false); boton.current?.focus(); }}><span>{NOMBRE[f]}</span><b>{n}</b></button>)}</div>;
        })}
        <div role="group" aria-label="Más"><p>Más</p><Link href="/mensajes?v=resumen">Rendimiento y CRM</Link><Link href="/mensajes?v=aprobaciones">Aprobaciones</Link></div>
      </div>}
    </div>
  );
}
