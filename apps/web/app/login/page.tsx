import { iniciarSesion } from "./actions";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main style={{ fontFamily: "system-ui", maxWidth: 360, margin: "4rem auto", padding: "0 1rem" }}>
      <h1>ECOMVIAX</h1>
      <p>Inicia sesión para entrar al panel.</p>
      <form action={iniciarSesion} style={{ display: "grid", gap: "0.75rem" }}>
        <label>Correo<input name="email" type="email" required autoComplete="email" style={{ display: "block", width: "100%" }} /></label>
        <label>Contraseña<input name="password" type="password" required autoComplete="current-password" style={{ display: "block", width: "100%" }} /></label>
        <button type="submit">Entrar</button>
      </form>
      {error && <p role="alert" style={{ color: "#b00020" }}>Correo o contraseña incorrectos.</p>}
    </main>
  );
}
