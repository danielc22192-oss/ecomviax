"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Causa, CuentaCliente, PasoHistorial } from "@/lib/novedades";
import type { Ubicacion } from "@/lib/ubicar";
import { Huella } from "../_componentes/Huella";
import { LOGOS } from "../_componentes/Transportadora";
import type { Rastreo } from "@/lib/rastreo";
import { rastrearNovedad } from "./actions";
import { Orbi } from "./Orbi";
import "./novedades.css";

export interface Novedad {
  id: string; numero: string; cliente: string | null; ciudad: string | null; transportadora: string | null; guia: string | null; estado: string | null;
  cambio: string; dias: number; entrega: number | null; devolucion: number | null; cuenta: CuentaCliente | null;
  causa: Causa; historial: PasoHistorial[]; lugar: Ubicacion; rastreo: { nombre: string; url: string; conGuia: boolean } | null;
}

const ANCHO = 728, ALTO = 1001;
const fecha = (v: string) => new Date(v).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short" });
const n = (x: number, uno: string, varios: string) => `${x} ${x === 1 ? uno : varios}`;
const titulo = (t: string | null) => (t ?? "").toLowerCase().replace(/(^|[\s(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
const dentro = ([x, y]: [number, number]) => x >= 0 && x <= ANCHO && y >= 0 && y <= ALTO;

function Logo({ nombre }: { nombre: string | null }) {
  const logo = LOGOS[(nombre ?? "").toUpperCase()];
  return logo ? <img src={`/transportadoras/${logo}.png`} alt="" width={20} height={20} /> : null;
}

function Mapa({ pais, novedades, sel }: { pais: ReactNode; novedades: Novedad[]; sel: Novedad | null }) {
  const l = sel?.lugar;
  const xy = l?.tipo === "exacta" && dentro(l.xy) ? l.xy : null;
  const texto = !sel ? "Mapa de Colombia con todas las novedades" : xy ? `Mapa de Colombia: la novedad va para ${titulo(sel.ciudad)}` : l?.tipo === "varias" ? `Mapa de Colombia con los lugares que se llaman ${titulo(sel.ciudad)}` : "Mapa de Colombia sin punto: no se pudo ubicar la ciudad";
  return (
    <svg viewBox={`-20 -20 ${ANCHO + 40} ${ALTO + 40}`} className="nov-mapa" role="img" aria-label={texto}>
      {pais}
      {novedades.map((v) => v.lugar.tipo === "exacta" && v.id !== sel?.id && <circle key={v.id} cx={v.lugar.xy[0]} cy={v.lugar.xy[1]} r={sel ? 5 : 11} className={sel ? "nov-punto-otro" : "nov-punto"} />)}
      {l?.tipo === "varias" && l.posibles.filter((p) => dentro(p.xy)).map((p) => <circle key={p.departamento} cx={p.xy[0]} cy={p.xy[1]} r="17" className="nov-punto-duda" />)}
      {xy && (
        <g className="nov-blanco" style={{ transform: `translate(${xy[0]}px, ${xy[1]}px)` }}>
          <circle r="16" className="nov-onda" /><circle r="16" className="nov-onda nov-onda-2" />
          <path d="M0 -62 V-30 M0 62 V30 M-62 0 H-30 M62 0 H30" className="nov-mira" /><circle r="15" className="nov-punto" />
        </g>
      )}
    </svg>
  );
}

const fechaHora = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const ESPERAS = [4, 6, 8, 12, 20];   // segundos entre consultas mientras la transportadora responde

/** Rastreo por API: el resultado se ve aquí mismo. La primera vez tarda mientras la transportadora contesta, así que vuelve a preguntar sola. */
function RastreoApi({ v }: { v: Novedad }) {
  const [r, setR] = useState<Rastreo | null>(null);
  const [buscando, setBuscando] = useState(false);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  const rastrear = async () => {
    setBuscando(true); setR(null);
    let x: Rastreo = { tipo: "espera" };
    for (const s of [0, ...ESPERAS]) {
      if (s) await new Promise((ok) => setTimeout(ok, s * 1000));
      if (!vivo.current) return;
      try { x = await rastrearNovedad(v.id); } catch { x = { tipo: "error", mensaje: "No pude consultar el rastreo. Revisa tu conexión e inténtalo de nuevo." }; }
      if (x.tipo !== "espera") break;
    }
    if (vivo.current) { setR(x); setBuscando(false); }
  };
  const quien = v.rastreo?.nombre ?? (titulo(v.transportadora) || "La transportadora");
  return (
    <div className="nov-rastreo">
      <button type="button" className="nov-boton" disabled={buscando} onClick={rastrear}>{buscando ? "Rastreando…" : r ? "Rastrear otra vez" : "Rastrear novedad"}</button>
      <div aria-live="polite">
        {buscando && <p className="suave">Preguntándole a {quien} por la guía {v.guia}. La primera vez puede tardar cerca de un minuto.</p>}
        {r?.tipo === "espera" && <p className="suave">{quien} todavía no responde. Vuelve a rastrear en unos minutos; no gasta otro cupo.</p>}
        {r?.tipo === "error" && <p className="nov-duda">{r.mensaje}</p>}
        {r?.tipo === "ok" && (
          <section className="nov-causa nov-respuesta">
            <h3>{quien} dice</h3>
            <p><strong>{r.estado}.</strong> {r.motivo}</p>
            {r.pasos.length ? <ol className="nov-recorrido">{r.pasos.map((p, k) => <li key={k}>{p.cuando && <time dateTime={p.cuando}>{fechaHora(p.cuando)}</time>}<span>{p.texto}{p.lugar && <small className="suave"> · {p.lugar}</small>}</span></li>)}</ol> : <p className="suave">Aún no hay movimientos registrados.</p>}
            {r.falloTransportadora && <p className="nov-duda">La transportadora no respondió en la última consulta; esto puede estar atrasado.</p>}
            {r.consultado && <p className="suave">Consultado: {fechaHora(r.consultado)}</p>}
          </section>
        )}
      </div>
      {v.rastreo && <Pagina v={v} />}
    </div>
  );
}

/** Abre la página pública de la transportadora. Si no recibe la guía en el enlace, la copia para pegarla. */
function Pagina({ v, principal = false }: { v: Novedad; principal?: boolean }) {
  const [aviso, setAviso] = useState<"" | "copiada" | "manual">("");
  const copiar = async () => { try { await navigator.clipboard.writeText(v.guia!); setAviso("copiada"); } catch { setAviso("manual"); } };
  const r = v.rastreo;
  return (
    <>
      {r ? <a className={principal ? "boton nov-boton" : "nov-enlace"} href={r.url} target="_blank" rel="noopener noreferrer" onClick={r.conGuia ? undefined : copiar}>{principal ? "Rastrear novedad" : `Ver en la página de ${r.nombre}`}<span aria-hidden="true">↗</span></a>
        : <button type="button" className="nov-boton" onClick={copiar}>Copiar guía para rastrear</button>}
      {(principal || aviso) && <p role="status" className="suave">
        {aviso === "copiada" ? <>Guía <b>{v.guia}</b> copiada. {r ? `Pégala en la página de ${r.nombre}.` : "Pégala en la página de la transportadora."}</>
          : aviso === "manual" ? <>No pude copiarla. La guía es <b>{v.guia}</b>.</>
          : r?.conGuia ? <>Abre la guía <b>{v.guia}</b> en la página oficial de {r.nombre}.</>
          : r ? <>Copia la guía <b>{v.guia}</b> y abre la página oficial de {r.nombre}.</> : <>Guía <b>{v.guia}</b> de {titulo(v.transportadora) || "la transportadora"}.</>}
      </p>}
    </>
  );
}

function Rastrear({ v, porApi }: { v: Novedad; porApi: boolean }) {
  if (!v.guia) return <p className="suave">Este pedido aún no tiene número de guía, así que no se puede rastrear.</p>;
  return porApi ? <RastreoApi v={v} /> : <div className="nov-rastreo"><Pagina v={v} principal /></div>;
}

export function AgenteNovedades({ novedades, total, pais, porApi }: { novedades: Novedad[]; total: number; pais: ReactNode; porApi: boolean }) {
  const [id, setId] = useState<string | null>(null);
  const detalle = useRef<HTMLElement>(null);
  const i = novedades.findIndex((v) => v.id === id), sel = i < 0 ? null : novedades[i]!;
  const vieja = novedades[0];

  // Orbi vuela de la portada al mapa con View Transitions; sin soporte o con "menos movimiento" solo cambia de sitio.
  const elegir = (nuevo: string | null) => {
    const raiz = document.documentElement;
    const quieto = raiz.classList.contains("quieto") || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cambiar = () => {
      flushSync(() => setId(nuevo));
      if (nuevo && detalle.current && (detalle.current.getBoundingClientRect().top < 0 || matchMedia("(max-width: 1000px)").matches)) detalle.current?.scrollIntoView({ block: "start" });
      if (nuevo) detalle.current?.focus({ preventScroll: true });
    };
    if (quieto || !document.startViewTransition || (sel !== null) === (nuevo !== null)) return cambiar();
    raiz.classList.add("nov-volando");
    void document.startViewTransition(cambiar).finished.finally(() => raiz.classList.remove("nov-volando"));
  };

  if (!vieja) return (
    <section className="nov-portada nov-vacia"><div className="nov-agente"><Orbi pose="feliz" /></div>
      <div className="nov-saludo"><h1>No tienes novedades</h1><p>Todos tus pedidos van bien. Si alguno se complica, te aviso aquí.</p></div></section>
  );

  const lugar = sel?.lugar;
  const p = lugar?.tipo === "exacta" ? lugar.xy : null;
  const mira: [number, number] = p ? [Math.min(1, .35 + p[0] / ANCHO * .65), p[1] / ALTO * 1.6 - 1.15] : [0, 0];
  const c = sel?.cuenta;

  return (
    <>
      <section className={`nov-portada${sel ? " nov-portada-chica" : ""}`}>
        {!sel && <div className="nov-agente"><Orbi mira={[.4, .5]} /></div>}
        <div className="nov-saludo">
          <h1>Tienes <em>{total}</em> {total === 1 ? "novedad" : "novedades"}</h1>
          {!sel && <><p>Soy Orbi. {total === 1 ? "Es un pedido" : "La más vieja es un pedido"} de hace {n(vieja.dias, "día", "días")} para {titulo(vieja.ciudad) || "una ciudad sin registrar"}. Toca una novedad y te muestro dónde está, quién es el cliente y qué pudo pasar.</p>
            <button type="button" className="nov-boton" onClick={() => elegir(vieja.id)}>Empezar por la más vieja</button></>}
        </div>
      </section>

      <div className={`nov-cuerpo${sel ? " nov-abierta" : ""}`}>
        <section className="nov-lista" aria-label="Novedades, de la más vieja a la más nueva">
          <p className="suave nov-orden">De la más vieja a la más nueva</p>
          <ol>
            {novedades.map((v) => (
              <li key={v.id}>
                <button type="button" aria-pressed={v.id === id} onClick={() => elegir(v.id)}>
                  <span className="nov-dias"><b>{v.dias}</b>{v.dias === 1 ? "día" : "días"}</span>
                  <span className="nov-quien"><strong>{titulo(v.cliente) || `Pedido ${v.numero}`}</strong><small>{v.causa.confirmada ? v.causa.titulo : `Posible causa: ${v.causa.titulo.charAt(0).toLowerCase()}${v.causa.titulo.slice(1)}`}</small></span>
                  <span className="nov-donde"><Logo nombre={v.transportadora} />{titulo(v.ciudad) || "Sin ciudad"}</span>
                </button>
              </li>
            ))}
          </ol>
          {total > novedades.length && <p className="suave">Se muestran las {novedades.length} más viejas de {total}.</p>}
        </section>

        <section className="nov-detalle" ref={detalle} tabIndex={-1} aria-label={sel ? `Novedad del pedido ${sel.numero}` : "Mapa de novedades"}>
          <div className={`nov-escena${sel ? "" : " nov-escena-general"}`}>
            {sel && <><div className="nov-agente"><Orbi mira={mira} pose="apunta" /></div><i className="nov-luz" aria-hidden="true" /></>}
            <div className="nov-holo"><Mapa pais={pais} novedades={novedades} sel={sel} />{sel && <i key={sel.id} className="nov-barrido" aria-hidden="true" />}</div>
          </div>
          {!sel && <p className="suave nov-pie">Cada punto rojo es una novedad.</p>}
          {sel && (
            <div className="nov-ficha" key={sel.id}>
              <header>
                <div><h2>{titulo(sel.cliente) || "Cliente sin nombre"}</h2>
                  <p className="suave">Pedido {sel.numero} · {titulo(sel.ciudad) || "sin ciudad"} · <Logo nombre={sel.transportadora} /> {titulo(sel.transportadora) || "sin transportadora"}</p></div>
                <button type="button" className="secundario nov-cerrar" onClick={() => elegir(null)} aria-label="Cerrar y volver al inicio de Novedades">Cerrar</button>
              </header>
              {lugar?.tipo === "exacta" && lugar.nota && <p className="suave nov-nota">{lugar.nota}</p>}
              {lugar?.tipo === "varias" && <p className="nov-nota nov-duda">Hay varios lugares llamados {titulo(sel.ciudad)} ({lugar.posibles.map((q) => q.departamento).join(", ")}) y Dropi no dice cuál es. Los marqué sin rellenar{lugar.posibles.some((q) => !dentro(q.xy)) ? "; la isla queda fuera de este mapa" : ""}.</p>}
              {lugar?.tipo === "sin_ubicar" && <p className="nov-nota nov-duda">No encontré {titulo(sel.ciudad) || "la ciudad"} en el mapa, así que no pongo un punto que podría estar mal.</p>}

              <section className="nov-causa">
                <h3>{sel.causa.confirmada ? "Causa" : "Posible causa"}</h3>
                <p><strong>{sel.causa.titulo}.</strong> {sel.causa.texto}</p>
                <p className="nov-hacer">{sel.causa.hacer}</p>
                <p className="suave">Dropi reporta “{sel.estado || "sin estado"}”. Último cambio: {fecha(sel.cambio)}.</p>
              </section>
              <Rastrear key={sel.id} v={sel} porApi={porApi} />

              <section className="nov-cliente">
                <h3>Huella del cliente</h3>
                {c ? <dl className="nov-cuentas">
                    <div><dd>{c.total}</dd><dt>{c.total === 1 ? "pedido" : "pedidos"}</dt></div>
                    <div className="bien"><dd>{c.entregados}</dd><dt>{c.entregados === 1 ? "entrega" : "entregas"}</dt></div>
                    <div className="mal"><dd>{c.devueltos}</dd><dt>{c.devueltos === 1 ? "devolución" : "devoluciones"}</dt></div>
                  </dl> : <p className="suave">No tengo cómo unir este pedido con otros del mismo cliente.</p>}
                {c && <p className="suave">En tu tienda, contando este pedido{c.enCurso > 1 ? `; ${c.enCurso} siguen en curso` : ""}{c.cancelados ? `; ${n(c.cancelados, "cancelado", "cancelados")}` : ""}.</p>}
                <div className="nov-dropi"><Huella entrega={sel.entrega} devolucion={sel.devolucion} />
                  <p>{sel.entrega == null || (!sel.entrega && !sel.devolucion) ? "Dropi todavía no tiene datos de este comprador." : <>En todo Dropi: <b>{sel.entrega} %</b> de entrega y <b>{sel.devolucion} %</b> de devolución.</>}</p></div>
              </section>

              {sel.historial.length > 1 && <section><h3>Recorrido</h3><ol className="nov-recorrido">{sel.historial.map((h) => <li key={h.ocurrido_en + h.estado_externo}><time dateTime={h.ocurrido_en}>{fecha(h.ocurrido_en)}</time>{h.estado_externo.charAt(0) + h.estado_externo.slice(1).toLowerCase()}</li>)}</ol></section>}
              <nav className="nov-pasos" aria-label="Cambiar de novedad">
                <button type="button" className="secundario" disabled={i === 0} onClick={() => elegir(novedades[i - 1]!.id)}>Anterior</button>
                <span className="suave">{i + 1} de {novedades.length}</span>
                <button type="button" className="secundario" disabled={i === novedades.length - 1} onClick={() => elegir(novedades[i + 1]!.id)}>Siguiente</button>
              </nav>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
