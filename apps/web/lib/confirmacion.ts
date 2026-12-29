// Centro de confirmación: qué pasó con cada cliente por confirmar. Reglas fijas sobre datos leídos de LucidBot y Dropi; nada se estima.
export type EstadoPaso = "ok" | "falta" | "falla" | "duda";
export interface Paso { id: "plantilla" | "respuesta" | "confirmado" | "lucidsales" | "dropi"; titulo: string; estado: EstadoPaso; texto: string; fecha: string | null }
export interface ContactoConf { nombre: string; etiquetas: string[]; ultimo_enviado: string | null; ultima_interaccion: string | null; textos: Record<string, string> | null }
export interface OportunidadConf { pipeline: string; etapa: string; creada_en: string | null; actualizada_en: string | null }
export interface EnvioConf { flujo: string; creado_en: string }
export type Veredicto = "confirmado" | "rechazado" | "falla" | "sin_plantilla" | "sin_respuesta" | "respondio" | "sin_datos";
export interface Centro { veredicto: Veredicto; titulo: string; pasos: Paso[]; mensaje: { cliente: string | null; bot: string | null }; enviado: string | null; escribio: string | null }

const TITULOS: Record<Veredicto, string> = {
  confirmado: "Confirmó el pedido", rechazado: "No está interesado", falla: "Algo falló", sin_plantilla: "No se le ha enviado la plantilla",
  sin_respuesta: "No ha respondido", respondio: "Respondió, falta confirmar", sin_datos: "No aparece en LucidBot",
};
const CLIENTE = ["Agrupar mensajes", "Agrupar_mensajes_LucidSales", "Agrupar_mensajes", "Backup Agrupar Mensajes"], BOT = ["Respuesta Texto", "Respuesta"];
const VENTANA_MS = 15 * 86_400_000;   // una oportunidad más vieja que esto es de otra compra del mismo cliente
const igual = (a: string, b: string) => a.trim().toLowerCase() === b.toLowerCase();
const ms = (v: string | null) => (v ? Date.parse(v) : 0);

/** La oportunidad más reciente de ese pipeline que corresponde a este pedido. */
const deEste = (ops: OportunidadConf[], pipeline: string, pedidoCreado: string) =>
  ops.filter((o) => igual(o.pipeline, pipeline) && ms(o.creada_en ?? o.actualizada_en) >= Date.parse(pedidoCreado) - VENTANA_MS).sort((a, b) => ms(b.actualizada_en) - ms(a.actualizada_en))[0];

