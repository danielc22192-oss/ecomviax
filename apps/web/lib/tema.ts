export const CLAVE_TEMA = "ecomvia-tema";
export type NombreTema = "oscuro" | "claro";
export const COLOR_BARRA: Record<NombreTema, string> = { oscuro: "#050607", claro: "#f3f6fc" };

export function aplicarTema(t: NombreTema) {
  const raiz = document.documentElement;
  if (t === "claro") raiz.dataset.tema = "claro"; else delete raiz.dataset.tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", COLOR_BARRA[t]);
}

/** Va en el <head>, antes de pintar, para que quien eligió claro no vea un destello oscuro. */
export const GUION_TEMA = `try{if(localStorage.getItem("${CLAVE_TEMA}")==="claro"){document.documentElement.dataset.tema="claro";var m=document.querySelector('meta[name="theme-color"]');if(m)m.content="${COLOR_BARRA.claro}"}}catch(e){}`;
