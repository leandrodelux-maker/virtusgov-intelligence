# Transferegov: transferências especiais ("emendas PIX")
**Status:** contrato verificado em 24/11/2026 com o OpenAPI real (versão 11.2.0) e consultas reais; **integração real validada**, com carga de Goiás no banco de desenvolvimento. API pública, sem chave.

## Contrato
- **Base:** `https://api.transferegov.gestao.gov.br/transferenciasespeciais/`. É uma API PostgREST: filtros `campo=eq.valor`, `in.(…)`, `ilike`, mais `select`, `order`, `limit` e `offset`.
- **Documentação oficial:** https://docs.api.transferegov.gestao.gov.br/transferenciasespeciais/.
- **Novidades do órgão:** https://www.gov.br/transferegov/pt-br/ferramentas-gestao/api-de-dados-abertos-transferegov.br. Em 19/11/2026, a página anunciava entregas até 2027.

| Recurso | Filtro usado | Colunas pedidas |
|---|---|---|
| `plano_acao_especial` | `uf_beneficiario_plano_acao=eq.<UF>`, paginado por `id_plano_acao` (500 por página) | id, código, ano, emenda formatada, parlamentar, CNPJ, nome e UF do beneficiário, situação, modalidade, programação orçamentária, motivo de impedimento, custeio, investimento |
| `plano_trabalho_especial` | `id_plano_acao=in.(…)` (100 por requisição) | situação, início e fim da execução, prazo em meses, classificação orçamentária |
| `executor_especial` | `id_plano_acao=in.(…)` | CNPJ, nome, **objeto**, custeio, investimento |
| `meta_especial` | `id_executor=in.(…)` | sequencial, nome, descrição, unidade, quantidade, meses, valores da emenda e de recursos próprios |

**Minimização:** as colunas de banco, agência e conta (`*_banco_*`, `*_agencia_*`, `*_conta_*`) existem na fonte, mas **nunca são pedidas** (`select` explícito). O teste falha se alguma requisição as pedir. Na carga real, as chaves gravadas foram conferidas: nenhuma bancária.

**Valores** chegam como número JSON e são lidos como Decimal (nunca float).

**Código da emenda:** `202639000018-ADRIANO DO BALDY` vira `202639000018`, o mesmo formato de 12 dígitos do download da CGU. É isso que permite ligar plano e emenda.

## Carga real (24/11/2026, banco de desenvolvimento, recorte GO)
- **Volume:** 2.290 planos de ação em 1 min 16 s.
- **Validação cruzada:** **2.284 (99,7%)** têm o mesmo código de uma emenda do download oficial da CGU.
- **Exemplos do Município de Moiporá (CNPJ 02.321.909/0001-77), todos reais:**
  - plano 93501/2026 (emenda 202639000018, Adriano do Baldy): aquisição de um caminhão-pipa, investimento de R$ 447.750,00;
  - plano 76850/2025: custeio de R$ 198.000,00, com 2 metas;
  - plano 65785/2024: recuperação de vias urbanas, 6 metas.

## Uso no sistema
- **Rotas:**
  - `GET /api/v1/transferencias-especiais`, com filtros CNPJ, UF, ano e código da emenda, e paginação por `apos`;
  - `GET /api/v1/transferencias-especiais/{plano_id}`, com plano de trabalho, executores (objeto) e metas;
  - no detalhe da emenda, `planos_acao_transferegov`.
- **Ressalva exibida:** o plano é declarado pelo ente no Transferegov; não comprova execução.
- **Agendamento:** semanal com `DADOS_ABERTOS_UFS`.
- **Execução manual:** `uv run python -m virtusgov.scripts.sincronizar transferegov --uf 52`.
- **Testes:**
  - `tests/db/test_transferegov.py`: PostgREST simulado com os nomes reais e valores sintéticos; cobre paginação, lotes, ausência de colunas bancárias, idempotência e rotas;
  - `tests/externo/test_dados_abertos_real.py`: consulta real com `limit=1`.

## Não integrado nesta etapa
Os módulos discricionárias e legais, fundo a fundo e TED do Transferegov ficam para depois. Eles têm APIs próprias em `api.transferegov.gestao.gov.br`, ainda não verificadas.
