# Relatório final de desenvolvimento — VirtusGov Intelligence
**Data:** 24/11/2026 · **Escopo:** etapas 00 a 15 do kit · **Branch:** `etapa-15` (histórico linear; sem remote)

> **Situação:** o projeto **NÃO está operacional em produção**. Os módulos estão implementados e testados localmente com PostgreSQL 17.12 real, e as integrações IBGE, PNCP e SICONFI foram validadas com as fontes reais. Antes de qualquer uso real, faltam os itens bloqueantes da seção 12: chave CGU nova, publicação em staging no Coolify, revisões independentes, LGPD e remote com CI. Nenhum deploy foi feito.

## 1. Resumo executivo
O VirtusGov Intelligence é uma plataforma SaaS multi-organização para inteligência sobre recursos públicos. O piloto é o Fundo Municipal de Saúde de Moiporá-GO.

- **Etapas 00–14:** concluídas com backend, persistência, permissões (RLS), API e telas.
- **Etapa 15 (operação):** concluída no escopo local. A restauração de backup foi comprovada em ambiente descartável.

| Verificação | Resultado |
|---|---|
| Testes Python em PostgreSQL 17.12 real | **297 aprovados**; 3 pulados por desenho (testes externos opcionais) |
| Playwright E2E contra API e banco reais, build de produção com CSP | **409 testes: 347 aprovados, 62 pulados por desenho, 0 falhas** |
| Smoke test | Aprovado |
| Ensaio de backup e restauração | **Íntegro:** 63 tabelas, 15.039 linhas, documentos com SHA-256 conferido e RLS idêntica |

Princípios aplicados em todo o produto:
- nenhum dado fictício misturado com dado real;
- ausência de dado ≠ zero;
- pagamento federal ≠ saldo;
- a IA nunca autoriza despesa;
- documentos privados nunca são publicados.

## 2. Arquitetura implementada
- **Serviços:**
  - `web`: Next.js 16.4 + React 19.3 + TypeScript 6.0 + Tailwind 4.3, componentes no estilo shadcn/ui, TanStack, ECharts;
  - `api`: FastAPI, SQLAlchemy 2.1, Psycopg 3.3, Python 3.14;
  - `worker`: mesma imagem da API; fila e agendador no PostgreSQL;
  - `postgres`: 17.12, fixado por digest.

  Não há Supabase, Redis, MinIO nem Elasticsearch.
- **Dados:**
  - os schemas `public_data` (público compartilhado), `workspace`/`core` (privados, com **RLS FORCE**), `ingestion` e `audit` (somente inclusão);
  - cinco papéis de banco:
    - `owner`, dono dos objetos;
    - `migrator`;
    - `runtime`, sem BYPASSRLS e sem ser dono;
    - `ingestion`, sem acesso a `workspace`;
    - `backup`;
  - contexto de organização definido por transação, sempre pelo servidor;
  - 15 migrações Alembic.
- **Segurança:**
  - Argon2id;
  - sessões opacas com hash;
  - CSRF e guarda de origem;
  - MFA obrigatório para administradores;
  - limitação de tentativas;
  - funções SECURITY DEFINER com `search_path` fixo;
  - limites de plano aplicados por trigger.
- **Contrato:** OpenAPI versionado gera o cliente TypeScript (`packages/contracts`); os erros seguem a RFC 9457 em PT-BR; dinheiro trafega como string decimal (NUMERIC/Decimal).
- **Referências:** ADR em `docs/adr/0001-arquitetura.md` e decisões em `docs/DECISOES-ARQUITETURA.md`.

## 3. Módulos implementados
| Módulo | Etapa | Backend | Tela | Observação |
|---|---|---|---|---|
| Autenticação, organizações, membros, convites, auditoria | 02 | ✅ | ✅ | MFA TOTP |
| Central de integrações e municípios | 03/05 | ✅ | ✅ | IBGE real |
| Radar de emendas | 04/05 | ✅ | ✅ | CGU inativa até chave nova (P2) |
| Visão geral | 05 | ✅ | ✅ | |
| Dossiês (documentos, plano, elegibilidade, execução, relatório) | 06 | ✅ | ✅ | |
| Convênios | 07 | ✅ | ✅ | Transferegov não verificado |
| Compras e preços | 08 | ✅ | ✅ | PNCP real |
| Fornecedores e sanções | 09 | ✅ | ✅ | CGU real pendente (P2) |
| Inteligência fiscal | 10 | ✅ | ✅ | SICONFI real |
| Importações oficiais (Goiás, saúde) | 11 | ✅ | ✅ | Revisão humana |
| Assistente IA documental | 12 | ✅ | ✅ | Modo extrativo; provedor real não validado (P25) |
| Alertas e relatórios | 13 | ✅ | ✅ | SMTP real (P20) e WAHA (P19) pendentes |
| Administração SaaS, conta, publicações, portal público, onboarding | 14 | ✅ | ✅ | |
| Operação (backup, monitoramento, CI/CD) | 15 | ✅ | `/administracao` (métricas) | Publicação pendente |
| Transferências e Planos de trabalho (itens de menu) | — | — | "Em breve" | Transferências: Transferegov sem API verificada. Planos: já cobertos dentro do dossiê |

