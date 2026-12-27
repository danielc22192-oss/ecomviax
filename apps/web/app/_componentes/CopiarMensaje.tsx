"use client";
import { useState } from "react";

export function CopiarMensaje({ texto, etiqueta }: { texto: string; etiqueta: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="secundario" onClick={async () => { try { await navigator.clipboard.writeText(texto); setOk(true); setTimeout(() => setOk(false), 2000); } catch { setOk(false); } }}>
      {ok ? "Copiado ✓" : etiqueta}
    </button>
  );
}
