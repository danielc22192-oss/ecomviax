"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { faltaPlantilla, type Centro, type EstadoPaso, type Paso, type Veredicto } from "@/lib/confirmacion";
import "./confirmacion.css";

export interface PorConfirmar { id: string; numero: string; nombre: string; ciudad: string | null; huella: ReactNode; transportadora: ReactNode; centro: Centro; chat: string | null }

const LUZ: Record<Veredicto, string> = { confirmado: "ok", respondio: "espera", sin_respuesta: "espera", sin_plantilla: "alerta", falla: "alerta", rechazado: "alerta", sin_datos: "duda" };
const PALABRA: Record<EstadoPaso, string> = { ok: "Listo", falta: "Falta", falla: "Falló", duda: "Sin datos" };
const LUCIDSALES = "https://panel.lucidsales.co/pedidos", LUCIDBOT = "https://panel.lucidbot.co";
const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const LOGO: Partial<Record<Paso["id"], string>> = { lucidsales: "lucidsales", dropi: "dropi" };
const ICONO: Record<Paso["id"], string> = {
  plantilla: "M4 5h16v11H9l-5 4zM8 9h8M8 12h5", respuesta: "M9 7L4 12l5 5M4 12h10a6 6 0 016 6", confirmado: "M5 12.5l4.5 4.5L19 7.5",
  lucidsales: "", dropi: "",
};

/** Lista de clientes por confirmar. Al tocar uno se abre su centro de control. */
export function CentroConfirmacion({ clientes }: { clientes: PorConfirmar[] }) {
  const [id, setId] = useState<string | null>(null);
  const dialogo = useRef<HTMLDialogElement>(null);
  const sel = clientes.find((c) => c.id === id) ?? null;
  useEffect(() => { if (sel && !dialogo.current?.open) dialogo.current?.showModal(); }, [sel]);
  const cerrar = () => dialogo.current?.close();
  return (
    <>
      <div className="por-confirmar">
        {clientes.map((c) => (
          <button key={c.id} type="button" className={`tarjeta conf-cliente conf-${LUZ[c.centro.veredicto]}`} onClick={() => setId(c.id)} aria-haspopup="dialog">
            {c.huella}
            <span className="conf-datos"><strong>{c.nombre}</strong><span className="suave">{c.numero} · {c.ciudad ?? "—"}</span>{c.transportadora}
              <span className="conf-estado"><i aria-hidden="true" />{c.centro.titulo}</span></span>
          </button>
        ))}
      </div>
      <dialog ref={dialogo} className={`conf-centro conf-${sel ? LUZ[sel.centro.veredicto] : "duda"}`} aria-labelledby="conf-nombre" onClose={() => setId(null)} onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
        {sel && <Interior key={sel.id} c={sel} cerrar={cerrar} />}
      </dialog>
    </>
  );
}

function Interior({ c, cerrar }: { c: PorConfirmar; cerrar: () => void }) {
  const { centro } = c, enviar = faltaPlantilla(centro), { cliente, bot } = centro.mensaje;
  return (
    <div className="conf-sala">
      <div className="conf-puertas" aria-hidden="true"><i /><i /></div>
      <header>
        <div><h2 id="conf-nombre">{c.nombre}</h2><p className="suave">Pedido {c.numero} · {c.ciudad ?? "sin ciudad"}</p></div>
        <button type="button" className="secundario" onClick={cerrar}>Cerrar</button>
      </header>
      <div className="conf-aviso"><span className="conf-baliza" aria-hidden="true" /><strong>{centro.titulo}</strong></div>

      <ol className="conf-red">
        {centro.pasos.map((p, i) => (
          <li key={p.id} className={`paso-${p.estado}`} style={{ ["--i" as string]: i }}>
            <span className="conf-nodo" aria-hidden="true">{LOGO[p.id] ? <img src={`/logos/${LOGO[p.id]}.png`} alt="" width={28} height={28} /> : <svg viewBox="0 0 24 24"><path d={ICONO[p.id]} /></svg>}</span>
            <div><h3>{p.titulo} <b>{PALABRA[p.estado]}</b></h3><p>{p.texto}</p>{p.fecha && <time dateTime={p.fecha}>{fecha(p.fecha)}</time>}</div>
          </li>
        ))}
      </ol>

      <section className="conf-chat" aria-label="Último mensaje en LucidBot">
        <h3>Último mensaje en LucidBot</h3>
        {cliente && <p className="conf-burbuja conf-suya">{cliente}<small>{centro.escribio ? `Cliente, ${fecha(centro.escribio)}` : "Cliente"}</small></p>}
        {bot && <p className="conf-burbuja">{bot}<small>{centro.enviado ? `LucidBot, ${fecha(centro.enviado)}` : "LucidBot"}</small></p>}
        {!cliente && !bot && (centro.enviado || centro.escribio
          ? <p className="suave">{centro.escribio ? <>Última vez que escribió el cliente: {fecha(centro.escribio)}<br /></> : <>El cliente no ha escrito.<br /></>}{centro.enviado && <>Último mensaje de LucidBot: {fecha(centro.enviado)}<br /></>}LucidBot no entregó el texto. Lo puedes leer en el chat.</p>
          : <p className="suave">No hay mensajes con este cliente.</p>)}
      </section>

      <footer>
        {enviar && <a className="boton" href={LUCIDSALES} target="_blank" rel="noopener noreferrer">Enviar plantilla en Lucid Sales<span aria-hidden="true"> ↗</span></a>}
        <a className={enviar ? "conf-enlace" : "boton"} href={c.chat ?? LUCIDBOT} target="_blank" rel="noopener noreferrer">{c.chat ? "Abrir el chat en LucidBot" : "Abrir LucidBot"}<span aria-hidden="true"> ↗</span></a>
      </footer>
    </div>
  );
}
