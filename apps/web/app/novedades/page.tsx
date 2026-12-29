import { crearClienteServidor } from "@/lib/supabase/server";
import { DEPARTAMENTOS } from "@/lib/colombia";
import { Menu } from "../_componentes/Menu";
import { AgenteNovedades } from "./AgenteNovedades";
import { armarNovedades } from "./armar";

export const dynamic = "force-dynamic";

const CAMPOS = "id, id_externo, estado_externo, transportadora, guia, cliente_nombre, cliente_ciudad, telefono_hash, huella_entrega, huella_devolucion, creado_externo, actualizado_externo, pedido_historial(estado_externo, ocurrido_en)";
const MAX = 300;

export default async function Novedades() {
  const supabase = await crearClienteServidor();
  const { data, error, count } = await supabase.from("pedidos").select(CAMPOS, { count: "exact" }).eq("estado", "novedad").order("creado_externo").order("id").limit(MAX);
  const pedidos = data ?? [];

  // Los demás pedidos del mismo comprador en esta tienda, unidos por la huella del teléfono (nunca el número).
  const hashes = [...new Set(pedidos.map((p) => p.telefono_hash).filter(Boolean))] as string[];
  const porCliente = new Map<string, { estado: string }[]>();
  let cuentasOk = true;
  for (let i = 0; i < hashes.length; i += 100) {
    const { data: ps, error: e } = await supabase.from("pedidos").select("telefono_hash, estado").in("telefono_hash", hashes.slice(i, i + 100)).limit(1000);
    if (e) cuentasOk = false;
    for (const p of ps ?? []) porCliente.set(p.telefono_hash, [...(porCliente.get(p.telefono_hash) ?? []), p]);
  }

  const novedades = armarNovedades(pedidos, cuentasOk ? porCliente : null);

  return (
    <div className="app">
      <Menu activo="novedades" />
      <main className="contenido nov-pagina">
        {error ? <><h1>Novedades</h1><p role="alert" className="error">No pude leer tus novedades. Recarga la página en un momento.</p></>
          : <AgenteNovedades novedades={novedades} total={count ?? novedades.length} porApi={Boolean(process.env.RASTREO_17TRACK_KEY)} pais={<g className="nov-pais">{DEPARTAMENTOS.map((d, i) => <path key={i} d={d} />)}</g>} />}
      </main>
    </div>
  );
}
