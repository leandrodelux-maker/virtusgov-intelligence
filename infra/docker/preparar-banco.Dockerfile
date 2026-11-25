# syntax=docker/dockerfile:1
# Job que prepara um PostgreSQL 17 JÁ EXISTENTE (compose.coolify.yaml). Usa só o cliente `psql`
# da imagem oficial, a mesma fixada em postgres.Dockerfile; NENHUM servidor de banco roda aqui.
FROM postgres:17.12-trixie@sha256:cdbfb3de010ef603c29f10a5dfc79e023f66ad662ec6fddcda7130afe5d65e7b
# A pasta é criada antes: um COPY --chmod criaria a pasta-mãe com o modo do arquivo (sem "x").
RUN rm -f /usr/local/bin/gosu && install -d -m 0755 /opt/virtus
COPY --chmod=0444 infra/postgres/roles.sql /opt/virtus/roles.sql
COPY --chmod=0555 infra/postgres/preparar-banco-existente.sh /opt/virtus/preparar-banco.sh
USER postgres
ENTRYPOINT ["/bin/sh", "/opt/virtus/preparar-banco.sh"]
