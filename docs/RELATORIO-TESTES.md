# Relatório de testes
Somente resultados realmente executados. "Pulado" = **não executado**, nunca aprovado.

## Validação em Docker (P10) — 24/11/2026, após reinício
| Verificação | Resultado |
|---|---|
| Suíte Python após o reinício | **297 aprovados**, 3 pulados por desenho, 0 falhas |
| `docker compose config` (3 combinações) | válidos |
| Build das 3 imagens; `compose.prod.yaml` no ar | todos os serviços saudáveis; migração 0015 |
| Smoke test em contêiner | **aprovado** (antes e depois do endurecimento das imagens) |
| **Defeito real:** worker sem saída para a internet (`backend` interna) | corrigido com rede `saida`; sincronização IBGE real no contêiner: 273 registros |
| Backup + **restauração em contêiner** | **RESTAURAÇÃO VERIFICADA** (63 tabelas, 625 linhas, documento íntegro, segurança idêntica) |
| Trivy 0.76.2 (HIGH/CRITICAL corrigíveis) | api 5→**0**, web 6→**0**, backup 15→**0** (pip/npm/gosu removidos das imagens finais); postgres oficial: só `gosu` (P37) |
| Segredos no repositório (`git archive HEAD`) | **nenhum** |
| Consumo (`docker stats`) | ≈ 317 MiB em repouso; ≈ 343 MiB sob carga leve (p95 31 ms) |

Evidência: `docs/evidencias/2026-11-24-etapa-15-docker.md`.

## Telas das etapas 12 e 14 — 24/11/2026
| Verificação | Resultado |
|---|---|
| `pnpm lint` / `pnpm typecheck` / `pnpm build` | aprovados (0 avisos); lockfile inalterado |
| Playwright com API simulada (subagente) | 409: 227 aprovados, 182 pulados (API real sem credenciais + mobile sem navegador), 0 falhas; defeito real corrigido: `onClose` do diálogo fechava a gaveta-mãe |
| Smoke test local | **aprovado** (11 verificações, CSP ativo) |
| **Playwright E2E real** (produção + CSP + API + PostgreSQL 17.12 dev) | 1ª execução: 345 aprovados, **2 falhas** (seletor ambíguo "Modo extrativo" no teste da IA — erro do teste, resposta real correta); corrigido → spec da IA 27/27 real; **execução completa final: 409 testes, 347 aprovados, 62 pulados por desenho, 0 falhas** |
| Estado do banco dev após o E2E | configuração de IA restaurada (desabilitada, orçamento 0, custo 0); nenhuma ação de impacto executada |

## Telas das etapas 08–11 e 13 + CSP — 24/11/2026
| Verificação | Resultado |
|---|---|
| `pnpm lint` / `pnpm typecheck` / `pnpm build` | aprovados (0 avisos) |
| Playwright com API simulada (subagente) | 249: 101 aprovados, 148 pulados (100 "API real" sem credenciais), 0 falhas; 3 defeitos de acessibilidade/UX encontrados e corrigidos |
| **Smoke test local** (`scripts/smoke.sh http://localhost:3000`, build de produção + API real) | 1ª execução **reprovada**: CSP ausente — causa: um `next start` antigo meu (de 04:12) seguia ocupando a porta 3000 com build anterior; encerrado → **SMOKE TEST APROVADO** (11 verificações) |
| **Playwright E2E real** (Next produção com CSP + API FastAPI + PostgreSQL 17.12 dev) | **249: 201 aprovados, 48 pulados por desenho, 0 falhas** — inclui os 100 testes "(API real)" das novas telas (RREO real de Moiporá comparado ao JSON da API, PNCP real, 409 real da CGU inativa, CSRF/leitor reais) |

