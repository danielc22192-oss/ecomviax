// Registro de manejadores por tipo de trabajo. Fase 04: solo manejadores de verificación, sin lógica de negocio.
export interface Trabajo {
  company_id: string;
  id: string;
  tipo: string;
  payload: Record<string, unknown>;
  intentos: number;
}
export type Manejador = (t: Trabajo) => Promise<void>;

/** Un manejador de acción lanza esto cuando no puede saber si el efecto externo ocurrió (nunca se reintenta solo). */
export class ResultadoDesconocido extends Error {}

export const manejadoresVerificacion: Record<string, Manejador> = {
  "verificacion.eco": async () => undefined,
  "verificacion.falla": async () => {
    throw new Error("falla de prueba");
  },
};
