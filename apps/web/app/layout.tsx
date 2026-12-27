import type { ReactNode } from "react";
import "@fontsource-variable/geist";
import "./globals.css";
import { Universo } from "./_componentes/Universo";

export const metadata = { title: "ECOMVIA · Orbital Intelligence" };
export const viewport = { themeColor: "#0b0f15" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="es-CO"><body><Universo />{children}</body></html>;
}