## Etapa 15 (operação) — 24/11/2026
| Verificação | Resultado |
|---|---|
| Suíte Python | **297 aprovados**, 3 pulados por desenho (`externo`); ruff, mypy strict, contrato e `pnpm typecheck` aprovados |
| Operação (`test_operacao.py`, 5) | log de acesso sem query nem senha e com `request_id`/duração; rota anonimizada (UUID/CNPJ); p95; redação de chaves sensíveis; heartbeat do worker |
| Métricas (`test_saas.py::test_metricas…`) | só admin da plataforma; fila, dead letters, fontes, alertas, gasto de IA e tamanho — defeito encontrado: `pg_database_size` exigia CONNECT ao dono NOLOGIN (trocado por soma das tabelas) |
| **Ensaio real de backup e restauração** | backup criptografado do banco dev (63 tabelas) → restauração em banco novo: **63 tabelas, 15.039 linhas idênticas; 2 documentos com SHA-256 conferido; RLS/políticas/funções idênticas**; banco existente recusado; senha errada aborta. 2 defeitos do script encontrados e corrigidos (poda com `pipefail`; CRLF do psql no Windows) |
| Compose e workflows | YAML válido (js-yaml); Actions fixadas por SHA verificadas na API do GitHub; `bash -n` nos scripts. **Não executados aqui:** `docker compose config`, build de imagens, Trivy e `shellcheck` (sem Docker/shellcheck — rodam no CI; P10/B2) |

## Etapa 14 (backend) — 24/11/2026
| Verificação | Resultado |
|---|---|
| Suíte Python | **291 aprovados**, 3 pulados por desenho (`externo`); ruff, mypy strict, contrato, `pnpm lint`/`typecheck` aprovados |
| SaaS (`test_saas.py`, 6; PG 17.12 real) | **limites** (dossiês, convites, armazenamento sem arquivo órfão, orçamento de IA, alertas) → 409 `limite_do_plano`; **mudança de plano** (upgrade libera; downgrade registra excesso e bloqueia novos; histórico); **privilégios** (admin de organização sem acesso a `/admin`, leitor sem faturas/marca, faturas isoladas por organização, suspensão bloqueia e reativação devolve); cobrança manual em BRL (um lançamento por mês, baixa única); **publicação sem vazamento** (segredos de documento, arquivo e justificativa ausentes do rascunho e do portal; rascunho invisível; autor não aprova; projeção congelada; RLS impede alterar publicação aprovada; runtime não escreve no portal; retirada some); onboarding (consentimento, CNPJ com DV, aprovação cria organização no plano piloto e convida o contato); marca e logo pública; exportação só com dados próprios e manifesto; encerramento com retenção (expurgo 31/12/2031) sem apagar dados |
| Defeitos encontrados durante a etapa | auditoria de ações da plataforma recusada pela RLS (política ampliada, E14-4); colisão `PlanoIn` (plano comercial × plano de trabalho) pega pelo teste de contrato — renomeado `PlanoComercialIn`; arquivo órfão ao exceder limite — corrigido |
| Banco dev | migração 0014 aplicada; organização piloto no plano `piloto` (teste) |

## Etapa 12 (backend) — 24/11/2026
| Verificação | Resultado |
|---|---|
| Suíte Python | **285 aprovados**, 3 pulados por desenho (`externo`); ruff, mypy strict, contrato e `pnpm typecheck` aprovados; `pip-audit` sem vulnerabilidades |
| IA no PG real (`test_ia.py`, 8; documentos **sintéticos** "TESTE"; provedor FALSO, sem rede/custo) | **"posso pagar combustível com a emenda 71100002?"** → emenda confirmada (CGU, fixture do piloto), pagamentos R$ 227.282,00 com ressalva de saldo, **plano ausente**, **elegibilidade não verificada**, autorização `requer_revisao_juridica`, nenhuma linguagem de autorização; despesa condicionada continua sem autorização; **documento malicioso** (injeção + tags) com **modelo comprometido** → afirmação de autorização bloqueada, tags escapadas, alerta de injeção; **citação inexistente/inventada** descartada; **acesso cruzado** (dossiê de A → 404 para B; busca de B não vê trechos de A; histórico/revisão isolados); orçamento zero não chama o provedor; custo registrado (0,014 USD); habilitação/política/permissões/revisão; PDF de 2 páginas citado na página 2; PDF ilegível vira lacuna |
| Unidades (`test_ia_unidades.py`, 24) | bloqueio de autorização (5 frases) sem falso positivo em negações (5); injeção PT/EN (5); minimização; divisão em trechos; formatos; preços; **contrato do SDK Anthropic** com transporte simulado (endpoint, Bearer, `anthropic-version`, beta de fallback, `output_config`, sem `tools`); recusa e erro; Haiku sem fallback; host fora da lista e modelo sem preço recusados; chave exigida no servidor |
| Invariante de contrato | pegou colisão `RevisaoIn` (IA × importações) que quebraria o frontend — renomeado `RevisaoRespostaIA` |
| Provedor real | **não executado** (sem chave; chamada paga — P25) |
| Banco dev | migração 0013 aplicada |

