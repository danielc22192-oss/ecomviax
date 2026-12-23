// Periodo de los tableros en hora de Bogotá (UTC-5). Por defecto, el mes en curso.
const DIA = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const esFecha = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export function periodoDe(desdeQ?: string, hastaQ?: string, ahora = Date.now()) {
  const hoy = iso(ahora - 5 * 3600_000), inicioMes = hoy.slice(0, 8) + "01";
  let desde = esFecha(desdeQ) ? desdeQ! : inicioMes, hasta = esFecha(hastaQ) ? hastaQ! : hoy;
  if (desde > hasta) [desde, hasta] = [hasta, desde];
  return {
    hoy, desde, hasta, limiteSup: iso(Date.parse(hasta + "T00:00:00Z") + DIA), esMesActual: desde === inicioMes && hasta === hoy,
    presets: [{ t: "Hoy", d: hoy, h: hoy }, { t: "7 días", d: iso(Date.parse(hoy + "T00:00:00Z") - 6 * DIA), h: hoy }, { t: "Este mes", d: inicioMes, h: hoy }],
  };
}
