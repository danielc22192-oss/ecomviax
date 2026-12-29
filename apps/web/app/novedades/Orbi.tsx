/** Orbi, el agente de Novedades: un robot astronauta dibujado en SVG. `mira` mueve los ojos (de -1 a 1 en cada eje). */
export function Orbi({ mira = [0, 0], feliz = false }: { mira?: [number, number]; feliz?: boolean }) {
  return (
    <svg className={`orbi${feliz ? " orbi-feliz" : ""}`} viewBox="0 0 200 230" aria-hidden="true">
      <defs>
        <linearGradient id="orbi-casco" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fbfcff" /><stop offset=".55" stopColor="#c3cbe0" /><stop offset="1" stopColor="#6f7a99" /></linearGradient>
        <linearGradient id="orbi-visor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0d1326" /><stop offset="1" stopColor="#04060c" /></linearGradient>
        <radialGradient id="orbi-fuego" cx=".5" cy="0" r="1"><stop offset="0" stopColor="#dce7ff" /><stop offset=".4" stopColor="#5f8cff" /><stop offset="1" stopColor="#2f55c8" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse className="orbi-fuego" cx="100" cy="203" rx="13" ry="24" fill="url(#orbi-fuego)" />
      <g className="orbi-cuerpo">
        <path className="orbi-brazo orbi-brazo-i" d="M62 150 Q38 158 40 180" /><path className="orbi-brazo orbi-brazo-d" d="M138 150 Q164 146 166 124" />
        <path d="M66 138 h68 q6 0 6 7 v18 q0 32 -40 32 t-40 -32 v-18 q0 -7 6 -7z" fill="url(#orbi-casco)" />
        <circle cx="100" cy="163" r="9" fill="#0a0f1e" /><circle className="orbi-nucleo" cx="100" cy="163" r="5" />
        <path d="M100 30 V16" stroke="#8b95b3" strokeWidth="4" strokeLinecap="round" /><circle className="orbi-faro" cx="100" cy="12" r="6" />
        <rect x="26" y="70" width="14" height="36" rx="7" fill="#8b95b3" /><rect x="160" y="70" width="14" height="36" rx="7" fill="#8b95b3" />
        <rect x="34" y="28" width="132" height="112" rx="52" fill="url(#orbi-casco)" />
        <rect x="46" y="46" width="108" height="76" rx="36" fill="url(#orbi-visor)" stroke="#48547a" strokeWidth="1.5" />
        <g className="orbi-ojos" style={{ transform: `translate(${mira[0] * 13}px, ${mira[1] * 9}px)` }}>
          {feliz ? <><path d="M70 88 q9 -13 18 0" /><path d="M112 88 q9 -13 18 0" /></> : <><rect x="73" y="72" width="13" height="25" rx="6.5" /><rect x="114" y="72" width="13" height="25" rx="6.5" /></>}
        </g>
        <path d="M60 66 q8 -13 26 -14" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  );
}
