export type PoseOrbi = "saluda" | "apunta" | "feliz";
export interface Orbi3d {
  /** Mueve el lienzo a este contenedor y dibuja en el acto. */
  montar(caja: HTMLElement): void;
  quitar(caja: HTMLElement): void;
  /** `mira`: hacia dónde ve, de -1 a 1 en cada eje (y hacia abajo). */
  estado(mira: [number, number], pose: PoseOrbi): void;
}
export function crearOrbi(alPerder?: () => void): Orbi3d | null;
