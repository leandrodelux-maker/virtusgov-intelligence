# syntax=docker/dockerfile:1
# Banco de produção (P37): imagem oficial do PostgreSQL 17.12 fixada por digest, SEM o binário
# `gosu` (stdlib Go com CVEs, Trivy 24/11/2026) e já rodando como o usuário `postgres` (999).
# O entrypoint oficial só usa gosu quando inicia como root; como usuário postgres ele inicializa
# o cluster e roda os scripts de /docker-entrypoint-initdb.d diretamente. O volume de dados
# nomeado herda o dono (postgres) do diretório da imagem na primeira montagem.
FROM postgres:17.12-trixie@sha256:cdbfb3de010ef603c29f10a5dfc79e023f66ad662ec6fddcda7130afe5d65e7b
RUN rm -f /usr/local/bin/gosu
USER postgres
