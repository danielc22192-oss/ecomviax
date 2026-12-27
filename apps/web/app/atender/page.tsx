import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";
import { contactosPorHuella, DIAS_RESPUESTA, type Tarea } from "@/lib/atender";
import { nombreDe, nombrePlantilla, type Contacto } from "@/lib/lucidbot";
import { datosAtender } from "../_componentes/datosAtender";
import { Envio } from "../_componentes/EnviarPlantilla";
import { Menu } from "../_componentes/Menu";
import { todas } from "../_componentes/PanelLucidbot";

export const dynamic = "force-dynamic";

const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short" });
const DIA_MS = 86_400_000;
const TAREAS: Record<Tarea, { pestana: string; ayuda: string; vacio: string; plantilla: RegExp | null }> = {
  responder: { pestana: "Responder", ayuda: `Te escribieron en los últimos ${DIAS_RESPUESTA} días y no han recibido mensaje después.`, vacio: "Nadie está esperando respuesta.", plantilla: null },
  resolver: { pestana: "Resolver", ayuda: "La transportadora reportó una novedad. Escríbele al cliente para corregirla.", vacio: "No hay pedidos con novedad.", plantilla: /^mensaje novedad/i },
  avisar: { pestana: "Avisar", ayuda: "El pedido está en la oficina de la transportadora. Avísale al cliente para que lo recoja.", vacio: "No hay pedidos por recoger en oficina.", plantilla: /^mensaje oficina 1/i },
};

export default async function Atender({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams;
  const tarea: Tarea = t === "resolver" || t === "avisar" ? t : "responder";
  const supabase = await crearClienteServidor();
  const [d, { data: flujos }, contactos] = await Promise.all([
    datosAtender(),
    supabase.from("lucidbot_catalogo").select("id_externo, nombre").eq("enviable", true).order("nombre"),
    tarea === "responder" ? Promise.resolve([]) : todas<Pick<Contacto, "id_externo" | "nombre" | "ultima_interaccion">>((a, b) =>
      supabase.from("lucidbot_contactos").select("id_externo, nombre, ultima_interaccion").order("id_externo").range(a, b)),
  ]);
  const plantillas = (flujos ?? []).map((f) => ({ id: f.id_externo as string, nombre: nombrePlantilla(f.nombre as string) }));
  const info = TAREAS[tarea], sugerida = info.plantilla ? plantillas.find((p) => info.plantilla!.test(p.nombre))?.id : undefined;
  const porHuella = contactosPorHuella(contactos), ahora = new Date().getTime();
  const envio = (c: Pick<Contacto, "id_externo" | "nombre" | "ultima_interaccion">) => plantillas.length > 0 && (
    <Envio titulo={info.pestana} sugerida={sugerida} plantillas={plantillas}
      c={{ id: c.id_externo, nombre: nombreDe(c), fuera24h: !c.ultima_interaccion || ahora - Date.parse(c.ultima_interaccion) > DIA_MS }} />
  );

  return (
    <div className="app">
      <Menu activo="inicio" />
      <main className="contenido">
        <div className="cabecera"><h1>Para atender hoy</h1></div>
        <nav className="pestanas" aria-label="Tareas">
          {(Object.keys(TAREAS) as Tarea[]).map((k) => <Link key={k} href={`/atender?t=${k}`} aria-current={k === tarea ? "page" : undefined}>{TAREAS[k].pestana} ({d[k].length})</Link>)}
        </nav>
        <p className="suave">{info.ayuda}</p>
        {d[tarea].length === 0 && <section className="tarjeta"><p>{info.vacio}</p></section>}
        {tarea === "responder" ? d.responder.map((c) => (
          <section key={c.id_externo} className="tarjeta">
            <strong>{nombreDe(c)}</strong>
            <p className="suave" style={{ margin: ".2rem 0 0" }}>Escribió el {fecha(c.ultima_interaccion!)}</p>
            {envio(c)}
          </section>
        )) : d[tarea].map((p) => {
          const c = p.telefono_hash ? porHuella.get(p.telefono_hash) : undefined;
          return (
            <section key={p.id} className="tarjeta">
              <strong>{p.cliente_nombre || `Pedido ${p.id_externo}`}</strong> <span className="suave">· {p.estado_externo?.toLowerCase()}</span>
              <p className="suave" style={{ margin: ".2rem 0 0" }}>{["Pedido " + p.id_externo, p.transportadora, p.cliente_ciudad, p.guia && `guía ${p.guia}`].filter(Boolean).join(" · ")}</p>
              {c ? envio(c) : <p className="suave" style={{ marginTop: ".6rem" }}>Este cliente no está en LucidBot, así que no se le puede escribir desde aquí.</p>}
            </section>
          );
        })}
      </main>
    </div>
  );
}
