"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";

export async function registrarse(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  if (password.length < 10 || password !== String(formData.get("confirmacion") ?? "")) redirect("/registro?error=clave");
  const origen = (await headers()).get("origin") ?? "";
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.auth.signUp({
    email: String(formData.get("email") ?? ""),
    password,
    options: { emailRedirectTo: `${origen}/auth/callback` },
  });
  if (error) redirect("/registro?error=registro");
  // Con confirmación de correo activa no hay sesión todavía; sin ella, se entra directo.
  redirect(data.session ? "/" : "/login?aviso=1");
}
