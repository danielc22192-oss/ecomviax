import type { ReactNode } from "react";
import "@fontsource-variable/geist";
import "./globals.css";
import { COLOR_BARRA, GUION_TEMA } from "@/lib/tema";
import { Universo } from "./_componentes/Universo";

export const metadata = { title: "ECOMVIAX · Orbital Intelligence" };
export const viewport = { themeColor: COLOR_BARRA.oscuro };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="es-CO" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: GUION_TEMA }} /></head><body><Universo />{children}</body></html>;
}
