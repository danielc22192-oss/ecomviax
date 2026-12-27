import type { ReactNode } from "react";
import "@fontsource-variable/geist";
import "./globals.css";
import { Universo } from "./_componentes/Universo";
import { SonidoInicio } from "./_componentes/SonidoInicio";

export const metadata = { title: "ECOMVIAX · Orbital Intelligence" };
export const viewport = { themeColor: "#050607" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="es-CO"><body><Universo /><SonidoInicio />{children}</body></html>;
}
