# Registro de decisões de arquitetura
Índice e emendas. Decisões estruturais completas: [adr/0001-arquitetura.md](adr/0001-arquitetura.md).

| # | Data | Decisão | Motivo / evidência |
|---|---|---|---|
| ADR 0001 | 24/11/2026 | Arquitetura base (D1–D13) | etapa 00 |
| E01-1 | 24/11/2026 | **Node 24 local, Node 26 LTS nos contêineres** | Next.js 16.4.6 exige `node >=20.9.0`; instalar Node 26 via winget substituiria o Node do sistema e afetaria outros projetos do usuário. CI e imagens usam `.node-version` = 26. |
| E01-2 | 24/11/2026 | **ESLint 10.15.0** (não 9) | ESLint 9 marcado como "no longer supported" no npm. Plugins de `eslint-config-next` declaram peer só até 9, mas verificado: 113 regras carregadas (react, react-hooks, jsx-a11y, import, @next/next, @typescript-eslint) e lint executado sem erro. Peer warning aceito e monitorado. |
| E01-3 | 24/11/2026 | **TypeScript 5.9.3 apenas em `packages/contracts`** | `openapi-typescript` 7.13.0 (última) declara peer `typescript ^5.x`. Web segue em TS 6.0.3 (ADR D5). |
| E01-4 | 24/11/2026 | **httpx2** (pydantic) no lugar de httpx nos testes | Starlette 1.10 emite deprecação para httpx e importa `httpx2`. Pacote verificado em pypi.org (pydantic/httpx2). |
| E01-5 | 24/11/2026 | Versões publicadas há ≥ ~7 dias; **sem `minimumReleaseAgeExclude`** | pnpm 12 bloqueia pacotes recém-publicados; em vez de excluir a proteção, foram fixadas versões maduras (`@tanstack/react-query` 5.108.0, `lucide-react` 1.74.0). |
| E01-6 | 24/11/2026 | Validação de SQL **sem servidor** com `pglast` 7.24 (parser PostgreSQL 17.7) | Complementa (não substitui) os testes `db`; garante sintaxe PG17 das migrações e de `roles.sql`. |
| E01-7 | 24/11/2026 | Alembic conecta como `virtus_migrator` e executa `SET ROLE virtus_owner`; tabela de versão em `app_meta` | Objetos sempre pertencem a `virtus_owner`; migrator não é dono direto. |
| E01-8 | 24/11/2026 | `virtus_backup` com `BYPASSRLS` + `pg_read_all_data`, somente leitura | `pg_dump` falha em tabelas com FORCE RLS sem BYPASSRLS. Credencial de custódia restrita (OPERACAO.md). |
| E01-9 | 24/11/2026 | Payload de job com chave sensível é **rejeitado** (não redigido) | Redigir silenciosamente corromperia dados; DADOS.md proíbe segredos no payload. |
| E01-11 | 24/11/2026 | **PostgreSQL 17.12 portátil (EDB) para dev e testes neste computador, em dois clusters** (dev 54317, teste 54318), só em 127.0.0.1 | Docker indisponível (WSL desativado) e usuário optou por não usar Docker aqui; papéis valem para o cluster inteiro e os testes redefinem senhas, então testes não podem compartilhar o cluster de dev. Produção continua em contêiner `postgres:17.12-trixie`. |
| E01-12 | 24/11/2026 | Worker só reivindica tipos de job com handler registrado | Defeito encontrado no teste de fumaça: sem handlers, consumia qualquer job e gastava tentativas. |
| E01-10 | 24/11/2026 | GitHub Actions fixadas por **SHA de commit** | Reduz risco de supply chain (tags mutáveis). |
| E02-1 | 24/11/2026 | **TOTP pela `cryptography` 50.0.2** (`hazmat.primitives.twofactor.totp`), não `pyotp` | `pyotp` teve 3 versões em 10 dias (2.11.2→2.12.1) após longo hiato — risco de cadeia de suprimentos; `cryptography` já é dependência (AES-GCM) e implementa RFC 6238. |
| E02-2 | 24/11/2026 | Argon2id **t=2, m=19456 KiB, p=1** (mínimo OWASP) | Menor pico de memória que o padrão do argon2-cffi (64 MiB) — requisito de baixo consumo; rehash automático se os parâmetros mudarem. |
| E02-3 | 24/11/2026 | Operações pré-contexto em funções `SECURITY DEFINER` de `virtus_owner`, com `search_path` fixo e amarradas a `core.current_user_id()` quando possível | Login, sessão, convite, recuperação e rate limit precisam agir antes de existir tenant; runtime não acessa `password_hash`, `token_hash` nem segredo MFA (privilégio por coluna). |
| E02-4 | 24/11/2026 | Policies exigem **membership ativo** além do GUC (`core.current_member_role()`); modo admin exige GUC **e** `is_platform_admin` no banco | Defesa em profundidade: erro da aplicação no contexto não abre dados. Modelo de ameaça: bugs de aplicação (IDOR, filtro ausente); execução arbitrária de SQL como runtime permanece fora do alcance de RLS baseada em GUC (documentado em SEGURANCA.md). |
| E02-5 | 24/11/2026 | CSRF = HMAC(`SESSION_SECRET`, id da sessão), sem estado; + bloqueio de `Origin`/`Sec-Fetch-Site` cross-site | Sincronizado à sessão sem gravar token; CSRF de login coberto pela checagem de origem. |
| E02-6 | 24/11/2026 | Rate limit e contador de falhas em **transações próprias já confirmadas** | Na transação da requisição seriam desfeitos pelo erro 401/429. |
| E02-7 | 24/11/2026 | Tokens de convite e de redefinição no **fragmento** da URL (`#token=`) | Fragmento não vai ao servidor nem ao `Referer`; tokens nunca aparecem em logs nem em respostas da API. |
| E02-8 | 24/11/2026 | Tenant das rotas privadas **somente pela sessão** (`/organizacao/...`), nunca por parâmetro | Atualiza o contrato inicial (`/organizacoes/{id}/membros` → `/organizacao/membros`). |
| E02-9 | 24/11/2026 | Admin da plataforma só pela CLI `virtusgov.scripts.criar_admin` com credencial de migração | Sem cadastro público de administrador (prompt 02). |
| E02-10 | 24/11/2026 | E-mail com backends `smtp`/`arquivo`/`memoria`/`desativado`; envio síncrono por ora | Outbox assíncrono fica na etapa 13. |
| E03-1 | 24/11/2026 | UFs, municípios e beneficiários em **`public_data`** (não `core`, como sugeria DADOS.md) | São dados oficiais compartilhados escritos pelo papel `virtus_ingestion`, que por desenho não acessa `core`; vínculo privado organização↔municípios fica em `core.organization_municipalities` com RLS. |
| E03-2 | 24/11/2026 | Fonte só sincroniza com `status = 'ativo'`, que exige contrato documentado e data de verificação (CHECK no banco) | Catálogo nasce com as 12 fontes do FONTES.md; só o IBGE ativo (contrato validado); demais `nao_verificado`. |
| E03-3 | 24/11/2026 | Registro bruto versionado por hash canônico (SHA-256 de JSON ordenado) | Idempotência (mesmo payload = nada gravado) e histórico de alterações retroativas. |
| E03-4 | 24/11/2026 | Cliente HTTP comum: HTTPS + allowlist (inclusive redirects), sem retry em 401/403, `Retry-After` em 429, backoff em 5xx, limite de tamanho, circuit breaker, intervalo mínimo | Anti-SSRF e respeito às fontes. `httpx2` promovido a dependência de execução. |
| E03-5 | 24/11/2026 | Handlers de job recebem `JobContext` (engine + heartbeat de lease) | Jobs longos confirmam progresso parcial e renovam o lease; checkpoint por job permite retomada. |
| E03-6 | 24/11/2026 | Testes `externo` (fonte real pela internet) só com `RUN_EXTERNAL=1` | CI não depende de rede externa; validação real registrada em INTEGRACOES-VALIDADAS. |
| E03-7 | 24/11/2026 | Logs de bibliotecas HTTP em WARNING | Evita URLs completas (com parâmetros) nos logs. |
| E04-1 | 24/11/2026 | Parsers **estritos** para valores, datas e fase da CGU (formato só `string` no OpenAPI); ambíguo (ex.: `1.234`) → erro, ausente → `NULL` | Não presumir formato; ausência ≠ zero; confirmação com 1ª resposta real (P15). |
| E04-2 | 24/11/2026 | Vínculo emenda↔documento sem FK para o detalhe do documento | O detalhe (`/despesas/documentos/{codigo}`) pode chegar depois; relação N:N preservada. |
| E04-3 | 24/11/2026 | API do radar expõe **valores por fase** (soma de documentos distintos) e `saldo` sempre `null` com observação | "Não somar fases" e "não inferir saldo de pagamentos" (ESPECIFICACAO/DADOS). |
| E04-4 | 24/11/2026 | Link oficial apenas para pagamento, no padrão observado em FONTES.md | Não inventar padrões de URL para empenho/liquidação. |
| E04-5 | 24/11/2026 | CGU permanece `nao_verificado` (sem sincronização) até validação real com chave nova | Contrato documental ≠ integração validada. Chave lida de `CGU_API_KEY` no worker, nunca do payload. |
| E05-1 | 24/11/2026 | `/visao-geral` só agrega contagens/somas reais; valores da organização por fase sobre documentos **distintos** | Sem indicadores inventados; um documento ligado a várias emendas não duplica valor (teste). |
| E05-2 | 24/11/2026 | CSV pt-BR (BOM, `;`, vírgula decimal, dd/mm/aaaa) com neutralização de fórmulas (`= + - @ TAB CR` → apóstrofo; números intactos) | Compatível com Excel pt-BR e protegido contra CSV injection (OWASP). |
| E06-1 | 24/11/2026 | Upload por **corpo binário** (`application/octet-stream`, nome em `?nome=`) com leitura em blocos e limite | Dispensa `python-multipart`; limite aplicado antes de carregar tudo em memória. |
| E06-2 | 24/11/2026 | Tipo do arquivo detectado pelo **conteúdo** (assinatura) + extensão coerente; ZIP Office validado por entradas internas; proteção contra zip bomb | Sem dependência de libmagic; executável disfarçado e HTML são recusados. |
| E06-3 | 24/11/2026 | Arquivos em `<STORAGE_ROOT>/<organização>/<chave aleatória 256 bits>`; nome original só como metadado sanitizado; SHA-256 conferido no download | Path traversal impossível; integridade verificável; interface `StorageProvider` para S3 futuro. |
| E06-4 | 24/11/2026 | "Confirmado documentalmente" exige documento de evidência **com arquivo** (CHECK no banco + validação na API); plano "aprovado" exige documento de evidência | Nenhuma autorização automática; não declarar autorização por ação orçamentária isolada. |
| E06-5 | 24/11/2026 | Pagamento federal, créditos conciliados e lançamentos locais apresentados separadamente; saldo nunca calculado | ESPECIFICACAO: distinguir valor pago, crédito conciliado e saldo municipal. |
| E05-3 | 24/11/2026 | `--primary` (tema claro) `#087E8B` → `#077A87` | `#087E8B` sobre `#F1F5F9` dá 4,39:1 (axe); novo valor ≥ 4,5:1. Marca e foco mantêm o teal original. |
| E05-4 | 24/11/2026 | Diálogos com `<dialog>` nativo; tema/sidebar aplicados por script inline de texto fixo antes da pintura (sem `dangerouslySetInnerHTML`) | Foco preso e Esc nativos; sem flash de tema. |
| E05-5 | 24/11/2026 | E2E Playwright no repositório (`apps/web/e2e`), credenciais por `E2E_EMAIL`/`E2E_SENHA`, `PW_CHANNEL=chrome` local | Validação real exige API + banco; sem credenciais os testes são pulados com mensagem explícita. |
| E05-6 | 24/11/2026 | `env_ignore_empty=True` nas configurações | Variável vazia copiada do `.env.example` (ex.: `UPLOAD_MAX_BYTES=`) impedia a API de iniciar — encontrado no E2E real. |
| E07-1 | 24/11/2026 | Cliente HTTP lê números JSON como `Decimal` (`parse_float=Decimal`) | `ConvenioDTO` usa `number` para valores; float perderia precisão. |
| E07-2 | 24/11/2026 | Convenente: só CNPJ (14 dígitos) é armazenado; CPF — inclusive mascarado (`***.123.456-**`) — nunca | Defeito encontrado em teste (dígitos parciais eram gravados); minimização LGPD. |
| E07-3 | 24/11/2026 | Sem CHECK de coerência de datas em dados oficiais; inconsistência sinalizada na API (`datas_inconsistentes`) | Dado da fonte é preservado, nunca descartado. |
| E07-4 | 24/11/2026 | Identidade de convênio = (fonte, id externo); vínculo entre fontes só explícito (`agreement_matches`) | "Deduplicação entre fontes sem fusão indevida". |
| E07-5 | 24/11/2026 | Nomes de modelos únicos no OpenAPI (teste impede `modulo__Modelo`) | Colisões geravam nomes instáveis consumidos pelo frontend. |
| E08-1 | 24/11/2026 | Modalidades do PNCP sincronizadas da tabela de domínio oficial (`/pncp/v1/modalidades`) | Códigos não são fixados: a tabela mudou em 2026 (20 modalidades, inclusive internacionais). |
| E08-2 | 24/11/2026 | HTTP 204 tratado como "sem conteúdo" no cliente comum | Comportamento real do PNCP para recorte sem resultados. |
| E08-3 | 24/11/2026 | Banco de preços: grupos por unidade normalizada (nunca misturadas), IQR 1,5 com justificativa (≥ 4 valores), amostra < 3 insuficiente, CSV reproduzível (sem carimbo de "agora"; usa `dados_ate`) | Critérios de aceite da etapa 08 e transparência metodológica. |
| E09-1 | 24/11/2026 | Sanções vinculadas somente por CNPJ validado (DV); registros com documento diferente descartados | "Nenhuma sanção inferida por nome"; teste com homônimo. |
| E09-2 | 24/11/2026 | Comprovante baseado na última execução por CNPJ (`sync_runs.scope`); sem consulta → "nada a declarar", nunca "nada consta" | Ausência de registros ≠ certidão negativa. |
