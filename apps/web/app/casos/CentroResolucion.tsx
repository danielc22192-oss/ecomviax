"use client";
import { useEffect, useState, type ReactNode } from "react";
import { MOTIVOS_CAS, NOMBRE_MOTIVO } from "@ecomviax/core";
import { Seguimiento3D, type ItemMapa } from "./Seguimiento3D";
import { abrirCaso, crearCasoSeguimiento } from "./actions";

export type CasoFila = { id: string; estado: "abierto" | "en_gestion" | "resuelto" | "cerrado"; titulo: string; pedido: string | null; fecha: string };
export type Busqueda = { q: string; pedido: { id_externo: string; estado: string; guia: string | null; transportadora: string | null; ciudad: string | null; historial: { estado: string; fecha: string }[] } | null } | null;

type Etapa = "nuevos" | "revision" | "proceso" | "solucionados";
type Filtro = "todos" | "pendientes" | "proceso" | "solucionados";
const ETAPAS: { id: Etapa; nombre: string; x: number; y: number }[] = [
  { id: "nuevos", nombre: "Nuevos", x: 17, y: 42 },
  { id: "revision", nombre: "En revisión", x: 40, y: 37 },
  { id: "proceso", nombre: "En proceso", x: 63, y: 33 },
  { id: "solucionados", nombre: "Solucionados", x: 86, y: 29 },
];
const FILTROS: { id: Filtro; nombre: string; etapas: Etapa[] }[] = [
  { id: "todos", nombre: "Todos", etapas: ["nuevos", "revision", "proceso", "solucionados"] },
  { id: "pendientes", nombre: "Pendientes", etapas: ["nuevos", "revision"] },
  { id: "proceso", nombre: "En proceso", etapas: ["proceso"] },
  { id: "solucionados", nombre: "Solucionados", etapas: ["solucionados"] },
];
const ETAPA_CASO: Record<CasoFila["estado"], Etapa> = { abierto: "nuevos", en_gestion: "proceso", resuelto: "solucionados", cerrado: "solucionados" };

