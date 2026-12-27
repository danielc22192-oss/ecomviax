import type { ReactNode } from "react";
import "@fontsource-variable/ibm-plex-sans";
import "./globals.css";

export const metadata = { title: "ECOMVIAX" };
export const viewport = { themeColor: "#071226" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="es-CO"><body>{children}</body></html>;
}
