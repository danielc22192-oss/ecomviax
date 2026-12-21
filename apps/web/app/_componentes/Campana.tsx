import Link from "next/link";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Campana de notificaciones: vibra mientras haya alertas abiertas. Los datos salen de la sesión del usuario (RLS). */
export async function Campana() {
  const supabase = await crearClienteServidor();
  const { count } = await supabase.from("alertas").select("id", { count: "exact", head: true }).eq("estado", "abierta");
  const { data: ultimas } = await supabase.from("alertas").select("id, mensaje, severidad, creada_en").eq("estado", "abierta").order("creada_en", { ascending: false }).limit(5);
  const n = count ?? 0;
  return (
    <details className="campana">
      <summary aria-label={n ? `${n} alertas abiertas` : "Sin alertas"} className={n ? "campana-activa" : undefined}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 10-12 0c0 7-3 8-3 8h18s-3-1-3-8M13.7 20a2 2 0 01-3.4 0" /></svg>
        {n > 0 && <b className="campana-n">{n > 99 ? "99+" : n}</b>}
      </summary>
      <div className="campana-panel">
        <strong>Notificaciones</strong>
        {ultimas?.length ? (
          <ul>{ultimas.map((a) => <li key={a.id}>{a.mensaje}</li>)}</ul>
        ) : <p className="suave">Todo en orden. No hay alertas abiertas.</p>}
        <Link href="/alertas">Ver todas las alertas</Link>
      </div>
    </details>
  );
}