const ic = (d: ReactNode) => <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const ICONO = {
  nuevos: ic(<><path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /></>),
  revision: ic(<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>),
  proceso: ic(<><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" /></>),
  solucionados: ic(<><circle cx="12" cy="12" r="9" /><path d="m8 12.3 2.6 2.7L16 9.5" /></>),
  todos: ic(<><path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Z" /><path d="m3 12 9 4.5 9-4.5M3 16.5l9 4.5 9-4.5" /></>),
  pendientes: ic(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  mapa: ic(<><path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2V6ZM9 4v14M15 6v14" /></>),
  novedad: ic(<><path d="M5 5h14v10H9l-4 4V5Z" /><path d="M9 9h6M9 12h4" /></>),
  apoyo: ic(<><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="3" y="14" width="4" height="6" rx="1.5" /><rect x="17" y="14" width="4" height="6" rx="1.5" /><path d="M19 20c0 1.4-2 2-5 2" /></>),
  camion: ic(<><path d="M2 6h11v10H2zM13 9h4l3 3v4h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="16.5" cy="17.5" r="1.8" /></>),
  buscar: ic(<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>),
  mas: ic(<><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></>),
};
const INFO: Record<Filtro, (n: number, urgente?: string) => string> = {
  todos: (n) => (n === 1 ? "1 caso" : `${n} casos`),
  pendientes: (n, u) => (n === 0 ? "Al día" : u ? `${n} · urgente ${u}` : `${n} por atender`),
  proceso: (n) => (n === 0 ? "Ninguno" : n === 1 ? "1 en gestión" : `${n} en gestión`),
  solucionados: (n) => (n === 0 ? "Ninguno" : n === 1 ? "1 resuelto" : `${n} resueltos`),
};
const DESC: Record<Etapa, string> = {
  nuevos: "Casos recién abiertos que todavía nadie gestiona.",
  revision: "Pedidos demorados por la transportadora que aún no tienen caso. Toca uno para crearlo.",
  proceso: "Casos que ya se están gestionando con la transportadora.",
  solucionados: "Casos resueltos o cerrados. Es la meta.",
};
const HOJAS = { nuevo: { t: "Nuevo caso", tipo: "otro", ph: "¿Qué pasó con el pedido?", pre: "" }, novedad: { t: "Agregar novedad", tipo: "novedad", ph: "Describe la novedad", pre: "" }, apoyo: { t: "Solicitar apoyo", tipo: "otro", ph: "¿Qué apoyo necesitas?", pre: "Apoyo: " } } as const;
const TIPO: Record<ItemMapa["tipo"], string> = { indemnizacion: "Posible indemnización", devolucion: "Devolución", proveedor: "Proveedor sin confirmar", transportadora: "Transportadora" };

/** Centro de Resolución: carretera con las cuatro etapas, filtros, consulta rápida y lista. El mapa 3D queda como vista secundaria. */
export function CentroResolucion({ items, casos, busqueda, pedidos, notas }: { items: ItemMapa[]; casos: CasoFila[]; busqueda: Busqueda; pedidos: { id: string; label: string }[]; notas: ReactNode }) {
  const [filtro, setFiltro] = useState<Filtro>("todos"), [lista, setLista] = useState(false), [hoja, setHoja] = useState<"nuevo" | "novedad" | "apoyo" | null>(null), [sel, setSel] = useState<Etapa | null>(null), [mapa, setMapa] = useState(false), [abierto, setAbierto] = useState<string | null>(null);
  const [quieto, setQuieto] = useState(false);
  useEffect(() => { try { setQuieto(localStorage.getItem("ecomvia-movimiento") === "no"); } catch {} }, []);
  const cuenta: Record<Etapa, number> = { nuevos: 0, revision: items.length, proceso: 0, solucionados: 0 };
  for (const c of casos) cuenta[ETAPA_CASO[c.estado]]++;
  const visibles = FILTROS.find((f) => f.id === filtro)!.etapas;
  const total = (f: Filtro) => FILTROS.find((x) => x.id === f)!.etapas.reduce((s, e) => s + cuenta[e], 0);
  const elegir = (f: Filtro) => { setSel(null); if (f === filtro && lista) setLista(false); else { setFiltro(f); setLista(true); } };
  const elegirEtapa = (e: Etapa) => { setSel(e); setFiltro(e === "solucionados" ? "solucionados" : e === "proceso" ? "proceso" : "pendientes"); setLista(true); };

  return (
    <section className="cr" aria-label="Centro de Resolución">
      <div className={`cr-hero${quieto ? " quieto" : ""}`}>
        <div className="cr-cabecera">
          <div><h2>Centro de Resolución</h2><p>Gestiona y soluciona las novedades de tus pedidos</p></div>
          <span className="cr-pill">Operación activa</span>
        </div>
        <div className="cr-foto">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/seguimiento/carretera.jpg" alt="Camiones ECOMVIAX avanzando por una carretera de montaña hacia la meta" width={1672} height={941} />
          <span className="cr-brillo" aria-hidden="true" /><span className="cr-barrido" aria-hidden="true" />
          <svg className="cr-ruta" viewBox="0 0 1672 941" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d="M610 941 C760 790 900 650 1060 560 C1190 490 1330 450 1470 400 C1580 360 1660 320 1640 255 C1625 215 1560 235 1480 238" pathLength="100" /></svg>
          {ETAPAS.map((e, i) => (
            <button key={e.id} type="button" className={`cr-burbuja ${e.id}${sel === e.id ? " activa" : ""}`} style={{ left: `${e.x}%`, top: `${e.y}%`, animationDelay: `${0.9 + i * 0.35}s` }} onClick={() => elegirEtapa(e.id)} aria-pressed={sel === e.id} aria-label={`${e.nombre}: ${cuenta[e.id]}`}>
              {ICONO[e.id]}<span>{e.nombre}</span>{cuenta[e.id] > 0 && <b>{cuenta[e.id]}</b>}
            </button>
          ))}
          <button type="button" className="cr-vermapa" onClick={() => setMapa((m) => !m)} aria-pressed={mapa}>{ICONO.mapa}<span>{mapa ? "Ocultar mapa" : "Ver mapa"}</span></button>
        </div>
      </div>
      {sel && <p className="cr-etapa" key={sel}><b>{ETAPAS.find((e) => e.id === sel)!.nombre}.</b> {DESC[sel]}</p>}
      {mapa && <Seguimiento3D items={items} />}

      <div className="cr-filtros" role="tablist" aria-label="Filtrar casos">
        {FILTROS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={lista && filtro === f.id} className="cr-filtro" onClick={() => elegir(f.id)}>{ICONO[f.id === "proceso" ? "proceso" : f.id === "solucionados" ? "solucionados" : f.id === "pendientes" ? "pendientes" : "todos"]}<span>{f.nombre}</span><small>{INFO[f.id](total(f.id), items[0]?.etiqueta)}</small></button>
        ))}
      </div>

      <div className="cr-rapido">
        <span className="cr-rapido-ico">{ICONO.camion}</span>
        <div><h3>Seguimiento rápido</h3><p>Consulta el estado de un pedido</p></div>
        <form method="get" action="/casos"><input type="hidden" name="v" value="seguimiento" />
          <span className="cr-buscar">{ICONO.buscar}<input name="q" defaultValue={busqueda?.q ?? ""} placeholder="N° de pedido o guía" aria-label="Número de pedido o guía" maxLength={60} required /></span>
          <button type="submit" className="cr-ir">Consultar</button>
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
        <button type="button" onClick={() => setHoja("nuevo")}>{ICONO.mas}<span>Nuevo caso</span></button>
        <button type="button" onClick={() => setHoja("novedad")}>{ICONO.novedad}<span>Agregar novedad</span></button>
        <button type="button" onClick={() => setHoja("apoyo")}>{ICONO.apoyo}<span>Solicitar apoyo</span></button>
      </div>

      {hoja && (
        <div className="cr-hoja" role="dialog" aria-modal="true" aria-label={HOJAS[hoja].t} onClick={(e) => { if (e.target === e.currentTarget) setHoja(null); }}>
          <div className="cr-hoja-cuerpo"><button type="button" className="cr-cerrar" onClick={() => setHoja(null)} aria-label="Cerrar">×</button>
            <h3>{HOJAS[hoja].t}</h3>
            {pedidos.length ? (
              <form action={abrirCaso} className="formulario" key={hoja}>
                <input type="hidden" name="tipo" value={HOJAS[hoja].tipo} />
                <label>Pedido<select name="pedido">{pedidos.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
                <label>Descripción<input name="titulo" required minLength={3} maxLength={140} defaultValue={HOJAS[hoja].pre} placeholder={HOJAS[hoja].ph} /></label>
                <button type="submit">{HOJAS[hoja].t}</button>
                {hoja === "apoyo" && <p className="suave">Queda registrado como caso interno. Todavía no avisa a nadie: falta definir a quién se envía.</p>}
              </form>
            ) : <p className="suave">Primero activa la conexión simulada en <a href="/pedidos">Pedidos</a>.</p>}
          </div>
        </div>
      )}

      {lista && <div className="cr-lista">
        {visibles.includes("revision") && items.map((it) => (
          <article key={it.id} className="cr-fila">
            <button type="button" className="cr-fila-btn" onClick={() => setAbierto(abierto === it.id ? null : it.id)} aria-expanded={abierto === it.id}>
              <span className={`cr-punto${it.critico ? "" : " ambar"}`} /><span><strong>{it.pedido}</strong> <span className="suave">· {[it.ciudad, it.transportadora].filter(Boolean).join(" · ")}</span><br /><span className="suave">{TIPO[it.tipo]} · {it.etiqueta} detenido</span></span>
              <em>En revisión</em>
            </button>
            {abierto === it.id && (
              <form action={crearCasoSeguimiento} className="cr-detalle">
                <h4>{it.titulo}</h4>
                <p className="sg-aviso">Clasificación automática según el historial de Dropi: Dropi no indica de quién es la culpa. Solo se listan pedidos demorados; los que el destinatario se negó a recibir se excluyen.</p>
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
        {notas}
      </div>}
    </section>
  );
}
