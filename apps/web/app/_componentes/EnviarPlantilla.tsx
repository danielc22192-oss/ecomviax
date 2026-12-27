"use client";
import { useActionState, useState } from "react";
import { enviarPlantilla } from "../mensajes/actions";

export interface FilaContacto { id: string; nombre: string; motivos: string; tiempos: string; fuera24h: boolean }
export interface Plantilla { id: string; nombre: string }

/** Plantilla → confirmación → envío. `sugerida` solo la deja elegida: siempre falta el clic de la persona. */
export function Envio({ c, plantillas, sugerida = "", titulo = "Enviar plantilla" }: { c: Pick<FilaContacto, "id" | "nombre" | "fuera24h">; plantillas: Plantilla[]; sugerida?: string; titulo?: string }) {
  const [flujo, setFlujo] = useState(sugerida);
  const [r, enviar, enviando] = useActionState(enviarPlantilla, null);
  const nombre = plantillas.find((p) => p.id === flujo)?.nombre;
  return (
    <details className="envio">
      <summary>{titulo}</summary>
      <form action={enviar} style={{ marginTop: ".6rem" }}>
        <input type="hidden" name="contacto" value={c.id} />
        <select name="flujo" aria-label={`Plantilla para ${c.nombre}`} value={flujo} onChange={(e) => setFlujo(e.target.value)} required>
          <option value="">Elige una plantilla…</option>
          {plantillas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
        {nombre && (
          <>
            <p>Vas a enviar <b>{nombre}</b> a <b>{c.nombre}</b>. Es un mensaje real y no se puede deshacer.</p>
            {c.fuera24h && <p className="suave">Este cliente no escribe hace más de 24 horas: WhatsApp solo entrega plantillas aprobadas por Meta, y Meta puede cobrarlas.</p>}
            <button type="submit" disabled={enviando}>{enviando ? "Enviando…" : "Sí, enviar ahora"}</button>
          </>
        )}
      </form>
      {r && <p role={r.ok ? "status" : "alert"} className={r.ok ? undefined : "error"}>{r.texto}</p>}
    </details>
  );
}

/** Tarjetas de contactos con buscador (en el navegador: ni nombres ni teléfonos pasan por la dirección web). */
export function ListaContactos({ filas, plantillas, max }: { filas: FilaContacto[]; plantillas: Plantilla[]; max: number }) {
  const [q, setQ] = useState("");
  const b = q.trim().toLowerCase(), vistas = b ? filas.filter((f) => f.nombre.toLowerCase().includes(b) || f.id.includes(b)) : filas;
  return (
    <>
      <input type="search" placeholder="Buscar por nombre o teléfono" aria-label="Buscar contacto" value={q} onChange={(e) => setQ(e.target.value)} />
      {vistas.slice(0, max).map((c) => (
        <div key={c.id} className="tarjeta">
          <strong>{c.nombre}</strong>{c.motivos && <span className="suave"> · {c.motivos}</span>}
          <p className="suave" style={{ margin: ".25rem 0 0" }}>{c.tiempos}</p>
          {plantillas.length > 0 && <Envio c={c} plantillas={plantillas} />}
        </div>
      ))}
      {!vistas.length && <p className="suave">Ningún contacto coincide.</p>}
      {vistas.length > max && <p className="suave">Se muestran los {max} más recientes. Usa el buscador para encontrar otro.</p>}
    </>
  );
}
