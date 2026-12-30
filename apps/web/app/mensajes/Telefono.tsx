"use client";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import { CANALES, familiaPara, TEMAS, type Burbuja, type Familia, type Persona, type Tema } from "@/lib/atencion";
import { enviarPlantilla } from "./actions";
import { iniciales } from "./comun";
import { abrirConversacion, type Charla } from "./conversacion";

const f = (v: string, o: Intl.DateTimeFormatOptions) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", ...o });
const dia = (v: string) => f(v, { day: "numeric", month: "long", year: "numeric" }), hora = (v: string) => f(v, { hour: "numeric", minute: "2-digit" });

// Los nombres del filtro hablan de un grupo; aquí es una sola persona.
const SUYO: Partial<Record<Tema, string>> = { responder: "Espera respuesta", inactivo: "Dejó de contestar" };

/** El teléfono de una persona: su conversación, en qué quedó y las plantillas. */
export function Telefono({ persona, plantillas, cerrar }: { persona: Persona | null; plantillas: Familia[]; cerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (persona && !dialogo.current?.open) dialogo.current?.showModal(); }, [persona]);
  return (
    <dialog ref={dialogo} className="tel" aria-labelledby="tel-nombre" onClose={cerrar} onClick={(e) => { if (e.target === e.currentTarget) dialogo.current?.close(); }}>
      {persona && <Interior key={persona.id} p={persona} plantillas={plantillas} cerrar={() => dialogo.current?.close()} />}
    </dialog>
  );
}

