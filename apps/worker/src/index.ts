// Worker: latido y, si hay WORKER_DATABASE_URL, procesamiento de la cola (rol restringido, sin BYPASSRLS).
// Sin esa variable solo emite el latido de verificación de la Fase 02.
import { crearPool } from "./db.js";
import { manejadoresVerificacion } from "./handlers.js";
import { ciclo } from "./runner.js";
import { manejadoresSincronizacion } from "./sincronizacion.js";
import { manejadoresReglas } from "./reglas.js";
import { manejadoresMensajeria } from "./mensajeria.js";
import { manejadoresLogistica } from "./logistica.js";
import { manejadoresShopify } from "./shopify.js";
import { servidorLucidbot } from "./lucidbot.js";
import { manejadoresLucidbotSync } from "./lucidbot_sync.js";
import { manejadoresLucidbotEnvio } from "./lucidbot_envio.js";

const HEARTBEAT_MS = 30_000;
const CICLO_MS = 5_000;
const workerId = process.env.RAILWAY_REPLICA_ID ?? process.env.HOSTNAME ?? `worker-${process.pid}`;

function log(message: string, extra: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ at: new Date().toISOString(), service: "worker", message, ...extra }));
}

log("worker iniciado", { workerId, conCola: Boolean(process.env.WORKER_DATABASE_URL) });
const timer = setInterval(() => log("latido"), HEARTBEAT_MS);

const url = process.env.WORKER_DATABASE_URL;
const pool = url ? crearPool(url) : undefined;
const claveLucid = process.env.LUCIDBOT_WEBHOOK_SECRET, empresaLucid = process.env.LUCIDBOT_EMPRESA_ID;
const servidor = pool && claveLucid && empresaLucid ? servidorLucidbot(pool, empresaLucid, claveLucid, log) : undefined;
servidor?.listen(Number(process.env.PORT ?? 3000), () => log("receptor de lucidbot activo"));
let detenido = false;
let activo: Promise<void> = Promise.resolve();

if (pool) {
  const bucle = async () => {
    while (!detenido) {
      try {
        await ciclo(pool, { workerId, manejadores: { ...manejadoresVerificacion, ...manejadoresSincronizacion(pool), ...manejadoresReglas(pool), ...manejadoresMensajeria(pool), ...manejadoresShopify(pool), ...manejadoresLogistica(pool), ...manejadoresLucidbotSync(pool), ...manejadoresLucidbotEnvio(pool) }, log });
      } catch (e) {
        log("error en el ciclo", { error: String(e) });
      }
      await new Promise((r) => setTimeout(r, CICLO_MS));
    }
  };
  activo = bucle();
}

async function shutdown(signal: string): Promise<void> {
  log(`recibida la señal ${signal}, apagando`);
  detenido = true;
  clearInterval(timer);
  servidor?.close();
  await Promise.race([activo, new Promise((r) => setTimeout(r, 10_000))]);
  await pool?.end().catch(() => undefined);
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
