/** Mini-gráfica de línea para los cuadros del Inicio. Sin datos suficientes no dibuja nada. */
export function Spark({ datos, color }: { datos: number[]; color: string }) {
  if (datos.length < 2 || datos.every((v) => v === 0)) return <div className="spark" aria-hidden="true" />;
  const max = Math.max(...datos), min = Math.min(...datos), rango = max - min || 1;
  const pts = datos.map((v, i) => `${((i * 100) / (datos.length - 1)).toFixed(1)},${(28 - ((v - min) / rango) * 26 + 2).toFixed(1)}`);
  return (
    <svg className="spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      <polyline pathLength="1" points={pts.join(" ")} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