## Etapa 13 (backend) — 24/11/2026
| Verificação | Resultado |
|---|---|
| Suíte Python | **253 aprovados**, 3 pulados por desenho (`externo`); ruff, mypy strict, `pnpm lint`/`typecheck` e checagem do contrato aprovados |
| Alertas (`test_alertas.py`, 10; dados **sintéticos** + PG 17.12 real) | evento verificável (registro, versão, hash) e deduplicado; republicação → 1 evento "alterado"; **fonte inativa não gera alerta**; datas incoerentes não geram prazo; **retry sem duplicar envio**; lease com fencing; falhas esgotadas → `falhou` sem nova tentativa; sem canal → pendente; **opt-out** por link sem login (idempotente, cancela pendentes, impede reativação); **fuso** (SP × Manaus, virada do dia); **usuário sem acesso** (cancelado `sem_acesso`, período sem acesso não volta); isolamento A/B; relatório com fontes, ressalvas, hash estável e CSV; WhatsApp desligado → 422; worker sem acesso a `workspace` |
| Canais (`test_alertas_canais.py`, 7) | WAHA conforme contrato documentado (transporte simulado), falhas sem vazar conteúdo; cabeçalhos de e-mail; mensagem com BRL, fuso, ressalvas, link de descadastro e hash |
| Invariantes pré-existentes | pegaram 2 defeitos meus durante a etapa: `USAGE` do worker em `workspace` (corrigido movendo funções para `ingestion`) e nome de esquema OpenAPI repetido (`EventoAlerta`) |
| **Ciclo real no banco dev** | migração 0012 aplicada; 1º ciclo: 38 eventos (1 por contratação PNCP real; 513 itens e 20 modalidades não geram evento) em 0,12 s; 2º ciclo: 0 (idempotente) |
| Integração WAHA real | **não executada** (P19) |

## Etapas 06 e 07 (telas) — 24/11/2026
| Verificação | Resultado |
|---|---|
| `pnpm lint` / `pnpm typecheck` / `pnpm build` | aprovados (0 avisos); rotas `/dossies`, `/dossies/[id]`, `/convenios`, `/convenios/[id]` |
| Playwright com API simulada (subagente) | 82 aprovados, 23 pulados por desenho, 0 falhas |
| **Playwright E2E real** (Next produção + API FastAPI + PostgreSQL 17.12 dev) | 1ª execução: **2 falhas reais** (envio de versão → 500); após correção: **82 aprovados, 23 pulados por desenho, 0 falhas** |
| Defeito real (E06-3) | `STORAGE_ROOT=/data/documents` do `.env` (caminho de contêiner) virava `C:/Program Files/Git/...` no Git Bash → `PermissionError`; e os compose **não montavam volume de documentos**. Corrigido: volume `documents` + `STORAGE_ROOT` nos dois compose e no Dockerfile; `/saude/pronto` agora verifica o armazenamento (teste novo) |
| Suíte Python | **236 aprovados**, 3 pulados por desenho (`externo`) |

