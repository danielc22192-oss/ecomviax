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
