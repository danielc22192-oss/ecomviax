export interface Universo { pausar(si: boolean): void; parar(): void }
export function iniciarUniverso(canvas: HTMLCanvasElement, opciones?: { alListo?: () => void; alRendirse?: () => void }): Universo | null;