## Etapa 11 (backend) — 24/11/2026
| Verificação | Resultado |
|---|---|
| Importação unitária (`test_importacao.py`, 10) | UTF-8 e Windows-1252; vazio, binário, só cabeçalho, aspas abertas e colunas em excesso recusados; normalização (CNPJ, valor BR, data); erros por campo; mapeamento incompleto/coluna inexistente; duplicidade no lote |
| API de importação (`test_api_importacoes.py`, 3; dados sintéticos) | fluxo completo com aprovação; duplicidade frente a lote aprovado; lote com erros não aprovável (409); malformado 422; arquivo repetido 409; origem não permitida 422; leitor não envia nem revisa; organização B não vê lote de A |

## Etapa 10 (backend) — 24/11/2026
| Verificação | Resultado |
|---|---|
| Suíte Python | ver total no fim da etapa; SICONFI: 5 testes com **respostas reais** como fixture |
| SICONFI (`test_siconfi.py`) | unidade percentual × BRL; per capita com população do exercício (1.701 em 2024); denominador ausente com motivo; republicação → nova versão; linha de outro ente rejeitada; **nenhuma linha da fonte perdida** (regressão do defeito E10-2) |
| **Externo real SICONFI** | aprovado |
| **Sincronização real no banco dev** | 1ª tentativa revelou perda (410 "alterados" numa carga inicial) → corrigido; reprocessado: 1.238 novos, 0 alterados, 1.238 observações |
| Defeito da CLI (payload sem `exercicio`) | encontrado na sincronização real, corrigido; job inválido cancelado |

## Etapa 09 (backend) — 24/11/2026
| Verificação | Resultado |
|---|---|
| CNPJ (`test_cnpj.py`, 8) | normalização com máscara; dígito verificador inválido, repetidos, curto e alfabético recusados |
| Sanções (`test_sancoes.py`, 3; dados **sintéticos** + transporte simulado + PG real) | homônimo com outro CNPJ não atribuído; vigente/encerrada; multa Decimal; API indisponível → comprovante "não concluída"; sem consulta → "nada a declarar"; CNPJ inválido 422; fonte inativa 409; CSV com ressalvas |
| Integração real CGU (sanções) | **não executada** — sem chave (P2) |

## Etapa 08 (backend) — 24/11/2026
| Verificação | Resultado |
|---|---|
| Suíte Python | **206 aprovados**, 2 pulados por desenho (`externo`, executados à parte) |
| Estatística de preços (`test_precos.py`, 5) | quartis/mediana em Decimal; outlier excluído com justificativa; amostra pequena sem exclusão e com alerta; amostra vazia; normalização de unidades/texto |
| PNCP + preços (`test_pncp_precos.py`, 3; dados **sintéticos** + transporte simulado + PG real) | 204 tratado; item sigiloso sem valor; unidades `UN`/`Unidade` → unidade e `CX` → caixa; valores Decimal; pesquisa com grupos por unidade, outlier 9,90 excluído, amostra pequena alertada, sigiloso fora; CSV idêntico em duas exportações |
| **Externo real PNCP** | aprovado (Goiânia, 03/11/2025, Dispensa, com itens) |
| **Sincronização real no banco dev** | `succeeded`: 571 registros (Goiânia, 03/11/2025, todas as modalidades ativas) |

## Etapa 07 (backend) — 24/11/2026
| Verificação | Resultado |
|---|---|
| Suíte Python | **197 aprovados**, 1 pulado por desenho (`externo`) |
| Cliente HTTP | números JSON decimais → `Decimal` (0,1 + 0,2 = 0,3) |
| Convênios (`test_convenios.py`, 3; fixture **sintética** rotulada + transporte simulado + PG real) | valores `number` → Decimal 2 casas; datas ISO; repetido entre páginas gravado 1 vez; **CPF mascarado não armazenado** (defeito encontrado e corrigido); datas incoerentes preservadas e sinalizadas; mesmo id externo em fontes diferentes não é fundido; API com filtro de vigência, prazo em dias (fuso de Brasília) e marcos ordenados; 401 sem sessão |
| Contrato | nomes de esquema únicos (novo teste); frontend ajustado; `pnpm typecheck/lint/build` aprovados |
| Integração real CGU (convênios) | **não executada** — sem chave (P2) |