function Interior({ p, plantillas, cerrar }: { p: Persona; plantillas: Familia[]; cerrar: () => void }) {
  const [charla, setCharla] = useState<Charla | null | "falla">(null), [hoja, setHoja] = useState(false), [vuelta, setVuelta] = useState(0);
  const [reloj] = useState(() => new Date().toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" }).replace(/\s*[ap].*$/i, ""));
  const fondo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let vivo = true;
    abrirConversacion(p.id).then((c) => { if (vivo) setCharla(c ?? "falla"); }, () => { if (vivo) setCharla((a) => (a && a !== "falla" ? a : "falla")); });
    return () => { vivo = false; };
  }, [p.id, vuelta]);
  useEffect(() => { fondo.current?.scrollTo({ top: fondo.current.scrollHeight }); }, [charla, hoja]);
  // Tras enviar, se vuelve a leer dos veces para mostrar cómo terminó el envío.
  const enviado = () => { setVuelta((n) => n + 1); setTimeout(() => setVuelta((n) => n + 1), 12_000); };
  const c = charla === "falla" ? null : charla;
  return (
    <div className={`tel-caja n-${p.nivel}`}>
      <i className="tel-teclas" aria-hidden="true" />
      <div className="tel-marco">
        <div className="tel-estado" aria-hidden="true"><time>{reloj}</time><i /><svg viewBox="0 0 62 14"><path d="M1 10h2.5v3H1zM5.5 7.5H8V13H5.5zM10 4.5h2.5V13H10zM14.5 1.5H17V13h-2.5z" /><path className="raya" d="M23 5.5a8.5 8.5 0 0 1 12 0M25.3 8.200a5.2 5.2 0 0 1 7.4 0M28 11h2" /><path className="raya" d="M41 2.5h15a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H41a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2zM60.5 5.8v2.4" /><path d="M41 4.5h11v5H41z" /></svg></div>
        <header>
          <button type="button" className="tel-volver" onClick={cerrar} aria-label="Cerrar conversación"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
          <span className="msj-cara" style={{ ["--e" as string]: p.espera }} aria-hidden="true">{iniciales(p.nombre)}</span>
          <div><h2 id="tel-nombre">{p.nombre}</h2><p>{p.canal === "otros" ? "LucidBot" : `${CANALES[p.canal]} con LucidBot`}</p></div>
        </header>
        <section className="tel-lado" aria-label="En qué quedó">
          <p className="tel-frase">{p.frase}</p>
          {c?.pedido && <p className="tel-pedido"><span>Pedido {c.pedido.id_externo}</span><b>{(c.pedido.estado_externo ?? c.pedido.estado).toLowerCase()}</b>{c.pedido.transportadora && <span>{c.pedido.transportadora}</span>}</p>}
          <div className="tel-extra">
            {c?.chat && <a href={c.chat} target="_blank" rel="noopener noreferrer">Responder en LucidBot<span aria-hidden="true"> ↗</span></a>}
            {!!(p.temas.length || c?.etiquetas.length) && <details><summary>Ver más</summary><p>{p.temas.map((t) => SUYO[t] ?? TEMAS[t]).join(", ")}</p>{!!c?.etiquetas.length && <p>Lo que marcó el bot: {c.etiquetas.join(", ")}</p>}</details>}
          </div>
        </section>
        <div className="tel-chat" ref={fondo} tabIndex={0} role="log" aria-label="Conversación" aria-busy={charla === null}>
          {charla === null && <><i className="tel-hueso" /><i className="tel-hueso mio" /><i className="tel-hueso" /></>}
          {charla === "falla" && <p className="tel-aviso" role="alert">No se pudo abrir la conversación. <button type="button" onClick={() => { setCharla(null); setVuelta((n) => n + 1); }}>Intentar de nuevo</button></p>}
          {c && !c.conTexto && c.trayendo && <p className="tel-aviso">Trayendo los mensajes de LucidBot. Aparecen aquí en unos minutos.</p>}
          {c && !c.conTexto && !c.trayendo && <p className="tel-aviso">Por ahora LucidBot solo nos dice cuándo se escribió, no el texto. Está completo en su chat.{c.chat && <> <a href={c.chat} target="_blank" rel="noopener noreferrer">Leerlo en LucidBot</a></>}</p>}
          {c?.burbujas.map((b, i, l) => <Fragment key={i}>
            {(i === 0 || dia(l[i - 1]!.fecha) !== dia(b.fecha)) && <p className="tel-dia">{dia(b.fecha)}</p>}
            <Mensaje b={b} />
          </Fragment>)}
          {c && !c.burbujas.length && <p className="tel-aviso">No consta ningún mensaje con esta persona.</p>}
        </div>
        {hoja ? <Plantillas p={p} familias={plantillas} alEnviar={enviado} cerrar={() => setHoja(false)} />
          : <footer><button type="button" className="tel-plantillas" disabled={!plantillas.length} onClick={() => setHoja(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4zM8 9h8M8 12h5" /></svg>{plantillas.length ? "Enviar una plantilla" : "No hay plantillas leídas"}</button></footer>}
        <i className="tel-inicio" aria-hidden="true" />
      </div>
    </div>
  );
}

function Mensaje({ b }: { b: Burbuja }) {
  if (b.de === "sistema") return <p className="tel-hito">{b.texto} <time dateTime={b.fecha}>{hora(b.fecha)}</time></p>;
  const suyo = b.de === "cliente";
  return <p className={`tel-globo${suyo ? "" : " mio"}${b.texto ? "" : " mudo"}`}>{b.texto ?? (suyo ? "Escribió o tocó un botón" : "Se le envió un mensaje")}
    <small>{b.nota && `${b.nota}, `}<time dateTime={b.fecha}>{hora(b.fecha)}</time></small></p>;
}

/** Hoja de plantillas dentro del teléfono: familia, plantilla, confirmación. Es un envío real y siempre lo confirma una persona. */
function Plantillas({ p, familias, alEnviar, cerrar }: { p: Persona; familias: Familia[]; alEnviar: () => void; cerrar: () => void }) {
  const sugerida = familiaPara(p.temas);
  const [abierta, setAbierta] = useState<string | null>(familias.some((x) => x.nombre === sugerida) ? sugerida : null);
  const [elegida, setElegida] = useState<{ id: string; nombre: string } | null>(null), [r, setR] = useState<{ ok: boolean; texto: string } | null>(null), [enviando, empezar] = useTransition();
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => { caja.current?.focus(); }, [elegida, r]);
  const enviar = () => empezar(async () => {
    const d = new FormData(); d.set("contacto", p.id); d.set("flujo", elegida!.id);
    try { const x = await enviarPlantilla(null, d); setR(x); if (x.ok) alEnviar(); }
    catch { setR({ ok: false, texto: "Se perdió la conexión. Mira en la conversación si alcanzó a salir antes de repetir." }); alEnviar(); }
  });
  return (
    <div className="tel-hoja" ref={caja} tabIndex={-1} role="group" aria-label="Plantillas">
      <div className="tel-hoja-cab"><strong>{elegida ? elegida.nombre : "Elige una plantilla"}</strong><button type="button" onClick={cerrar}>Cerrar</button></div>
      {r ? <><p role={r.ok ? "status" : "alert"} className={r.ok ? undefined : "error"}>{r.ok ? "En camino. El resultado aparece arriba en la conversación." : r.texto}</p><button type="button" className="secundario" onClick={() => { setR(null); setElegida(null); }}>Elegir otra</button></>
        : elegida ? <>
          <p>Le llegará a <b>{p.nombre}</b>. Es un mensaje real y no se puede deshacer.</p>
          {p.canal !== "whatsapp" && <p className="suave">Esta persona no escribe por WhatsApp: su canal puede rechazar la plantilla.</p>}
          {p.fuera24h && p.canal === "whatsapp" && <p className="suave">No escribe hace más de 24 horas: WhatsApp solo entrega plantillas aprobadas por Meta, y Meta puede cobrarlas.</p>}
          <div className="acciones"><button type="button" onClick={enviar} disabled={enviando}>{enviando ? "Enviando…" : "Sí, enviar ahora"}</button><button type="button" className="secundario" disabled={enviando} onClick={() => setElegida(null)}>Volver</button></div>
        </> : familias.map((x) => (
          <div key={x.nombre} className="tel-familia">
            <button type="button" aria-expanded={abierta === x.nombre} onClick={() => setAbierta((a) => (a === x.nombre ? null : x.nombre))}><span>{x.nombre}</span><b>{x.plantillas.length}</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>
            {abierta === x.nombre && <ul>{x.plantillas.map((t) => <li key={t.id}><button type="button" onClick={() => setElegida(t)}>{t.nombre}</button></li>)}</ul>}
          </div>
        ))}
    </div>
  );
}
