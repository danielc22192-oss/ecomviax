import type { ReactNode } from "react";
import "./globals.css";

export const metadata = { title: "ECOMVIAX" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-CO">
      <body>{children}</body>
    </html>
  );
}
