# Guia de deploy (preliminar — consolidado na etapa 15)
Nenhum deploy foi realizado. Não implantar em VPS real sem aprovação explícita.

## Artefatos atuais (etapa 01)
- Imagens: `infra/docker/api.Dockerfile` (API + worker + migrate, Python 3.14.10-slim-trixie, usuário 10001) e `infra/docker/web.Dockerfile` (Next standalone, Node 26.13.1-trixie-slim, usuário `node`).
- `compose.prod.yaml`: postgres 17.12 (sem portas, rede interna, limite 3 GB), `migrate` one-shot antes de api/worker, api/worker/web com limite 1 GB e logs rotacionados (10 MB × 5).
- Variáveis obrigatórias: `POSTGRES_*`, `VIRTUS_*_PASSWORD` (URL-safe, ≥16), `VIRTUS_API_IMAGE`, `VIRTUS_WEB_IMAGE`, `APP_BASE_URL`.
- Volume `documents` montado em `/data/documents` na API (documentos privados dos dossiês). Entra no backup junto com o banco; `/api/v1/saude/pronto` responde 503 se o volume não estiver gravável.

## Ordem prevista
1. Backup externo testado (etapa 15) antes de qualquer dado real.
2. Build das imagens com tag fixa (nunca `latest`); postgres por digest.
3. `migrate` executa uma única vez; depois api/worker; web atrás do proxy do Coolify.
4. Smoke test: `/api/v1/saude/vivo` e `/api/v1/saude/pronto`.
