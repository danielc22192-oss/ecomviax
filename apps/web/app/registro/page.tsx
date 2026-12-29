import Link from "next/link";
import { Tema } from "../_componentes/Tema";
import { registrarse } from "./actions";

const MENSAJES: Record<string, string> = {
  clave: "La contraseña debe tener al menos 10 caracteres y coincidir en ambos campos.",
  registro: "No se pudo crear la cuenta. Revisa el correo o intenta más tarde.",
};

export default async function Registro({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="centrado">
      <Tema suelto />
      <h1>Crear cuenta en ECOMVIAX</h1>
      <form action={registrarse} className="formulario">
        <label>Correo<input name="email" type="email" required autoComplete="email" /></label>
        <label>Contraseña (mínimo 10 caracteres)<input name="password" type="password" required minLength={10} autoComplete="new-password" /></label>
        <label>Repite la contraseña<input name="confirmacion" type="password" required minLength={10} autoComplete="new-password" /></label>
        <button type="submit">Registrarme</button>
      </form>
      {error && <p role="alert" className="error">{MENSAJES[error] ?? MENSAJES.registro}</p>}
      <p>¿Ya tienes cuenta? <Link href="/login">Inicia sesión</Link></p>
    </main>
  );
}
