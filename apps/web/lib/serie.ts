/** Series diarias para las mini-gráficas del Inicio. Los días se cuentan en hora de Bogotá (UTC-5). */
const DIA = 86_400_000;

export const diaBogota = (iso: string): string => new Date(Date.parse(iso) - 5 * 3600_000).toISOString().slice(0, 10);

/** Cuenta cuántas fechas caen en cada cubo entre `desde` y `hasta` (YYYY-MM-DD, inclusive). Máximo `maxCubos` cubos. */
export function serieDiaria(fechas: string[], desde: string, hasta: string, maxCubos = 31): number[] {
  const ini = Date.parse(`${desde}T00:00:00Z`), dias = Math.max(1, Math.round((Date.parse(`${hasta}T00:00:00Z`) - ini) / DIA) + 1);
  const n = Math.min(dias, maxCubos), cubos = new Array<number>(n).fill(0);
  for (const f of fechas) {
    const d = Math.round((Date.parse(`${diaBogota(f)}T00:00:00Z`) - ini) / DIA);
    if (d < 0 || d >= dias) continue;
    const i = Math.min(n - 1, Math.floor((d * n) / dias));
    cubos[i] = (cubos[i] ?? 0) + 1;
  }
  return cubos;
}

/** Diferencia porcentual contra el periodo anterior; null si no hay con qué comparar. */
export function variacion(actual: number, anterior: number): number | null {
  if (!anterior) return null;
  return Math.round(((actual - anterior) / anterior) * 1000) / 10;
}

/** Periodo anterior de la misma duración, justo antes de `desde`. */
export function periodoAnterior(desde: string, hasta: string): { desde: string; limiteSup: string } {
  const ini = Date.parse(`${desde}T00:00:00Z`), dias = Math.round((Date.parse(`${hasta}T00:00:00Z`) - ini) / DIA) + 1;
  return { desde: new Date(ini - dias * DIA).toISOString().slice(0, 10), limiteSup: desde };
}

/** Suma `valor` por día entre `desde` y `hasta` (YYYY-MM-DD, inclusive). */
export function sumaDiaria(items: { fecha: string; valor: number }[], desde: string, hasta: string): number[] {
  const porDia = new Map<string, number>(), serie: number[] = [];
  for (const { fecha, valor } of items) { const d = diaBogota(fecha); porDia.set(d, (porDia.get(d) ?? 0) + valor); }
  for (let t = Date.parse(`${desde}T00:00:00Z`); t <= Date.parse(`${hasta}T00:00:00Z`); t += DIA) serie.push(porDia.get(new Date(t).toISOString().slice(0, 10)) ?? 0);
  return serie;
}
