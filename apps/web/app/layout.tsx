import type { ReactNode } from "react";
import "@fontsource-variable/orbitron";
import "@fontsource-variable/space-grotesk";
import "./globals.css";

export const metadata = { title: "ECOMVIAX" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-CO" data-tema="oscuro" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("tema");if(t==="claro"||t==="oscuro")document.documentElement.dataset.tema=t}catch(e){}` }} /></head>
      <body>{children}</body>
    </html>
  );
}
