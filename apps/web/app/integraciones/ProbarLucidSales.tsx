"use client";
import { useActionState } from "react";
import { probarConexion } from "./lucidsales/actions";

export function ProbarLucidSales() {
  const [r, probar, espera] = useActionState(probarConexion, null);
  return <form action={probar}><button type="submit" disabled={espera}>{espera ? "Probando…" : "Probar conexión"}</button>{r && <p role={r.ok ? "status" : "alert"} className={r.ok ? undefined : "error"}>{r.texto}</p>}</form>;
}
