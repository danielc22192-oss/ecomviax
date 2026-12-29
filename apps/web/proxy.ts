import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "./lib/supabase/env";

// Refresca la sesión y manda a /login a quien no haya iniciado sesión.
export async function proxy(request: NextRequest) {
  let respuesta = NextResponse.next({ request });
  const { url, key } = supabaseEnv();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (lista) => {
        lista.forEach(({ name, value }) => request.cookies.set(name, value));
        respuesta = NextResponse.next({ request });
        lista.forEach(({ name, value, options }) => respuesta.cookies.set(name, value, options));
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const ruta = request.nextUrl.pathname;
  const enLogin = ruta.startsWith("/login") || ruta.startsWith("/registro");
  if (ruta.startsWith("/auth/")) return respuesta;
  if (!data?.claims && !enLogin) return NextResponse.redirect(new URL("/login", request.url));
  if (data?.claims && enLogin) return NextResponse.redirect(new URL("/", request.url));
  return respuesta;
}

export const config = { matcher: ["/((?!api/health|transportadoras|logos/|_next/static|_next/image|favicon.ico).*)"] };
