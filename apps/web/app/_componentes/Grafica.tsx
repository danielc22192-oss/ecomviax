/** Línea suave con relleno para los cuadros del Inicio. Un punto por día; sin datos suficientes no dibuja nada. */
export function Grafica({ id, datos, color, texto }: { id: string; datos: number[]; color: string; texto: string }) {
  if (datos.length < 2 || datos.every((v) => v === 0)) return <div className="graf" />;
  const max = Math.max(...datos), x = (i: number) => (i * 300) / (datos.length - 1), y = (v: number) => 64 - (v / max) * 56;
  const linea = datos.map((v, i) => {
    if (!i) return `M0 ${y(v).toFixed(1)}`;
    const m = ((x(i - 1) + x(i)) / 2).toFixed(1);
    return `C${m} ${y(datos[i - 1]!).toFixed(1)} ${m} ${y(v).toFixed(1)} ${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
  }).join(" ");
  return (
    <svg className="graf" viewBox="0 0 300 70" preserveAspectRatio="none" role="img" aria-label={texto}>
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".35" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={`${linea} L300 70 L0 70Z`} fill={`url(#${id})`} />
      <path d={linea} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
