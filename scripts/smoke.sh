#!/usr/bin/env bash
# Smoke test pós-deploy (somente leitura; nenhuma credencial; nenhum dado alterado).
# Uso: scripts/smoke.sh https://seu-dominio   (ou http://localhost:3000 em teste local)
# Sai com código != 0 se qualquer verificação falhar.
# `teste && ok ... || falha ...` é intencional: `ok` só ecoa e nunca falha.
# shellcheck disable=SC2015
set -uo pipefail

BASE="${1:?informe a URL base pública (o serviço web)}"
BASE="${BASE%/}"
falhas=0
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

ok() { echo "  OK    $1"; }
falha() { echo "  FALHA $1"; falhas=$((falhas + 1)); }

requisitar() { # metodo caminho [args extras do curl...]; grava cabeçalhos e corpo
  local metodo="$1" caminho="$2"
  shift 2
  curl -sS -o "$tmp/corpo" -D "$tmp/cab" -w '%{http_code}' -X "$metodo" "$@" "$BASE$caminho" \
    2>"$tmp/erro" || echo "000"
}
cabecalho() { tr -d '\r' < "$tmp/cab" | grep -i "^$1:" | head -1 | cut -d' ' -f2-; }

echo "Smoke test em $BASE"

[ "$(requisitar GET /api/v1/saude/vivo)" = "200" ] && grep -q '"ok"' "$tmp/corpo" \
  && ok "liveness /api/v1/saude/vivo" || falha "liveness /api/v1/saude/vivo"
[ -n "$(cabecalho x-request-id)" ] && ok "X-Request-Id presente" || falha "X-Request-Id ausente"

[ "$(requisitar GET /api/v1/saude/pronto)" = "200" ] \
  && ok "readiness (banco + armazenamento)" || falha "readiness /api/v1/saude/pronto"

codigo="$(requisitar GET /api/v1/sessao)"
if [ "$codigo" = "401" ] && [ "$(cabecalho content-type)" = "application/problem+json" ] \
   && ! grep -qiE 'traceback|exception|sqlalchemy|psycopg' "$tmp/corpo"; then
  ok "API protegida: 401 problem+json sem detalhes internos"
else
  falha "rota autenticada sem sessão retornou $codigo (esperado 401 problem+json limpo)"
fi

codigo="$(requisitar POST /api/v1/auth/login -H 'Origin: https://site-malicioso.example' \
  -H 'Content-Type: application/json' --data '{"email":"x@y.z","senha":"x"}')"
[ "$codigo" = "403" ] && grep -q 'origem_invalida' "$tmp/corpo" \
  && ok "origem cruzada bloqueada (403)" || falha "origem cruzada retornou $codigo"

codigo="$(requisitar GET /entrar)"
[ "$codigo" = "200" ] && ok "página de entrada (200)" || falha "página /entrar retornou $codigo"
for h in x-content-type-options x-frame-options referrer-policy content-security-policy; do
  [ -n "$(cabecalho "$h")" ] && ok "cabeçalho $h" || falha "cabeçalho $h ausente"
done
if [[ "$BASE" == https://* ]]; then
  [ -n "$(cabecalho strict-transport-security)" ] && ok "HSTS" || falha "HSTS ausente em HTTPS"
fi
[ -z "$(cabecalho x-powered-by)" ] && ok "sem X-Powered-By" || falha "X-Powered-By exposto"

if [ -n "${SMOKE_SLUG:-}" ]; then
  [ "$(requisitar GET "/api/v1/publico/$SMOKE_SLUG")" = "200" ] \
    && ok "portal público /$SMOKE_SLUG" || falha "portal público /$SMOKE_SLUG"
fi

if [ "$falhas" -eq 0 ]; then
  echo "SMOKE TEST APROVADO"
else
  echo "SMOKE TEST REPROVADO: $falhas falha(s)"
  exit 1
fi
