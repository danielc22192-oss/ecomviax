"use client";
import { useEffect, useRef, useState } from "react";

const CLAVE = "ecomvia-sonido";

/** Sonido espacial corto al entrar (sintetizado, sin archivos): un barrido grave que sube y un acorde suave que se apaga.
 *  Los navegadores bloquean el audio automático: suena con el primer toque, una vez por sesión. Se puede silenciar. */
function tocar() {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  const c = new Ctx(), t = c.currentTime, sal = c.createGain();
  sal.gain.setValueAtTime(0.0001, t); sal.gain.exponentialRampToValueAtTime(0.18, t + 0.6); sal.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
  const filtro = c.createBiquadFilter(); filtro.type = "lowpass"; filtro.frequency.setValueAtTime(300, t); filtro.frequency.exponentialRampToValueAtTime(3200, t + 1.8);
  filtro.connect(sal); sal.connect(c.destination);
  const barrido = c.createOscillator(); barrido.type = "sawtooth";
  barrido.frequency.setValueAtTime(55, t); barrido.frequency.exponentialRampToValueAtTime(220, t + 1.8); barrido.connect(filtro); barrido.start(t); barrido.stop(t + 3.3);
  [440, 659.25, 880].forEach((f, i) => { const o = c.createOscillator(); o.type = "sine"; o.frequency.value = f; o.detune.value = i * 4;
    const g = c.createGain(); g.gain.value = 0.35; o.connect(g); g.connect(sal); o.start(t + 0.9); o.stop(t + 3.3); });
  setTimeout(() => void c.close(), 3800);
}

export function SonidoInicio() {
  const [activo, setActivo] = useState(true);
  const hecho = useRef(false);

  useEffect(() => {
    const on = localStorage.getItem(CLAVE) !== "no"; setActivo(on);
    if (!on || sessionStorage.getItem(CLAVE)) { hecho.current = true; return; }
    const primero = () => { if (hecho.current) return; hecho.current = true; sessionStorage.setItem(CLAVE, "1"); tocar(); };
    window.addEventListener("pointerdown", primero, { once: true });
    window.addEventListener("keydown", primero, { once: true });
    return () => { window.removeEventListener("pointerdown", primero); window.removeEventListener("keydown", primero); };
  }, []);

  const alternar = () => {
    hecho.current = true;
    const on = !activo; setActivo(on); localStorage.setItem(CLAVE, on ? "si" : "no");
    if (on) tocar();
  };
  return (
    <button type="button" className="boton gris" onClick={alternar} aria-pressed={activo} title={activo ? "Silenciar el sonido de inicio" : "Activar el sonido de inicio"}>
      {activo ? "🔊 Sonido" : "🔇 Sonido"}
    </button>
  );
}
