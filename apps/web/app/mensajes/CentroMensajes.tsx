"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { TEMAS, URGENTES, type Familia, type Nivel, type Persona, type Tema } from "@/lib/atencion";
import { iniciarTormenta, type Tormenta } from "@/lib/tormenta";
import { Telefono } from "./Telefono";
import "./mensajes.css";

export type Filtro = "todas" | "rayos" | Tema;
const GRUPOS: [string, Filtro[]][] = [
  ["Personas", ["todas", "rayos"]], ["Necesitan atención", ["ia", "responder", "novedad", "oficina", "subir", "garantia"]],
  ["Su pedido", ["confirmar", "camino", "reparto", "entregado", "devuelto"]], ["Seguimiento", ["inactivo"]],
];
const NOMBRE: Record<Filtro, string> = { todas: "Todas las personas", rayos: "Lo más urgente", ...TEMAS };
const TANDA = 24;
export const RAYO = "M13 2L5 13.5h5.5L9.5 22 19 9.5h-6z";
export const iniciales = (n: string) => n.split(/\s+/).filter((x) => /\p{L}/u.test(x)).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("") || "#";
const pasa = (p: Persona, f: Filtro) => f === "todas" || (f === "rayos" ? p.nivel === "rayo" : p.temas.includes(f));
const PASTILLA: Record<Nivel, string> = { rayo: "Atender ya", espera: "Pendiente", calma: "Al día" };

export function CentroMensajes({ gente, plantillas, inicial }: { gente: Persona[]; plantillas: Familia[]; inicial: Filtro }) {
  const [filtro, setFiltro] = useState<Filtro>(inicial), [q, setQ] = useState(""), [tope, setTope] = useState(TANDA), [abierta, setAbierta] = useState<string | null>(null);
  const lista = useRef<HTMLElement>(null);
  const b = q.trim().toLowerCase(), vistas = gente.filter((p) => pasa(p, filtro) && (!b || p.nombre.toLowerCase().includes(b)));
  const cuenta = (f: Filtro) => gente.reduce((a, p) => a + (pasa(p, f) ? 1 : 0), 0);
  const elegir = (f: Filtro) => { setFiltro(f); setTope(TANDA); setQ(""); };
  const sel = gente.find((p) => p.id === abierta) ?? null;
  return (
    <>
      <NubeAtencion gente={gente} cuenta={cuenta} alAbrir={setAbierta}
        alFiltrar={(f) => { elegir(f); lista.current?.scrollIntoView({ block: "start", behavior: document.documentElement.classList.contains("quieto") ? "auto" : "smooth" }); }} />
      <section ref={lista} className="msj-lista" aria-label="Personas">
        <div className="msj-barra">
          <Desplegable filtro={filtro} cuenta={cuenta} elegir={elegir} />
          <input type="search" placeholder="Buscar por nombre" aria-label="Buscar persona" value={q} onChange={(e) => { setQ(e.target.value); setTope(TANDA); }} />
        </div>
        <div className="msj-gente">
          {vistas.slice(0, tope).map((p) => (
            <button key={p.id} type="button" className={`tarjeta msj-persona n-${p.nivel}`} aria-haspopup="dialog" onClick={() => setAbierta(p.id)}>
              <span className="msj-cara" aria-hidden="true">{iniciales(p.nombre)}</span>
              <span className="msj-datos"><strong>{p.nombre}</strong><span className="suave">{p.frase}</span></span>
              <span className="msj-pastilla">{p.nivel === "rayo" && <svg viewBox="0 0 24 24" aria-hidden="true"><path d={RAYO} /></svg>}{PASTILLA[p.nivel]}</span>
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

/** La nube: su fuerza sale de cuánta gente escribió y sigue esperando. Al tocarla cae un rayo y muestra las alertas. */
function NubeAtencion({ gente, cuenta, alAbrir, alFiltrar }: { gente: Persona[]; cuenta: (f: Filtro) => number; alAbrir: (id: string) => void; alFiltrar: (f: Filtro) => void }) {
  const [abierta, setAbierta] = useState(false), [sinGl, setSinGl] = useState(false);
  const lienzo = useRef<HTMLCanvasElement>(null), t = useRef<Tormenta | null>(null);
  const urgentes = cuenta("rayos"), carga = urgentes ? Math.min(1, .45 + urgentes / 25) : 0;
  useEffect(() => {
    const quieta = document.documentElement.classList.contains("quieto") || matchMedia("(prefers-reduced-motion: reduce)").matches;
    t.current = lienzo.current && iniciarTormenta(lienzo.current, carga, quieta, () => setSinGl(true));
    setSinGl(!t.current);
    return () => { t.current?.parar(); t.current = null; };
  }, [carga]);
  const alertas = URGENTES.map((x) => ({ x, n: cuenta(x) })).filter((a) => a.n), primeras = gente.filter((p) => p.nivel === "rayo").slice(0, 4);
  return (
    <section className={`msj-cielo${abierta ? " abierta" : ""}${urgentes ? " hay" : ""}`} aria-label="Nube de atención">
      <button type="button" className="msj-nube" aria-expanded={abierta} aria-controls="msj-alertas" onClick={() => { setAbierta((a) => !a); t.current?.golpe(); }}>
        <canvas ref={lienzo} aria-hidden="true" className={sinGl ? "sin-gl" : undefined} />
        <span className="msj-cifra"><b>{urgentes || "Todo en calma"}</b>
          <span>{urgentes ? (urgentes === 1 ? "persona necesita que la atiendas ya" : "personas necesitan que las atiendas ya") : "Nadie está esperando una respuesta urgente"}</span>
          <small>{abierta ? "Cerrar" : "Ver qué está pasando"}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></small></span>
      </button>
      <div id="msj-alertas" className="msj-alertas" hidden={!abierta}>
        {alertas.length > 0 ? <div className="msj-causas">
          {alertas.map(({ x, n }) => <button key={x} type="button" onClick={() => alFiltrar(x)}><b>{n}</b><span>{TEMAS[x]}</span></button>)}
        </div> : <p className="suave">No hay alertas ahora.</p>}
        {primeras.length > 0 && <ul>
          {primeras.map((p) => <li key={p.id}><button type="button" aria-haspopup="dialog" onClick={() => alAbrir(p.id)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={RAYO} /></svg><span><strong>{p.nombre}</strong><span className="suave">{p.frase}</span></span><i aria-hidden="true">›</i></button></li>)}
        </ul>}
        {urgentes > primeras.length && <button type="button" className="secundario" onClick={() => alFiltrar("rayos")}>Ver las {urgentes}</button>}
      </div>
    </section>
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
