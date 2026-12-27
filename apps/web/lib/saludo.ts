/** Nombre para saludar, tomado del correo ("ana.perez@…" → "Ana"). Si no es claro que sea un nombre, null. */
export function nombreDeCorreo(correo?: string | null): string | null {
  const n = /^([a-zñáéíóú]{3,})[._-][^@]*@/i.exec(correo ?? "")?.[1];
  return n ? n[0]!.toUpperCase() + n.slice(1).toLowerCase() : null;
}
