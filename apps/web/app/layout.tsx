import type { ReactNode } from "react";
import "@fontsource-variable/geist";
import "./globals.css";

export const metadata = { title: "ECOMVIAX" };
export const viewport = { themeColor: "#0e1011" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="es-CO"><body>{children}</body></html>;
}
