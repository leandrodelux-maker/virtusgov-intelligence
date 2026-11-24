# Roadmap — VirtusGov Intelligence
Data: 24/11/2026 (etapa 00). Sem estimativas de prazo: a duração de cada etapa é medida depois da execução. A ordem e as dependências espelham README.md, STATUS.md e a seção "Pré-requisitos" de cada prompt.

## Dependências
| Etapa | Depende de |
|---|---|
| 01 | 00 |
| 02 | 01 |
| 03 | 02 |
| 04 | 03 |
| 05 | 04 |
| 06 | 05 |
| 07 | 04, 06 |
| 08 | 03, 05 |
| 09 | 04 |
| 10 | 03 |
| 11 | 03, 06 |
| 12 | 06 |
| 13 | 02, 03 |
| 14 | 02, 05 |
| 15 | 00–06 (MVP); módulos 07–14 entram quando concluídos |
**MVP:** 00–06 + 15 em staging, piloto Moiporá. **Incrementos:** 07–14, cada um com nova passagem pela etapa 15 (deploy).

## Etapas e critérios de aceite
Os critérios gerais valem para toda etapa: lint, typecheck, testes, build e migrações executados de verdade e registrados; STATUS.md atualizado; nenhum segredo versionado; nenhuma dependência Supabase.

| # | Entrega | Critérios de aceite específicos | Revisão |
|---|---|---|---|
| 00 | ADR, roadmap, contratos, versões | ADR 0001, `docs/roadmap.md`, `docs/contratos/0001`, evidência datada das versões; STATUS atualizado | — |
| 01 | Monorepo (pnpm + uv), Dockerfiles, compose dev com `postgres:17.12-trixie`, papéis, migração inicial, fila básica, OpenAPI → cliente TS, CI | `docker compose up` saudável; `/saude/pronto` OK; `alembic upgrade head` em banco vazio; papel runtime sem DDL/BYPASSRLS verificado por teste; lint/test/build verdes; porta 5432 não exposta no compose de produção | — |
| 02 | Organizações, memberships, convites, login/logout, sessões hash, Argon2id, recuperação SMTP, CSRF, rate limit, MFA admin, auditoria, RLS FORCE | testes A/B de tenants (incl. acesso direto por ID → 404), sessão expirada/revogada, CSRF ausente → 403, vazamento de contexto entre conexões do pool, admin sem cadastro público | Codex |
| 03 | Catálogo de fontes, municípios IBGE, beneficiários, `source_records` versionados, fila com lease/SKIP LOCKED, checkpoints, dead letter, central de integrações | contrato IBGE registrado em `docs/integrations/ibge.md`; testes de paginação, 429/Retry-After, 401 sem retry, timeout, concorrência de dois workers, reinício, idempotência, alteração retroativa | — |
| 04 | Adaptador CGU (chave nova), emendas, documentos, vínculos N:N, API paginada | contrato CGU registrado; fixture Moiporá retorna R$ 227.282,00 como **pagamento**, nunca saldo; testes de dedupe entre fases, nulos, agregação, links oficiais, status real de sync | Codex |
| 05 | Shell, sidebar, busca, filtros em URL, visão geral, radar, detalhe com timeline | Playwright 1440/768/360, teclado, contraste AA, CSV seguro, proveniência e freshness visíveis, estados vazio/loading/erro, nenhum indicador sem dado | Gemini |
| 06 | Upload privado, versionamento, hash, dossiês, plano, elegibilidade, lançamentos, conciliação, relatório | testes de acesso cruzado, path traversal, MIME inválido, versão, Decimal; caso piloto exibe "plano ausente" e despesa "condicionada"/"não verificada" | Codex + Gemini |
| 07 | Transferências e convênios (CGU, Transferegov) | contratos por modalidade documentados; dedupe sem fusão indevida; testes de datas e valores | — |
| 08 | PNCP e preços | testes de unidade incompatível, amostra pequena, duplicidade, ausentes, exportação reproduzível com metodologia | Gemini |
| 09 | CEIS/CNEP/CEPIM | homônimos, CNPJ inválido, sanção vencida, API indisponível; ausência ≠ certidão negativa | Codex |
| 10 | SICONFI e IBGE fiscal | unidade, ano, republicação, denominador ausente, cobertura; fórmulas documentadas | — |
| 11 | Goiás, FNS, InvestSUS | arquivos malformados, duplicidade, origem; conectores não verificados ficam **desativados** | — |
| 12 | Assistente IA documental | combustível × emenda 71100002 sem plano não gera autorização; documento malicioso; citação inexistente; acesso cruzado | Codex |
| 13 | Alertas e relatórios | retry sem envio duplicado, opt-out, timezone, falha de entrega, usuário sem acesso | — |
| 14 | SaaS e portal público | privilégios, limites, mudança de plano, publicação sem vazamento de documento privado | Gemini |
| 15 | Produção Coolify, backup/restore, runbooks | restauração comprovada em ambiente descartável, smoke test, checklist de segurança, logs redigidos, rollback documentado; deploy real só com aprovação | Codex |

## Portões
- **Antes da etapa 01:** repositório git inicializado e etapa 00 commitada (pendência P1).
- **Antes de qualquer integração real (04+):** nova chave CGU emitida e guardada fora do Git (P2).
- **Antes de produção:** MFA admin ativo, revisão de segurança (Codex), backup externo e restauração testados, política de privacidade e encarregado definidos (P6).

## Skills e ferramentas do ambiente por etapa
Disponíveis para uso, não obrigatórias. Usar conforme a necessidade de cada etapa:
| Etapa | Skill / ferramenta |
|---|---|
| 01–03 | `supabase-postgres-best-practices` (boas práticas de PostgreSQL genérico, schema, RLS e índices; **apenas** o conteúdo de Postgres, sem adotar Supabase); `test-driven-development` |
| 02, 06, 12, 15 | `security-review`; `requesting-code-review` antes da revisão Codex |
| 05, 08, 14 | `ui-ux-pro-max`, `shadcn`, `web-design-guidelines`, `dataviz` (gráficos), `playwright-cli` / `webapp-testing` |
| 03–11 | WebSearch/Firecrawl para validar documentação oficial vigente das fontes (sem raspagem que contorne restrições) |
| 13 | `pdf` / `docx` para relatórios exportáveis, se o formato for exigido |
| 14 | `auditoria-transparencia-pntp` como referência de critérios ATRICON/PNTP para o portal público |
| todas | `verification-before-completion` antes de declarar etapa concluída |

O MCP "Transparência Moiporá" existe no ambiente, mas não é fonte oficial federal. Pode servir para conferência manual registrada, nunca como dado de produção.
