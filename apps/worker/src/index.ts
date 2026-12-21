// Worker mínimo de la Fase 02: solo demuestra que un proceso permanente
// arranca, emite un latido y se apaga limpiamente. No procesa trabajos todavía.
const HEARTBEAT_MS = 30_000;

function log(message: string): void {
  console.log(JSON.stringify({ at: new Date().toISOString(), service: "worker", message }));
}

log("worker iniciado");
const timer = setInterval(() => log("latido"), HEARTBEAT_MS);

function shutdown(signal: string): void {
  log(`recibida la señal ${signal}, apagando`);
  clearInterval(timer);
  process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
