import type { ReactNode } from "react";
import "@fontsource-variable/bricolage-grotesque";
import "./globals.css";

export const metadata = { title: "ECOMVIAX" };
export const viewport = { themeColor: "#050608" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="es-CO"><body>{children}</body></html>;
}
