// Proveedor de mensajería. SOLO simulado en esta fase: ningún mensaje sale a un cliente real.
export interface MensajeSaliente { canal: "whatsapp" | "messenger"; texto: string; referencia: string }
export interface ProveedorMensajes {
  readonly modo: "simulado" | "real";
  enviar(m: MensajeSaliente): Promise<{ idExterno: string }>;
}

export function crearMensajeriaSimulada(): ProveedorMensajes & { enviados: MensajeSaliente[] } {
  const enviados: MensajeSaliente[] = [];
  return {
    modo: "simulado",
    enviados,
    async enviar(m) {
      enviados.push(m);
      return { idExterno: `SIM-MSG-${enviados.length}` };
    },
  };
}

export function crearMensajeriaReal(): ProveedorMensajes {
  return {
    modo: "real",
    async enviar() { throw new Error("Envío real no autorizado ni implementado: faltan credenciales y autorización expresa del propietario"); },
  };
}
