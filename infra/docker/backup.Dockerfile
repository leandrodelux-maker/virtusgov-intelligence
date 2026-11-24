# syntax=docker/dockerfile:1
# Imagem do job de backup: cliente PostgreSQL 17 (mesmo digest do banco) + gnupg para a
# criptografia. Executada sob demanda (perfil "ops" do compose de produção).
FROM postgres:17.12-trixie@sha256:cdbfb3de010ef603c29f10a5dfc79e023f66ad662ec6fddcda7130afe5d65e7b
# gosu (troca de usuário do entrypoint oficial) não é usado aqui — o entrypoint é backup.sh — e
# o binário da imagem base carrega CVEs da stdlib Go: removido (Trivy, 24/11/2026).
RUN apt-get update \
 && apt-get install -y --no-install-recommends gnupg \
 && rm -rf /var/lib/apt/lists/* /usr/local/bin/gosu
COPY scripts/backup.sh scripts/restore.sh /opt/virtus/
ENTRYPOINT ["bash", "/opt/virtus/backup.sh"]
