# Pedido de revisão independente — Codex
**Data:** 24/11/2026 · **Etapas:** 02, 04, 06, 09, 12, 15 (`REVISOES.md`) · **Branch:** `etapa-15` (HEAD `6450f5b`)

Copie o bloco abaixo inteiro para o Codex. O Codex precisa ter a pasta `D:\GITHUB\VIRTUS-GESTAO-PUBLICA` aberta: ainda não existe remote no GitHub (pendência B2).

---

Você é o revisor de segurança e correção do VirtusGov Intelligence. Trabalhe na pasta do repositório. Leia `AGENTS.md`, `ESPECIFICACAO.md`, `DADOS.md`, `STATUS.md`, `docs/SEGURANCA.md`, `docs/HANDOFF-CODEX.md` e `docs/RELATORIO-FINAL.md`.

**Regras:**
- Revise **sem alterar código**.
- Não leia nem copie `.env`, `.env.test.local` ou qualquer arquivo de segredos. Eles ficam fora do Git, e você não precisa deles.
- Não use credenciais reais.
- Não chame APIs governamentais.
- Não faça push nem deploy.
- Escreva em português do Brasil.

**Prioridades** (em ordem):
1. Autorização entre organizações: RLS, contexto por transação e pool de conexões. Qualquer vazamento entre organizações é **crítico**.
2. Exposição de segredos e dados pessoais (logs, respostas, contrato).
3. SSRF, XSS, CSRF e injeção, inclusive prompt injection na IA.
4. Concorrência de jobs e outbox (lease, fencing, deduplicação, marca d'água).
5. Perda de dados (migrações, restauração, retenção).
6. Precisão financeira (NUMERIC/Decimal; pagamento ≠ saldo).
7. Contratos externos (CGU, PNCP, SICONFI, IBGE, Anthropic, WAHA, Coolify).

**Escopo por etapa** (use `git show --stat <commit>` e `git diff <a>..<b>` para ver as mudanças):

| Etapa | Commits | Onde olhar primeiro |
|---|---|---|
| 02 — autenticação multi-organização | `f46d205`, `1f0b17d` | `apps/api/migrations/versions/0002_identidade.py` (policies, funções SECURITY DEFINER, privilégios por coluna); `apps/api/src/virtusgov/api/context.py`; `routes/auth.py`; `routes/organizacao.py` |
| 04 — emendas | `1b74e76` | `ingestion/cgu.py` (parsers, paginação), `routes/emendas.py` (somas sobre documentos distintos; saldo nunca inferido), migração 0004 |
| 06 — dossiês | `d8144b6`, `e08066f`, mais os ganchos em `2f08c3e` e `4b9da3a` | `security/uploads.py`, `storage.py`, `routes/dossies.py` (limite de upload, versionamento com FOR UPDATE, download com hash, remoção de órfão), migração 0005 |
| 09 — sanções | `28597d7`, mais a tela em `fe1cda4` | `ingestion/cgu_sancoes.py` (vínculo só por CNPJ com DV), `routes/fornecedores.py` (comprovante não é certidão) |
| 12 — IA | `2f08c3e`, mais a tela em `fac9a39` | `ia/assistente.py` (verificações determinísticas, escape dos documentos, `_validar`); `ia/provedores.py` (host fixo, sem ferramentas); `ia/seguranca.py`; `ia/precos.py`; migração 0013 |
| 15 — operação | `9bb5a90`, mais o CSP em `fe1cda4` | `compose.prod.yaml`, `compose.backup.yaml`, `infra/docker/*.Dockerfile`, `scripts/backup.sh`, `scripts/restore.sh`, `scripts/smoke.sh`, `.github/workflows/{ci,deploy}.yml`, `api/middleware.py`, migração 0015, `apps/web/next.config.ts` |

Revise também, porque tocam os mesmos riscos:
- migração 0012 (alertas: worker sem acesso a `workspace`, funções `ingestion.alertas_*`);
- migração 0014 (limites por trigger; portal com quatro olhos; política `events_insert` ampliada para o admin da plataforma).

**Testes seguros em ambiente isolado.** São opcionais e devem usar um PostgreSQL descartável, **nunca** o banco de desenvolvimento da equipe:
```sh
docker run -d --name pg-revisao -p 55432:5432 -e POSTGRES_PASSWORD=revisao-descartavel \
  postgres:17.12-trixie@sha256:cdbfb3de010ef603c29f10a5dfc79e023f66ad662ec6fddcda7130afe5d65e7b
cd apps/api && uv sync --locked
TEST_DATABASE_URL=postgresql+psycopg://postgres:revisao-descartavel@127.0.0.1:55432/postgres uv run pytest -q
# esperado: 297 aprovados, 3 pulados (externos); nenhum teste em tests/db pode ser pulado
```
Para reproduzir um achado, escreva o teste que o demonstra, mas **não** o commite: descreva-o no relatório.

**Entrega.** Salve `docs/revisoes/relatorio-codex-2026-MM-DD.md` com:
1. um resumo;
2. uma tabela de achados com: ID, severidade (crítica, alta, média, baixa), **confirmado ou hipótese**, `arquivo:linha`, reprodução (passos ou teste), impacto, correção proposta e teste de regressão sugerido;
3. o que foi revisado e o que ficou fora;
4. os comandos executados, com os resultados reais.

Não declare como confirmado o que não reproduziu. Depois da aprovação humana, as correções vão em branch separada (`revisao-codex-...`), com teste de regressão.

---

## Depois da revisão
Avise o Claude Code com o caminho do relatório. Ele:
- confere cada achado no código;
- classifica e propõe correções mínimas;
- roda a suíte de regressão;
- registra as divergências fundamentadas;
- atualiza `STATUS.md`.

Nenhuma mudança de outro agente é aceita automaticamente.

---

## Adendo — etapa 16 (24/11/2026, branch `etapa-16`)
Inclua na auditoria as áreas novas. Evidência: `docs/evidencias/2026-11-24-etapa-16.md`.

1. **Códigos de recuperação do MFA**
   - arquivos: `security/recuperacao.py`, migração 0017, `routes/auth.py`;
   - confira entropia, HMAC com id do usuário, uso único sob concorrência, limite de tentativas e auditoria.
2. **Manutenção e expurgo**
   - arquivos: migração 0019 e `manutencao.py`;
   - confira:
     - se algo pode ser apagado antes da carência ou da retenção;
     - se o expurgo de uma organização pode afetar outra;
     - a ordem commit → apagar arquivo;
     - a varredura de órfãos;
     - a liberação da trava do último admin só para organização expurgada.
3. **Exportação assíncrona**
   - arquivo: `routes/saas.py` (`_gerar_exportacao`);
   - confira RLS do solicitante, arquivo parcial, expiração e o download.
4. **Fila de e-mail**
   - arquivos: migração 0022 e `email_fila.py`;
   - confira cifra e AAD, fencing, backoff e o apagamento do conteúdo.
5. **Antivírus**
   - arquivo: `security/antivirus.py`;
   - confira se existe caminho de upload que pule a varredura quando `CLAMAV_HOST` está definido.
6. **CNPJ alfanumérico**
   - arquivos: `documentos.py` e migração 0016;
   - confira regra do DV, normalização e extração (CPF nunca guardado).
7. **Integrações sem chave**
   - arquivos: `ingestion/cgu_download.py`, `ingestion/transferegov.py`, `ingestion/http.py` (`download`);
   - confira hosts e redirecionamentos, limites de tamanho, colunas bancárias nunca pedidas e parsing monetário.
8. **Adaptadores de IA**
   - arquivo: `ia/provedores.py` (OpenAI e Gemini);
   - confira `store: false`, ausência de ferramentas e que os erros não vazam conteúdo.
9. **CSP com nonce e portal indexável**
   - arquivos: `apps/web/src/proxy.ts`, `robots.ts`, `sitemap.ts`;
   - confira se alguma rota privada fica indexável e se alguma resposta sai sem CSP.
