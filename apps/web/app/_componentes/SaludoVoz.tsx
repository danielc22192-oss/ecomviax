"use client";
import { useEffect, useRef, useState } from "react";

const CLAVE = "ecomvia-voz";

/** Saludo hablado con la voz del navegador (gratis). Los navegadores bloquean el audio automático:
 *  suena con el primer toque en la página o con el botón de la bocina. Se puede silenciar y queda guardado. */
export function SaludoVoz({ texto }: { texto: string }) {
  const [activa, setActiva] = useState(false);
  const [soporta, setSoporta] = useState(false);
  const dicho = useRef(false);

  const hablar = (t: string) => {
    const s = window.speechSynthesis; s.cancel();
    const u = new SpeechSynthesisUtterance(t); u.lang = "es-CO";
    const v = s.getVoices().find((x) => x.lang.toLowerCase().startsWith("es"));
    if (v) u.voice = v;
    s.speak(u);
  };

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    setSoporta(true);
    const on = localStorage.getItem(CLAVE) !== "no"; setActiva(on);
    if (!on || sessionStorage.getItem(CLAVE)) { dicho.current = true; return; }
    const primero = () => { if (dicho.current) return; dicho.current = true; sessionStorage.setItem(CLAVE, "1"); hablar(texto); };
    window.addEventListener("pointerdown", primero, { once: true });
    window.addEventListener("keydown", primero, { once: true });
    return () => { window.removeEventListener("pointerdown", primero); window.removeEventListener("keydown", primero); window.speechSynthesis.cancel(); };
  }, [texto]);

  if (!soporta) return null;
  const alternar = () => {
    dicho.current = true;
    if (activa) { localStorage.setItem(CLAVE, "no"); setActiva(false); window.speechSynthesis.cancel(); }
    else { localStorage.setItem(CLAVE, "si"); setActiva(true); hablar(texto); }
  };
  return (
    <button type="button" className="boton gris" onClick={alternar} aria-pressed={activa} title={activa ? "Silenciar el saludo por voz" : "Escuchar el saludo por voz"}>
      {activa ? "🔊 Voz activada" : "🔇 Voz silenciada"}
    </button>
  );
}
