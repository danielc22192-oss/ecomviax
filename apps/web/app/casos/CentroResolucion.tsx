"use client";
import { useEffect, useState } from "react";
import { MOTIVOS_CAS, NOMBRE_MOTIVO } from "@ecomviax/core";
import { Seguimiento3D, type ItemMapa } from "./Seguimiento3D";
import { crearCasoSeguimiento } from "./actions";

export type CasoFila = { id: string; estado: "abierto" | "en_gestion" | "resuelto" | "cerrado"; titulo: string; pedido: string | null; fecha: string };
export type Busqueda = { q: string; pedido: { id_externo: string; estado: string; guia: string | null; transportadora: string | null; ciudad: string | null; historial: { estado: string; fecha: string }[] } | null } | null;

type Etapa = "nuevos" | "revision" | "proceso" | "solucionados";
type Filtro = "todos" | "pendientes" | "proceso" | "solucionados";
const ETAPAS: { id: Etapa; nombre: string; x: number; y: number }[] = [
  { id: "nuevos", nombre: "Nuevos", x: 21, y: 40 },
  { id: "revision", nombre: "En revisión", x: 52, y: 35 },
  { id: "proceso", nombre: "En proceso", x: 70, y: 31 },
  { id: "solucionados", nombre: "Solucionados", x: 89, y: 23 },
];
const FILTROS: { id: Filtro; nombre: string; etapas: Etapa[] }[] = [
  { id: "todos", nombre: "Todos", etapas: ["nuevos", "revision", "proceso", "solucionados"] },
  { id: "pendientes", nombre: "Pendientes", etapas: ["nuevos", "revision"] },
  { id: "proceso", nombre: "En proceso", etapas: ["proceso"] },
  { id: "solucionados", nombre: "Solucionados", etapas: ["solucionados"] },
];
const ETAPA_CASO: Record<CasoFila["estado"], Etapa> = { abierto: "nuevos", en_gestion: "proceso", resuelto: "solucionados", cerrado: "solucionados" };
const TIPO: Record<ItemMapa["tipo"], string> = { indemnizacion: "Posible indemnización", devolucion: "Devolución", proveedor: "Proveedor sin confirmar", transportadora: "Transportadora" };

