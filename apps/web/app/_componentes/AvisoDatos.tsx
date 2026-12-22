export function AvisoDatos({ modo }: { modo?: string | null }) {
  return modo === "real"
    ? <span className="aviso-simulado" style={{ borderColor: "var(--ok, #34d399)", color: "var(--ok, #34d399)" }}>Datos reales de Dropi</span>
    : <span className="aviso-simulado">Datos simulados</span>;
}