## 4. Funcionalidades operacionais (validadas localmente com banco real)
- **Acesso:** login, MFA, convites, troca de organização e isolamento entre organizações, com testes A/B de RLS.
- **Dados oficiais:**
  - sincronizações reais pela fila (IBGE, PNCP, SICONFI);
  - ingestão versionada por hash;
  - registro de execuções.
- **Dossiês:**
  - upload real com versionamento e SHA-256;
  - matriz de elegibilidade com evidência;
  - relatório com ressalvas;
  - indexação textual.
- **Análises:** pesquisa de preços com outliers justificados; RREO com per capita e denominador do ano; sanções por CNPJ.
- **Alertas:** eventos verificáveis, entrega com retry sem duplicar, opt-out por link, resumos por fuso e relatório com hash.
- **IA:** verificações determinísticas, citações validadas no servidor, defesa contra prompt injection e controle de custo. O caso "combustível × emenda 71100002" é respondido sem autorizar a despesa.
- **SaaS:**
  - limites de plano;
  - mudança de plano;
  - faturas manuais;
  - marca;
  - portal público com projeção explícita e aprovação por quatro olhos;
  - exportação ZIP;
  - encerramento que respeita a retenção.

## 5. Integrações validadas (com fonte real)
| Fonte | Evidência |
|---|---|
| IBGE Localidades | 27 UFs e 5.571 municípios; Moiporá = 5213400 |
| PNCP | Goiânia, 03/11/2025: 38 contratações, 513 itens, 20 modalidades; 204 tratado |
| SICONFI | Moiporá, RREO 2024, 6º bimestre: 1.238 linhas, sem perda (defeito real corrigido) |

**Validadas só no contrato** (documentação oficial e testes com transporte simulado):
- **CGU:** emendas, convênios e sanções.
- **Anthropic:** SDK oficial 2.8.0.
- **WAHA:** envio de WhatsApp.
- **Coolify:** compose e deploy por API.

Detalhes em `docs/INTEGRACOES-VALIDADAS.md`.

## 6. Integrações pendentes
| Integração | Situação |
|---|---|
| CGU com chave nova | P2: a chave antiga está comprometida e precisa ser revogada |
| Transferegov | API oficial não verificada |
| FNS, InvestSUS, Goiás (CKAN retorna HTML), SISLOG | Sem API verificada; entram por importação autorizada |
| DOU | Não verificado |
| OpenAI e Gemini | P23 |
| Provedor Anthropic real | P25 |
| WAHA real | P19 |
| SMTP real | P8/P20 |

## 7. Resultados dos testes
Detalhes por etapa em `docs/RELATORIO-TESTES.md`.

| Suíte | Resultado |
|---|---|
| Python (ruff, mypy strict, pytest em PostgreSQL 17.12 real) | **297 aprovados**, 3 pulados por desenho (`RUN_EXTERNAL=1`; já executados com sucesso contra IBGE, PNCP e SICONFI) |
| Playwright E2E real (produção + CSP + API + banco) | **409: 347 aprovados, 62 pulados por desenho, 0 falhas** |
| `pnpm lint` / `typecheck` / `build` | Aprovados, sem avisos |
| Contrato OpenAPI → TypeScript | Sincronizado (teste garante nomes de esquema únicos) |
| `pip-audit` | Sem vulnerabilidades conhecidas |
| Smoke test (`scripts/smoke.sh`) | Aprovado (11 verificações) |
| Ensaio de backup e restauração | Aprovado localmente e **em contêiner** |
| Validação em Docker (P10) | Imagens construídas, stack de produção saudável, smoke test aprovado, Trivy sem HIGH/CRITICAL corrigíveis nas imagens do projeto (`evidencias/2026-11-24-etapa-15-docker.md`) |