/** Centro de Resolución: carretera con las cuatro etapas, filtros, consulta rápida y lista. El mapa 3D queda como vista secundaria. */
export function CentroResolucion({ items, casos, busqueda }: { items: ItemMapa[]; casos: CasoFila[]; busqueda: Busqueda }) {
  const [filtro, setFiltro] = useState<Filtro>("todos"), [abierto, setAbierto] = useState<string | null>(null), [mapa, setMapa] = useState(false);
  const [quieto, setQuieto] = useState(false);
  useEffect(() => { try { setQuieto(localStorage.getItem("ecomvia-movimiento") === "no"); } catch {} }, []);
  const cuenta: Record<Etapa, number> = { nuevos: 0, revision: items.length, proceso: 0, solucionados: 0 };
  for (const c of casos) cuenta[ETAPA_CASO[c.estado]]++;
  const visibles = FILTROS.find((f) => f.id === filtro)!.etapas;
  const total = (f: Filtro) => FILTROS.find((x) => x.id === f)!.etapas.reduce((s, e) => s + cuenta[e], 0);
  const elegirEtapa = (e: Etapa) => setFiltro(e === "solucionados" ? "solucionados" : e === "proceso" ? "proceso" : "pendientes");
  const nuevoCaso = () => { const d = document.getElementById("sg-mas") as HTMLDetailsElement | null; if (d) { d.open = true; d.scrollIntoView({ behavior: "smooth", block: "start" }); } };

  return (
    <section className="cr" aria-label="Centro de Resolución">
      <div className="cr-cabecera"><h2>Centro de Resolución</h2><span className="cr-pill">Operación activa</span></div>
      <div className={`cr-hero${quieto ? " quieto" : ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/seguimiento/carretera.jpg" alt="Camiones ECOMVIAX avanzando por una carretera de montaña hacia la meta" width={1672} height={941} />
        <span className="cr-brillo" aria-hidden="true" />
        {ETAPAS.map((e, i) => (
          <button key={e.id} type="button" className={`cr-burbuja${visibles.includes(e.id) && filtro !== "todos" ? " activa" : ""}`} style={{ left: `${e.x}%`, top: `${e.y}%`, animationDelay: `${0.9 + i * 0.35}s` }} onClick={() => elegirEtapa(e.id)} aria-label={`${e.nombre}: ${cuenta[e.id]}`}>
            <b>{cuenta[e.id]}</b><span>{e.nombre}</span>
          </button>
        ))}
      </div>

      <div className="cr-filtros" role="tablist" aria-label="Filtrar casos">
        {FILTROS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filtro === f.id} className="cr-filtro" onClick={() => setFiltro(f.id)}><b>{total(f.id)}</b><span>{f.nombre}</span></button>
        ))}
      </div>

      <div className="cr-rapido">
        <h3>Seguimiento rápido</h3>
        <p className="suave">Consulta el estado de un pedido</p>
        <form method="get" action="/casos"><input type="hidden" name="v" value="seguimiento" />
          <input name="q" defaultValue={busqueda?.q ?? ""} placeholder="Ingresa N° de pedido o guía" aria-label="Número de pedido o guía" maxLength={60} required />
          <button type="submit">Buscar</button>
        </form>
        {busqueda && (busqueda.pedido ? (
          <div className="cr-resultado">
            <strong>{busqueda.pedido.id_externo}</strong> · {busqueda.pedido.estado.replace("_", " ")}
            <p className="suave">{[busqueda.pedido.transportadora, busqueda.pedido.ciudad, busqueda.pedido.guia ? `guía ${busqueda.pedido.guia}` : "sin guía"].filter(Boolean).join(" · ")}</p>
            {busqueda.pedido.historial.length > 0 && <ul>{busqueda.pedido.historial.map((h, i) => <li key={i}><span className="suave">{h.fecha}</span> {h.estado}</li>)}</ul>}
          </div>
        ) : <p className="cr-resultado suave">No encontré ningún pedido con «{busqueda.q}».</p>)}
      </div>

      <div className="cr-acciones">
        <button type="button" onClick={nuevoCaso}>Nuevo caso</button>
        <button type="button" className="secundario" onClick={() => setMapa((m) => !m)} aria-expanded={mapa}>{mapa ? "Ocultar mapa" : "Ver mapa"}</button>
      </div>

      {mapa && <Seguimiento3D items={items} />}

      <div className="cr-lista">
        {visibles.includes("revision") && items.map((it) => (
          <article key={it.id} className="cr-fila">
            <button type="button" className="cr-fila-btn" onClick={() => setAbierto(abierto === it.id ? null : it.id)} aria-expanded={abierto === it.id}>
              <span className={`cr-punto${it.critico ? "" : " ambar"}`} /><span><strong>{it.pedido}</strong> <span className="suave">· {[it.ciudad, it.transportadora].filter(Boolean).join(" · ")}</span><br /><span className="suave">{TIPO[it.tipo]} · {it.etiqueta} detenido</span></span>
              <em>En revisión</em>
            </button>
            {abierto === it.id && (
              <form action={crearCasoSeguimiento} className="cr-detalle">
                <h4>{it.titulo}</h4>
                <h5>Qué pasa</h5><p>{it.queOcurre}</p>
                <h5>Qué hacer</h5><p>{it.queHacer}</p>
                {it.posibleCausa && <p className="sg-aviso"><b>Posible causa</b> (deducida del historial; Dropi no informa el motivo): {it.posibleCausa}</p>}
                {(it.tipo === "indemnizacion" || it.tipo === "devolucion") && <p className="sg-aviso">Ninguna indemnización está garantizada: la decide la transportadora.</p>}
                <fieldset className="sg-motivos"><legend>Mensaje para el CAS de Dropi</legend>
                  {MOTIVOS_CAS.map((m) => <label key={m}><input type="radio" name="motivo" value={m} defaultChecked={m === it.motivoCas} /> {NOMBRE_MOTIVO[m]}</label>)}
                </fieldset>
                <input type="hidden" name="pedido" value={it.id} />
                <button type="submit">Crear caso y preparar mensaje</button>
                <p className="suave sg-nota">Luego copias el mensaje y lo pegas en el CAS de Dropi (Dropi no permite abrirlo desde aquí).</p>
              </form>
            )}
          </article>
        ))}
        {casos.filter((c) => visibles.includes(ETAPA_CASO[c.estado])).map((c) => (
          <article key={c.id} className="cr-fila"><div className="cr-fila-btn estatica">
            <span className={`cr-punto ${c.estado === "resuelto" || c.estado === "cerrado" ? "ok" : c.estado === "en_gestion" ? "ambar" : ""}`} />
            <span><strong>{c.titulo}</strong><br /><span className="suave">{[c.pedido, c.fecha].filter(Boolean).join(" · ")}</span></span>
            <em>{{ abierto: "Nuevo", en_gestion: "En proceso", resuelto: "Solucionado", cerrado: "Solucionado" }[c.estado]}</em>
          </div></article>
        ))}
        {total(filtro) === 0 && <p className="suave">Nada por aquí. Todo fluye.</p>}
      </div>
    </section>
  );
}
