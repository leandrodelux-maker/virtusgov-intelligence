# syntax=docker/dockerfile:1
# Imagem única da API e do worker (comandos distintos). Contexto: raiz do repositório.

FROM python:3.14.10-slim-trixie AS build
ENV PIP_DISABLE_PIP_VERSION_CHECK=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/app/.venv
RUN pip install --no-cache-dir uv==0.13.8
WORKDIR /app
COPY apps/api/pyproject.toml apps/api/uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY apps/api/src ./src
COPY apps/api/migrations ./migrations
COPY apps/api/alembic.ini ./
RUN uv sync --locked --no-dev --no-editable

FROM python:3.14.10-slim-trixie AS runtime
# O pip da imagem base não é usado em execução (as dependências vivem em /app/.venv) e traz
# pacotes vendorizados com CVEs (urllib3, msgpack, pkg_resources) — removido (Trivy, 24/11/2026).
RUN python -m pip uninstall -y pip \
 && rm -rf /usr/local/bin/pip /usr/local/bin/pip3* /root/.cache \
 && groupadd --system --gid 10001 virtus \
 && useradd --system --uid 10001 --gid virtus --home-dir /app --shell /usr/sbin/nologin virtus
WORKDIR /app
COPY --from=build --chown=virtus:virtus /app/.venv /app/.venv
COPY --from=build --chown=virtus:virtus /app/migrations /app/migrations
COPY --from=build --chown=virtus:virtus /app/alembic.ini /app/alembic.ini
# Documentos privados dos dossiês: SEMPRE em volume (os compose montam /data/documents).
RUN mkdir -p /data/documents && chown virtus:virtus /data/documents && chmod 0750 /data/documents
ENV PATH="/app/.venv/bin:${PATH}" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    STORAGE_ROOT=/data/documents
USER virtus
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["python", "-c", "import sys,urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/v1/saude/vivo', timeout=3).status == 200 else 1)"]
CMD ["uvicorn", "--factory", "virtusgov.api.app:create_app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-server-header", "--proxy-headers", "--forwarded-allow-ips", "*"]