**Defeitos reais encontrados pelos testes e corrigidos:**
- perda de 410 linhas do RREO;
- documentos privados sem volume persistente no compose;
- colisões de nomes no contrato que quebrariam o frontend;
- worker com acesso indevido a `workspace`;
- auditoria de ações da plataforma recusada pela RLS;
- arquivo órfão ao exceder limite;
- erros no script de backup;
- **worker sem saída para a internet em produção** (encontrado ao subir em contêiner; corrigido com a rede `saida`);
- CVEs HIGH/CRITICAL em pip/npm/gosu embutidos nas imagens base (removidos).

## 8. Segurança
- **Resumo:** `docs/SEGURANCA.md` (controles por etapa) e `docs/CHECKLIST-SEGURANCA.md` (✅ feito, ⏳ pendente, ⛔ bloqueante).
- **Destaques:**
  - RLS FORCE em 34 tabelas privadas;
  - papel de runtime sem privilégios elevados;
  - CSP e HSTS;
  - contêineres sem root, com raiz somente leitura e `cap_drop: ALL`;
  - backups criptografados;
  - logs JSON redigidos, com rota anonimizada;
  - segredos apenas em variáveis de ambiente;
  - Actions fixadas por SHA;
  - Trivy no CI.
- **Limites conhecidos:**
  - a CSP ainda usa `'unsafe-inline'` em scripts (P31);
  - não há antivírus de uploads (P17);
  - as heurísticas contra injeção não são exaustivas, mas também não são a única barreira.

## 9. Desempenho (medido)
Medido no E2E real, em máquina local de desenvolvimento, com dados do piloto: 613 requisições à API.

| Indicador | Valor |
|---|---|
| p50 | 7,5 ms |
| p95 | 20,7 ms |
| p99 | 46 ms |
| Máximo | 108 ms |
| Rota mais lenta (p95) | `/fiscal/rreo`, 39 ms |

Outras medições: detecção de alertas sobre os dados reais em 0,12 s; suíte Python em cerca de 89 s; E2E completo em cerca de 8 minutos.

**Em contêiner** (stack de produção local, 24/11/2026): sob carga leve com 20 concorrentes, p50 18 ms, p95 31 ms e p99 34 ms por requisição.

**Ainda não medido:** carga concorrente pesada e volume nacional. A varredura completa da detecção de alertas será revista quando os dados crescerem (P21).

## 10. Consumo de recursos (quando medido)
| Item | Medição |
|---|---|
| Banco de dev | **25 MB**: 5.571 municípios, 1.238 observações fiscais, 513 itens PNCP |
| Backup criptografado completo | **1,08 MB** |
| Documentos | 8 KB |

| Memória por contêiner (`docker stats`, stack de produção local) | **≈ 317 MiB em repouso** (api 137, postgres 78, worker 55, web 48 MiB); **≈ 343 MiB sob carga leve** |
| Imagens | api 230 MB, web 293 MB, backup 471 MB |

Os limites do `compose.prod.yaml` (PostgreSQL 3 GB, demais serviços 1 GB) têm folga ampla para o piloto. Ainda é preciso medir em staging, com dados e uso reais (P32).

## 11. Commits realizados
São 23 commits até a redação deste relatório (o commit do próprio relatório é o 24º), em histórico linear e local (sem push).

| Etapa | Commits |
|---|---|
| 00 | `5871121` diagnóstico e arquitetura |
| 01 | `cd567e1`, `fe1f136` fundação em PG 17 real |
| 02 | `f46d205`, `1f0b17d` autenticação multi-organização |
| 03 | `825f8af` ingestão, IBGE real |
| 04 | `1b74e76` emendas |
| 05 | `e3af26e`, `2f7165a` visão geral e painel |
| 06/07 | `d8144b6` backend; `e08066f` telas e volume de documentos |
| 08 | `14d51a5` PNCP e preços |
| 09 | `28597d7` sanções |
| 10 | `05b40a7` SICONFI |
| 11 | `0799d87`, `dd8145d` importações |
| 13 | `9fa79a3` alertas |
| 12 | `2f08c3e` IA |
| 14 | `4b9da3a` SaaS |
| 15 | `9bb5a90` operação; `9bb400b` handoff |
| Telas | `fe1cda4` (08–11, 13 + CSP), `fac9a39` (12, 14) |

## 12. Pendências
**Bloqueiam produção:**
- P2: revogar e trocar a chave CGU.
- P32: staging no Coolify com HTTPS (build, `compose up`, smoke test e restauração já aprovados localmente em Docker — P10 resolvido); medir RTO.
- P6: encarregado (DPO), política de privacidade, termos e RIPD.
- Revisões independentes Codex (02, 04, 06, 09, 12, 15) e Gemini (05, 06, 08, 14).
- B2/P1: remote privado e CI verde no GitHub.

