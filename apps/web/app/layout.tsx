import type { ReactNode } from "react";
import "@fontsource-variable/dm-sans";
import "./globals.css";

export const metadata = { title: "ECOMVIAX" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-CO" data-tema="claro" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("tema-horizon");document.documentElement.dataset.tema=t==="claro"||t==="oscuro"?t:innerWidth>820?"claro":"oscuro"}catch(e){}` }} /></head>
      <body>{children}</body>
    </html>
  );
}
