import Link from "next/link";
import { Tema } from "../_componentes/Tema";
import { iniciarSesion } from "./actions";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; aviso?: string }> }) {
  const { error, aviso } = await searchParams;
  return (
    <main className="centrado">
      <Tema suelto />
      <h1>Bienvenido a ECOMVIAX</h1>
      <p className="suave">Inicia sesión para entrar al panel.</p>
      <form action={iniciarSesion} className="formulario">
        <label>Correo<input name="email" type="email" required autoComplete="email" /></label>
        <label>Contraseña<input name="password" type="password" required autoComplete="current-password" /></label>
        <button type="submit">Entrar</button>
      </form>
      {error && <p role="alert" className="error">Correo o contraseña incorrectos.</p>}
      {aviso && <p role="status">Revisa tu correo para confirmar la cuenta y luego inicia sesión.</p>}
      <p>¿No tienes cuenta? <Link href="/registro">Regístrate</Link></p>
    </main>
  );
}
