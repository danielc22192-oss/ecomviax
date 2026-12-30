export interface CamionSeguimiento { ciudad: string; etiqueta: string; critico: boolean; xy: [number, number] | null; transportadora?: string | null }
export interface Seguimiento3D { elegir(i: number): void; saltar(): void; pausar(si: boolean): void; parar(): void }
export function iniciarSeguimiento(
  canvas: HTMLCanvasElement,
  contenedor: HTMLElement,
  opciones: { camiones: CamionSeguimiento[]; intro: boolean; alElegir: (i: number) => void; alMapa: () => void; alRendirse: () => void },
): Seguimiento3D | null;