**Demais pendências:**

| Pendência | Assunto |
|---|---|
| P8/P20 | SMTP |
| P11 | Recuperação de MFA |
| P12 | Limpezas periódicas |
| P16/P28 | Expurgo pós-retenção e exportação assíncrona |
| P17 | Antivírus de uploads |
| P18 | CNPJ alfanumérico |
| P19 | WAHA |
| P21 | Detecção de alertas incremental |
| P23 | OpenAI e Gemini |
| P24 | Busca textual sem acento |
| P25 | Validação real do provedor de IA |
| P29 | Prazo do expurgo |
| P30 | Preços dos planos |
| P31 | CSP com nonce |
| P33 | Alertador externo |
| P34 | Renovação de digests |
| P35 | Lacunas do contrato nas telas SaaS |
| P36 | Indexação do portal público |
| P4 | Plano de trabalho real da emenda 71100002 |

Lista viva em `docs/PENDENCIAS.md`.

## 13. Instruções para executar a aplicação (local)
Detalhes em `docs/DESENVOLVIMENTO.md`.

1. **PostgreSQL 17 portátil:** `powershell -File scripts/postgres-portatil.ps1 -Acao iniciar -Perfil dev`. O perfil `teste` serve para os testes.
2. **API** (`apps/api`): `uv sync`, carregar `.env`, `uv run alembic upgrade head` e `uv run uvicorn --factory virtusgov.api.app:create_app --port 8000`.
3. **Worker:** `uv run python -m virtusgov.worker`, com `INGESTION_DATABASE_URL`.
4. **Web:** `pnpm install`, depois `pnpm --filter web dev` para desenvolvimento, ou `pnpm --filter web build && pnpm --filter web start` para produção. Acesse em http://localhost:3000.
5. **Administrador:** `uv run python -m virtusgov.scripts.criar_admin --email … --nome "…"`.
6. **Sincronização de uma fonte:** `uv run python -m virtusgov.scripts.sincronizar siconfi --municipio 5213400 --exercicio 2024 --periodo 6`.
7. **Testes:**
   - `uv run pytest` (com `.env.test.local`);
   - `pnpm lint && pnpm typecheck`;
   - E2E: `npx playwright test`, com `E2E_BASE_URL`, `E2E_EMAIL`, `E2E_SENHA` e `PW_CHANNEL=chrome`.
8. **Smoke test:** `scripts/smoke.sh http://localhost:3000`.

## 14. Instruções para implantação
Siga `docs/GUIA-DEPLOY.md` e os runbooks em `docs/runbooks/`:
- `deploy-e-rollback`;
- `backup-e-restauracao`;
- `monitoramento`;
- `incidentes`.

Passos:
1. Rodar o workflow **Deploy** manual, com aprovação. Ele publica as imagens com a tag do commit.
2. Criar o recurso Docker Compose no Coolify a partir de `compose.prod.yaml`, com as variáveis e os segredos exclusivos. O domínio vem de `SERVICE_URL_WEB_3000`.
3. O `migrate` roda uma única vez antes da subida.
4. Rodar o smoke test.
5. Criar o administrador.
6. Fazer o primeiro backup criptografado, a cópia externa e a **restauração de teste**.
7. Cumprir o checklist de segurança.

Produção só com autorização explícita.

## 15. Orientações para Gemini (revisão visual)
`docs/HANDOFF-GEMINI.md` reúne páginas, tokens, capturas (`docs/capturas/etapa-02` … `etapa-12-14`) e pontos sugeridos:
- tipografia final;
- `favicon`;
- trilha truncada no lote de importação;
- densidade da resposta da IA;
- portal com a cor da organização.

Revisar em 1440, 768 e 360 px, por teclado e com contraste AA, **sem alterar arquitetura, contratos ou valores oficiais**. As telas trazem fixtures marcadas e estados de vazio, carregamento e erro.

## 16. Orientações para Codex (auditoria)
`docs/HANDOFF-CODEX.md` traz o roteiro por etapa. As prioridades são:
1. **Isolamento multi-organização:** migrações 0002, 0005 e 0011–0014, `api/context.py` e as funções SECURITY DEFINER.
2. **Fila, worker e alertas:** lease, fencing e marca d'água.
3. **IA:** validação de citações e prompt injection.
4. **SaaS:** limites por trigger, portal com quatro olhos e projeção em lista branca.
5. **Operação:** compose, scripts de backup e restauração, workflows.

Reporte cada achado por severidade, com reprodução. As correções vão em branch separada, com teste de regressão. Não faça deploy.