export function centro(p: { id_externo: string; estado_externo: string | null; creado_externo: string }, c: ContactoConf | null, ops: OportunidadConf[], envios: EnvioConf[]): Centro {
  const tag = (t: string) => Boolean(c?.etiquetas.some((e) => igual(e, t)));
  const conf = deEste(ops, "Confirmación Landing", p.creado_externo), sube = deEste(ops, "Pedidos - Landing", p.creado_externo);
  const envio = envios.filter((e) => Date.parse(e.creado_en) >= Date.parse(p.creado_externo) - VENTANA_MS).sort((a, b) => ms(b.creado_en) - ms(a.creado_en))[0];
  const paso = (id: Paso["id"], titulo: string, estado: EstadoPaso, texto: string, fecha: string | null = null): Paso => ({ id, titulo, estado, texto, fecha });

  const falloPlantilla = tag("Fallo mensaje de confirmacion landing");
  const plantilla = !c && !conf ? paso("plantilla", "Plantilla", "duda", "Este cliente no aparece en LucidBot, así que no consta ningún mensaje.")
    : envio ? paso("plantilla", "Plantilla", "ok", `Se envió «${envio.flujo.replace(/\s*-\s*LucidSales$/i, "")}» desde ECOMVIAX.`, envio.creado_en)
    : conf ? paso("plantilla", "Plantilla", "ok", /segundo/i.test(conf.etapa) ? "LucidBot envió el segundo mensaje de confirmación." : "LucidBot envió el primer mensaje de confirmación.", /segundo/i.test(conf.etapa) ? conf.actualizada_en : conf.creada_en)
    : falloPlantilla ? paso("plantilla", "Plantilla", "falla", "LucidBot marcó un fallo al enviar el mensaje de confirmación.")
    : tag("Bienvenida Enviada") ? paso("plantilla", "Plantilla", "ok", "LucidBot envió el mensaje de bienvenida. No consta uno de confirmación.")
    : paso("plantilla", "Plantilla", "falta", "No consta ninguna plantilla enviada.");

  const confirmo = Boolean(conf && igual(conf.etapa, "Confirmado")), noQuiere = tag("Cliente no interesado");
  const desde = ms(conf?.creada_en ?? envio?.creado_en ?? p.creado_externo);
  const respondio = Boolean(c?.ultima_interaccion && ms(c.ultima_interaccion) > desde);
  const respuesta = confirmo || respondio ? paso("respuesta", "Respuesta", "ok", "El cliente escribió o tocó un botón en LucidBot.", respondio ? c!.ultima_interaccion : null)
    : paso("respuesta", "Respuesta", c ? "falta" : "duda", c ? "No ha respondido después del mensaje." : "Sin datos en LucidBot.");
  const confirmado = confirmo ? paso("confirmado", "Confirmación", "ok", "LucidBot lo tiene como confirmado.", conf!.actualizada_en)
    : noQuiere ? paso("confirmado", "Confirmación", "falla", "LucidBot lo marcó como no interesado.")
    : paso("confirmado", "Confirmación", c ? "falta" : "duda", c ? "LucidBot todavía no lo tiene como confirmado." : "Sin datos en LucidBot.");

  // La etapa del CRM manda; las etiquetas pueden ser de una compra anterior.
  const subio = sube ? /^subido/i.test(sube.etapa) : tag("Pedido subido LucidSales"), falloSubir = sube ? /^error/i.test(sube.etapa) : tag("Fallo al subir pedido LucidSales");
  const lucidsales = subio ? paso("lucidsales", "Lucid Sales", "ok", "El pedido se subió a Lucid Sales.", sube?.actualizada_en ?? null)
    : falloSubir ? paso("lucidsales", "Lucid Sales", "falla", c?.textos?.Error_lucidsales ? `Falló al subir: ${c.textos.Error_lucidsales}` : "Falló al subir a Lucid Sales.", sube?.actualizada_en ?? null)
    : paso("lucidsales", "Lucid Sales", c ? "falta" : "duda", c ? "No consta que se subiera a Lucid Sales." : "Sin datos en LucidBot.");
  const dropi = paso("dropi", "Dropi", "ok", `${subio ? "Llegó a Dropi" : "Está en Dropi, pero no consta que pasara por Lucid Sales"}. Pedido ${p.id_externo}, ${(p.estado_externo ?? "sin estado").toLowerCase()}.`, p.creado_externo);

  const veredicto: Veredicto = confirmo ? "confirmado" : noQuiere ? "rechazado" : plantilla.estado === "duda" ? "sin_datos" : plantilla.estado === "falla" || lucidsales.estado === "falla" ? "falla"
    : plantilla.estado === "falta" ? "sin_plantilla" : respondio ? "respondio" : "sin_respuesta";
  const primero = (ks: string[]) => ks.map((k) => c?.textos?.[k]).find(Boolean) ?? null;
  return { veredicto, titulo: TITULOS[veredicto], pasos: [plantilla, respuesta, confirmado, lucidsales, dropi], mensaje: { cliente: primero(CLIENTE), bot: primero(BOT) },
    enviado: c?.ultimo_enviado ?? null, escribio: c?.ultima_interaccion ?? null };
}

/** Se ofrece ir a enviar la plantilla solo si no consta que salió. */
export const faltaPlantilla = (c: Centro) => c.pasos[0]!.estado !== "ok";
