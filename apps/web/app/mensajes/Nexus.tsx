"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CANALES, TEMAS, URGENTES, type Canal, type Persona, type Tema } from "@/lib/atencion";
import type { Nexo } from "@/lib/nexo/nexo.js";
import { iniciales } from "./comun";
import { quienEscribio } from "./conversacion";
import { IconoCanal } from "./IconoCanal";

const ORDEN: Canal[] = ["whatsapp", "messenger", "instagram", "otros"], CADA_MS = 45_000;

/** Nexus orbital: el núcleo dice cuántas personas esperan, cada punto es una persona y cada canal baja su propia conexión.
 *  Mientras la pantalla está abierta pregunta si alguien escribió; si es así, la luz viaja desde su canal hasta el núcleo. */
export function Nexus({ gente, cuantas, pulso, hasta, leido, canal, alCanal, alAbrir, alFiltrar }: {
  gente: Persona[]; cuantas: (f: "rayos" | Tema) => number; pulso: number[]; hasta: string; leido: string | null; canal: Canal | null;
  alCanal: (c: Canal | null) => void; alAbrir: (id: string) => void; alFiltrar: (f: "rayos" | Tema) => void;
}) {
  const [abierto, setAbierto] = useState(false), [sin3d, setSin3d] = useState(false), [llego, setLlego] = useState<{ id: string; nombre: string; canal: Canal } | null>(null);
  const router = useRouter(), escena = useRef<HTMLDivElement>(null), lienzo = useRef<HTMLCanvasElement>(null), nucleo = useRef<HTMLButtonElement>(null), nexo = useRef<Nexo | null>(null);
  const caras = useRef<(HTMLButtonElement | null)[]>([]), nodos = useRef<(HTMLButtonElement | null)[]>([]), visto = useRef(hasta);
  const urgentes = cuantas("rayos"), carga = urgentes ? Math.min(1, 0.35 + urgentes / 24) : 0, retratos = gente.filter((p) => p.nivel === "rayo").slice(0, 6);
  const porCanal = (c: Canal) => gente.reduce((a, p) => a + (p.canal === c ? 1 : 0), 0);
  const alertas = URGENTES.map((x) => ({ x, n: cuantas(x) })).filter((a) => a.n);
  const datos = useRef({ gente, carga }); datos.current = { gente, carga };

  useEffect(() => {
    let vivo = true;
    const quieto = document.documentElement.classList.contains("quieto") || matchMedia("(prefers-reduced-motion: reduce)").matches;
    import("@/lib/nexo/nexo.js").then(({ iniciarNexo }) => {
      if (!vivo || !lienzo.current) return;
      nexo.current = iniciarNexo(lienzo.current, {
        puntos: datos.current.gente, carga: datos.current.carga, quieto, retratos: 6, alPerder: () => setSin3d(true),
        conexiones: () => { const b = lienzo.current!.getBoundingClientRect(); return nodos.current.map((n) => { const r = n!.getBoundingClientRect(); return { x: r.left + r.width / 2 - b.left, y: r.bottom - b.top + 2, viva: n!.dataset.viva === "si" }; }); },
        alMedir: (x, y, r) => { const n = nucleo.current; if (n) { n.style.left = `${x}px`; n.style.top = `${y}px`; n.style.width = n.style.height = `${r * 2}px`; } },
        alMover: (i, x, y, prof) => { const c = caras.current[i]; if (c) { c.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${0.66 + 0.34 * prof})`; c.style.opacity = String(0.42 + 0.58 * prof); c.style.zIndex = prof > 0.5 ? "3" : "1"; } },
      });
      if (!nexo.current) setSin3d(true); else escena.current?.classList.add("viva");
    }, () => setSin3d(true));
    return () => { vivo = false; nexo.current?.parar(); nexo.current = null; };
  }, []);
  useEffect(() => { nexo.current?.poner(gente, carga); if (hasta > visto.current) visto.current = hasta; }, [gente, carga, hasta]);
  useEffect(() => {
    let vivo = true, ocupado = false;
    const mirar = async () => {
      if (document.hidden || ocupado || !visto.current) return;
      ocupado = true;
      try {
        const nuevos = await quienEscribio(visto.current), u = nuevos.at(-1);
        if (vivo && u) { visto.current = u.cuando; for (const c of new Set(nuevos.map((n) => n.canal))) nexo.current?.recibir(ORDEN.indexOf(c)); setLlego(u); router.refresh(); }
      } catch { /* sin conexión: se intenta en la próxima vuelta */ } finally { ocupado = false; }
    };
    const i = setInterval(mirar, CADA_MS); document.addEventListener("visibilitychange", mirar);
    return () => { vivo = false; clearInterval(i); document.removeEventListener("visibilitychange", mirar); };
  }, [router]);
  useEffect(() => { if (!llego) return; const t = setTimeout(() => setLlego(null), 9000); return () => clearTimeout(t); }, [llego]);

  return (
    <section className={`nx${abierto ? " abierto" : ""}${sin3d ? " sin3d" : ""}`} data-nexo="" aria-label="Nexus de mensajes">
      <div className="nx-canales" role="group" aria-label="Canales conectados">
        {ORDEN.map((c, i) => { const n = porCanal(c); return (
          <button key={c} ref={(e) => { nodos.current[i] = e; }} type="button" data-viva={n ? "si" : "no"} aria-pressed={canal === c} disabled={!n} onClick={() => { alCanal(canal === c ? null : c); nexo.current?.recibir(i); }}>
            <IconoCanal c={c} /><span><strong>{c === "otros" ? "Otros" : CANALES[c]}</strong><small>{n ? `${n} ${n === 1 ? "persona" : "personas"}` : "Nadie todavía"}</small></span>
          </button>); })}
      </div>
      <div className="nx-escena" ref={escena}>
        <canvas ref={lienzo} aria-hidden="true" />
        <button ref={nucleo} type="button" className="nx-nucleo" aria-expanded={abierto} aria-controls="nx-alertas" onClick={() => { setAbierto((a) => !a); nexo.current?.latir(); }}>
          <b>{urgentes}</b><span>{urgentes ? "por atender" : "todo en calma"}</span>
        </button>
        {retratos.map((p, i) => (
          <button key={p.id} ref={(e) => { caras.current[i] = e; }} type="button" className={`nx-cara${llego?.id === p.id ? " nueva" : ""}`} aria-haspopup="dialog" aria-label={`${p.nombre}. ${p.frase}`} onClick={() => alAbrir(p.id)}
            onPointerEnter={() => nexo.current?.detener(true)} onPointerLeave={() => nexo.current?.detener(false)} onFocus={() => nexo.current?.detener(true)} onBlur={() => nexo.current?.detener(false)}>
            <i style={{ ["--e" as string]: p.espera }}>{iniciales(p.nombre)}</i><span>{p.nombre.split(" ")[0]}</span>
          </button>))}
        <div className="nx-llego" role="status">{llego && <button type="button" onClick={() => alAbrir(llego.id)}><IconoCanal c={llego.canal} /><span><strong>{llego.nombre}</strong> acaba de escribir</span></button>}</div>
      </div>
      <aside id="nx-alertas" className="nx-alertas" hidden={!abierto} aria-label="Qué está pasando">
        <header><h2>Qué está pasando</h2><button type="button" onClick={() => { setAbierto(false); nucleo.current?.focus(); }} aria-label="Cerrar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button></header>
        {alertas.length ? <div className="nx-causas">{alertas.map(({ x, n }) => <button key={x} type="button" onClick={() => alFiltrar(x)}><span>{TEMAS[x]}</span><b>{n}</b></button>)}</div> : <p className="suave">No hay alertas ahora.</p>}
        {retratos.length > 0 && <><h3>Primero estas personas</h3><ul>{retratos.slice(0, 4).map((p) => <li key={p.id}><button type="button" aria-haspopup="dialog" onClick={() => alAbrir(p.id)}><i className="msj-cara n-rayo" style={{ ["--e" as string]: p.espera }} aria-hidden="true">{iniciales(p.nombre)}</i><span><strong>{p.nombre}</strong><span className="suave">{p.frase}</span></span></button></li>)}</ul></>}
      </aside>
      <Pulso valores={pulso} leido={leido} />
    </section>
  );
}

/** Pulso de actividad: cada pico son clientes que escribieron en ese tramo de los últimos 14 días. */
function Pulso({ valores, leido }: { valores: number[]; leido: string | null }) {
  const max = Math.max(1, ...valores), paso = 1000 / valores.length;
  const d = "M0 40" + valores.map((v, i) => { const x = i * paso, h = Math.sqrt(v / max) * 34; return v ? `L${(x + paso * 0.2).toFixed(1)} 40L${(x + paso * 0.38).toFixed(1)} ${(40 - h).toFixed(1)}L${(x + paso * 0.6).toFixed(1)} ${(40 + h * 0.32).toFixed(1)}L${(x + paso * 0.76).toFixed(1)} 40` : ""; }).join("") + "L1000 40";
  const total = valores.reduce((a, b) => a + b, 0);
  return (
    <figure className="nx-pulso"><figcaption><span>Pulso de 14 días</span>{leido && <span>Leído {leido}</span>}</figcaption>
      <svg viewBox="0 0 1000 54" preserveAspectRatio="none" role="img" aria-label={`${total} clientes escribieron por última vez en los últimos 14 días`}><path d={d} /><path d={d} className="nx-corre" pathLength={100} /></svg></figure>
  );
}
