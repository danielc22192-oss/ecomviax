export interface PuntoNexo { nivel: "rayo" | "espera" | "calma" }
export interface OpcionesNexo {
  puntos: PuntoNexo[]; carga: number; quieto: boolean;
  /** Dónde nace cada conexión, en píxeles del lienzo, y si está viva. */
  conexiones: () => { x: number; y: number; viva: boolean }[];
  /** Coloca cada retrato: posición en píxeles, profundidad de 0 (detrás) a 1 (delante). */
  alMover: (i: number, x: number, y: number, prof: number) => void;
  /** Centro y radio del núcleo, en píxeles. */
  alMedir: (x: number, y: number, r: number) => void;
  retratos: number; alPerder?: () => void;
}
export interface Nexo { recibir(conexion: number): void; latir(): void; detener(si: boolean): void; poner(p: PuntoNexo[], carga: number): void; parar(): void }
export function iniciarNexo(lienzo: HTMLCanvasElement, o: OpcionesNexo): Nexo | null;