## Etapa 05 (interface) — 24/11/2026
| Verificação | Resultado |
|---|---|
| `pnpm lint` / `pnpm typecheck` / `pnpm build` | aprovados (0 avisos; 15 rotas) |
| Playwright com API **simulada** (subagente) | 42 aprovados, 1 pulado por desenho (não valida integração) |
| **Playwright E2E real** (`apps/web/e2e`, Chrome; Next build de produção + API FastAPI + PostgreSQL 17.12 dev; usuário admin dev da organização piloto) | **42 aprovados, 1 pulado por desenho** (recolher sidebar não existe no mobile) — login real, shell, command palette por teclado, visão geral com dados reais, municípios (Moiporá = 5213400, IBGE real), central de integrações (IBGE ativo, CGU não verificada), radar com estado vazio honesto, tema, 360 px sem rolagem horizontal, **axe sem violações serious/critical**; senha ausente dos logs |
| Defeito encontrado no E2E real e corrigido | API não iniciava com `UPLOAD_MAX_BYTES=` vazio no `.env` → `env_ignore_empty` + teste de regressão |

## Etapa 06 — 24/11/2026
| Verificação | Resultado |
|---|---|
| Suíte Python | **190 aprovados**, 1 pulado por desenho (`externo`) + teste de contrato aguardando regeneração do OpenAPI |
| Uploads/armazenamento (`test_uploads_storage.py`, 14) | PDF/PNG/JPEG/DOCX/XLSX/CSV detectados pelo conteúdo; executável disfarçado, extensão proibida/incoerente, HTML, CSV binário, zip comum como xlsx e **zip bomb** recusados; nomes `../` e `\` sanitizados; chave aleatória presa à raiz e à organização |
| API de dossiês (`test_api_dossies.py`, 6) | **piloto**: plano ausente nas ressalvas, pagamento federal `227282.00`, "confirmado" sem evidência → 422, combustível **condicionado** sem autorização; versionamento v1/v2 com SHA-256 e download íntegro (`nosniff`, `attachment`); arquivo inválido → 415 e grande → 413 sem gravar; **acesso cruzado** (B não lê/baixa/escreve no dossiê de A → 404); Decimal 0,10 + 0,20 = 0,30; conciliação explícita; evidência sem arquivo não confirma; plano "aprovado" sem documento → 422; leitor não cria dossiê |
| Visão geral e CSV (`test_api_visao_exportacao.py`, 3) | documento em 2 emendas não duplica valor; organização sem CNPJ com motivo explícito; CSV com fórmula neutralizada e vírgula decimal |

## Etapa 04 — 24/11/2026
| Verificação | Resultado |
|---|---|
| Suíte Python | **165 aprovados**, 1 pulado por desenho (`externo`) |
| Parsers CGU (`test_cgu_parsers.py`, 34) | valores BR/ponto decimal → Decimal 2 casas; ausente → None; ambíguos recusados (`1.234`, `1,234,567.00`, 4 casas); sem float; datas BR/ISO e datas inexistentes recusadas; fases por texto/código; código de documento normalizado e path traversal recusado; link oficial só para pagamento |
| Conector CGU (`test_cgu_ingestao.py`, 6; fixture do piloto + transporte simulado + PG real) | pagamento R$ 227.282,00 gravado como **pagamento**; total nacional desconhecido = NULL; documento repetido gravado/consultado 1 vez; reexecução idempotente; fonte não verificada sem chamadas; 401 registrado sem vazar a chave; sem chave não cria cliente |
| API do radar (`test_api_emendas.py`, 4) | **critério de aceite**: piloto retorna `"227282.00"` como pagamento, saldo e crédito conciliado `null` com observação; filtros (ano, ação, CNPJ), documento por código; 401 sem sessão; sincronização CGU → 409 (fonte inativa); valor ambíguo falha sem gravar documento |
| Integração **real** CGU | **não executada** — falta chave nova (P2) |

## Etapa 03 — 24/11/2026
| Verificação | Resultado |
|---|---|
| Suíte Python (`uv run pytest -q`) | **121 aprovados**, 1 pulado por desenho (`externo`, executado à parte abaixo) |
| Cliente HTTP (`test_http_client.py`, 12, transporte simulado) | 429 + Retry-After, 401/403 sem retry, 5xx com backoff, timeout, redirect para host fora da allowlist bloqueado (ex.: 169.254.169.254), redirect no mesmo host seguido, http sem TLS recusado, limite de tamanho, JSON inválido, circuit breaker |
| Conector IBGE (`test_ibge_ingestao.py`, 7, fixtures **reais** + PG real) | sincronização GO; idempotência; alteração retroativa (versão 2, versão 1 histórica); **reinício retoma do checkpoint** sem refazer UF concluída; fonte inativa sem chamadas; resposta fora do contrato falha sem gravar; worker de ponta a ponta |
| API de dados (`test_api_dados.py`, 4) | busca com proveniência; 401 sem sessão; central de integrações com status real; sincronização manual só admin, auditada, deduplicada; 409 para fonte inativa |
| **Externo real** (`RUN_EXTERNAL=1 pytest tests/externo`) | aprovado: API do IBGE ao vivo → banco de testes (GO 246, Moiporá) |
| **Sincronização nacional real** (CLI `virtusgov.scripts.sincronizar ibge.localidades`, banco dev) | `succeeded`, 5.598 registros (27 UFs + 5.571 municípios), ~30 s; 2ª execução: 5.598 inalterados |

## Etapa 02 — 24/11/2026 (PostgreSQL 17.12 real, cluster de testes 127.0.0.1:54318)
| Verificação | Resultado |
|---|---|
| Suíte Python completa (`uv run pytest -q`) | **97 aprovados, 0 pulados** (unitários + banco) |
| RLS no banco (`tests/db/test_rls.py`, 12) | aprovados: sem contexto nada visível; A não vê/altera B (inclusive por ID); contexto forjado com org alheia não abre dados; FK composta; **pool reutilizando a mesma conexão sem vazamento**; GUC de admin sem admin real sem efeito; colunas secretas inacessíveis; leitor não se promove; último admin protegido; funções DEFINER com `search_path` fixo e sem EXECUTE público; RLS FORCE em toda tabela privada |
| API de segurança (`tests/db/test_api_seguranca.py`, 23) | aprovados: cookie `__Host-` HttpOnly/Secure/SameSite; mesma resposta para senha errada e e-mail inexistente; rate limit 5/15 min com `Retry-After`; conta bloqueada; CSRF obrigatório; origem cruzada bloqueada; logout e expiração por inatividade; isolamento A/B por ID; pool de 1 conexão sem vazamento entre usuários; RBAC do leitor; último admin; admin de A não altera membro de B; convite (uso único, conta existente exige login do dono, expirado); recuperação revoga sessões; e-mail inexistente sem envio; MFA com anti-replay; MFA obrigatório para admin em staging; admin da plataforma; auditoria isolada e paginada |
| Privilégios (`test_migrations_roles.py`) | aprovados, incl. novos: runtime sem CREATE/TEMP no banco e no `public`; ingestion sem acesso a `workspace`; `roles.sql` recusa senha < 16 |
| CLI de admin (`test_cli_admin.py`, 4) | aprovados: cria com auditoria; promove sem trocar senha; recusa senha fraca; runtime não se autopromove |
| Primitivas (`test_security_primitives.py`, 21) | aprovados: Argon2id OWASP, rehash, política, tokens 256 bits, CSRF, HMAC, AES-GCM com AAD, TOTP RFC 6238 |
| Fumaça HTTP real (uvicorn + banco dev) | login 200; sessão 200; POST sem CSRF 403; logout com CSRF 204; sessão revogada 401; **0 ocorrências** de senha, token e CSRF no log |
| ruff, ruff format, mypy strict (34 arquivos) | aprovados |
| Contrato OpenAPI (24 rotas) + cliente TS | sincronizados |
| Frontend: `pnpm lint` / `pnpm typecheck` / `pnpm build` | aprovados (0 avisos; 11 páginas) |
| Frontend com API **simulada** (subagente, Chrome/Playwright) | 33/33 — 360/768/1440 sem rolagem horizontal, erros, 429, MFA, convite com `login_necessario`, logout (não valida integração) |
| **E2E real** (Next build de produção + API + PostgreSQL 17.12 dev, Chrome/Playwright) | **13/13**: admin entra pela tela; organização piloto FMS Moiporá com município IBGE real 5213400; convite sem CSRF → 403; convite criado sem token na resposta; e-mail `.eml` gravado; aceite pela tela (conta criada, fragmento removido); gestora entra e vê organização e papel; 360 px sem rolagem horizontal; convite reutilizado → 400; logout invalida sessão (401); senha ausente dos logs |
| Validação 422 em PT-BR | teste unitário (mensagens por tipo de erro do Pydantic) |

## Etapa 01 — 24/11/2026 (Windows 10, Python 3.14.10, Node 24.21.0, pnpm 12.23.0)
| Verificação | Comando | Resultado |
|---|---|---|
| Lint Python | `uv run ruff check .` / `ruff format --check .` | aprovado |
| Tipos Python | `uv run mypy` (strict, 18 arquivos) | aprovado |
| Testes unitários | `uv run pytest -q` | **23 aprovados** (inclui worker sem handlers) |
| Testes de banco (`tests/db`, 12) | `uv run pytest -q` contra PostgreSQL **17.12 real** (portátil, cluster de testes 127.0.0.1:54318) | **12 aprovados, 0 pulados** — migração em banco vazio, downgrade/upgrade, atributos dos papéis, runtime sem DDL, dono `virtus_owner`, auditoria append-only, dedupe, 2 workers concorrentes (20 jobs, 0 duplicados), dead letter, lease expirado + fencing, reaper |
| Fluxo real de bootstrap | `psql -f infra/postgres/roles.sql` (variáveis como no contêiner) + `alembic upgrade head` (CLI, papel migrator) | aprovado; reaplicação idempotente; `alembic current` = `0001 (head)` |
| Fumaça API | uvicorn com `virtus_runtime` real | `/saude/vivo` 200, `/saude/pronto` 200, 404 em problem+json com `X-Request-Id`; nenhuma senha no log |
| Fumaça worker | `Worker.run_once` com `virtus_ingestion` real | job sem handler → `queued` + `LookupError` registrado; com handler → `succeeded` na 2ª tentativa |
| Sintaxe SQL PG17 (sem servidor) | `tests/unit/test_migration_sql.py` (pglast 7.24 / parser 17.7) | aprovado: upgrade, downgrade e `roles.sql` |
| Contrato OpenAPI | `tests/unit/test_openapi_export.py` + `pnpm --filter @virtusgov/contracts check` | aprovado (determinístico e sincronizado) |
| Lint web | `pnpm lint` (ESLint 10, 113 regras ativas) | aprovado, 0 avisos |
| Typecheck web/contratos | `pnpm typecheck` | aprovado |
| Build web | `pnpm build` (standalone) | aprovado; `server.js` gerado |
| Compose | `docker compose config -q` (dev e prod, env fictício) | aprovado; prod sem portas publicadas |
| Auditoria Python | `pip-audit -r <uv export> --disable-pip --strict` (66 pacotes) | nenhuma vulnerabilidade conhecida |
| Auditoria JS | `pnpm audit --prod --audit-level high` | nenhuma vulnerabilidade conhecida |
| Build de imagens Docker e `docker compose up` | — | **não executado neste computador** (sem Docker por decisão do usuário; validar no ambiente de publicação) |
| CI GitHub Actions | — | **não executado** (sem remote/push autorizado) |
