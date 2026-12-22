#!/usr/bin/env bash
# Uso: DATABASE_URL=postgres://... supabase/tests/run.sh
# Aplica el stub de auth, las migraciones en orden y las pruebas; falla si alguna prueba sale FALLA o hay error.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${DATABASE_URL:?falta DATABASE_URL (superusuario de una base vacía y desechable)}"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f tests/stub_auth.sql
for f in migrations/*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$f"; done
salida=$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -tA -F ' | ' -f tests/aislamiento.sql | grep -E '\| (OK|FALLA) \|' || true)
echo "$salida"
total=$(echo "$salida" | grep -c . || true)
if echo "$salida" | grep -q 'FALLA' || [ "$total" -lt 39 ]; then echo "PRUEBAS FALLIDAS ($total resultados)"; exit 1; fi
echo "Todas las pruebas correctas ($total)"
