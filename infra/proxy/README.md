# Proxy reverso
Com o **Coolify**, o proxy (Traefik ou Caddy) e o TLS são gerenciados por ele, e o domínio vai para o serviço `web` na porta 3000 (`SERVICE_URL_WEB_3000`). Verifique no recurso:
- **Tamanho de requisição:** o corpo precisa aceitar pelo menos **25 MB**, porque o limite de upload da API é 20 MB.
- **Timeout de leitura:** de pelo menos **120 s**, porque perguntas à IA podem demorar.
- **Cabeçalhos repassados:** `X-Forwarded-For` e `X-Forwarded-Proto`. A API confia neles só porque fica na rede interna, sem porta publicada.
- **Segurança na borda:** HSTS na borda e redirecionamento de HTTP para HTTPS. A `web` também envia HSTS e CSP.

Para um ambiente **sem Coolify** (por exemplo, um staging numa VM), use `Caddyfile.exemplo`. O Caddy emite e renova o certificado TLS automaticamente.
