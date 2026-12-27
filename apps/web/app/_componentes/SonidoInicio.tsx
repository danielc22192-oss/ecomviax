"use client";
import { useEffect } from "react";

/** Golpe de entrada, sintetizado (sin archivos): un barrido que sube, un impacto grave y un acorde brillante que se apaga (~2,5 s).
 *  Suena cada vez que se abre la app y cada vez que se vuelve a ella. Los navegadores solo dejan sonar audio tras un toque
 *  del usuario: se intenta al instante y, si el navegador lo bloquea, suena con el primer toque. */
function golpe(c: AudioContext) {
  const t = c.currentTime + 0.05, imp = t + 0.7;
  const master = c.createGain(); master.gain.value = 0.9; master.connect(c.destination);

  // Ruido para el barrido y el golpe.
  const largo = Math.floor(c.sampleRate * 2.5), buf = c.createBuffer(1, largo, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < largo; i++) d[i] = Math.random() * 2 - 1;
  const ruido = (inicio: number, dur: number, f0: number, f1: number, vol: number) => {
    const n = c.createBufferSource(); n.buffer = buf;
    const f = c.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 1.2; f.frequency.setValueAtTime(f0, inicio); f.frequency.exponentialRampToValueAtTime(f1, inicio + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, inicio); g.gain.exponentialRampToValueAtTime(vol, inicio + dur * 0.9); g.gain.exponentialRampToValueAtTime(0.0001, inicio + dur + 0.25);
    n.connect(f); f.connect(g); g.connect(master); n.start(inicio); n.stop(inicio + dur + 0.3);
  };
  ruido(t, 0.7, 200, 6000, 0.5);        // subida
  ruido(imp, 0.5, 4000, 300, 0.7);      // choque

  // Impacto grave: seno que cae de 140 a 38 Hz.
  const sub = c.createOscillator(); sub.type = "sine";
  sub.frequency.setValueAtTime(140, imp); sub.frequency.exponentialRampToValueAtTime(38, imp + 0.5);
  const gs = c.createGain(); gs.gain.setValueAtTime(1, imp); gs.gain.exponentialRampToValueAtTime(0.0001, imp + 1.6);
  sub.connect(gs); gs.connect(master); sub.start(imp); sub.stop(imp + 1.7);

  // Acorde de La mayor, claro y brillante.
  [220, 329.63, 440, 554.37, 659.25].forEach((fr, i) => {
    const o = c.createOscillator(); o.type = "triangle"; o.frequency.value = fr;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, imp); g.gain.exponentialRampToValueAtTime(0.16, imp + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, imp + 1.8 + i * 0.1);
    o.connect(g); g.connect(master); o.start(imp); o.stop(imp + 2.2);
  });
}

export function SonidoInicio() {
  useEffect(() => {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const c = new Ctx();
    let sonado = false, ultimo = 0;
    const sonar = () => {
      if (sonado || Date.now() - ultimo < 3000) return;
      void c.resume().then(() => { if (c.state !== "running" || sonado) return; sonado = true; ultimo = Date.now(); golpe(c); });
    };
    const alToque = () => { sonar(); if (sonado) quitar(); };
    const alVolver = () => { if (document.visibilityState === "visible") { sonado = false; sonar(); } };
    const quitar = () => { window.removeEventListener("pointerdown", alToque); window.removeEventListener("keydown", alToque); };
    sonar();   // al abrir: suena solo si el navegador lo permite
    window.addEventListener("pointerdown", alToque); window.addEventListener("keydown", alToque);
    document.addEventListener("visibilitychange", alVolver);
    return () => { quitar(); document.removeEventListener("visibilitychange", alVolver); void c.close(); };
  }, []);
  return null;
}
