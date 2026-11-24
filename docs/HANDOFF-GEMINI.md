# Handoff para refinamento visual Gemini (preliminar)
Estado: autenticação (etapa 02) e shell + dashboards (etapa 05) implementados; validados por E2E real (42 testes).

## Identidade visual (tokens em `apps/web/src/app/globals.css`)
- Navy `#0B1424` / `#1A304C`, teal `#087E8B`, destaque `#36D4BD`, fundo claro `#F1F5F9`.
- Tokens semânticos: background, foreground, surface, surface-muted, border, muted-foreground,
  primary, accent, sidebar, success, warning, danger, focus-ring; raio base 0.375rem.
- Tema claro padrão; classe `.dark` para tema escuro. Algarismos tabulares no `body`.

## Páginas
| Rota | Estado |
|---|---|
| `/` | redireciona: com cookie de sessão → `/painel`; sem → `/entrar` |
| `/entrar`, `/recuperar-senha`, `/redefinir-senha`, `/convite`, `/verificacao`, `/seguranca/mfa`, `/selecionar-organizacao` | layout de autenticação em duas colunas (identidade navy + formulário); coluna única no mobile |
| `/painel` | **Visão geral** dentro do shell: contagens reais (`/visao-geral`), fontes, valores da organização por fase, atalhos |
| `/emendas` | Radar: filtros na URL, TanStack Table v9, cursor ("Carregar mais"), Exportar CSV, buscas salvas, estado vazio explicando a CGU pendente |
| `/emendas/[id]` | Detalhe: valores CGU, tabela + gráfico ECharts por fase (alternativa tabular), linha do tempo, saldo com observação, proveniência |
| `/municipios`, `/municipios/[codigo]` | Busca (debounce 300 ms, UF), proveniência IBGE |
| `/integracoes` | Central: 12 fontes, badges com texto, histórico em gaveta, sincronizar (admin, com confirmação) |
| `/dossies`, `/dossies/[id]` | Lista + diálogo; detalhe com abas acessíveis (documentos com upload e progresso, plano, elegibilidade com evidência, execução, relatório com ressalvas e valores separados — sem saldo) |
| `/compras`, `/compras/contratacoes` | Pesquisa de preços (grupos por unidade, outliers justificados, metodologia, CSV) e contratações PNCP |
| `/fornecedores` | CNPJ com DV, sanções por CNPJ, comprovante "nada a declarar ≠ certidão", status da fonte |
| `/fiscal` | RREO por exercício/bimestre/anexo, unidade, per capita com população do exercício, série (ECharts + tabela), entregas |
| `/integracoes/importacoes`, `/integracoes/importacoes/[id]` | Envio CSV, mapeamento, relatório de validação, revisão humana com nota |
| `/assistente` | Pergunta (dossiê opcional), resposta com verificações, citações, lacunas, alertas e custo; histórico e revisão; política e orçamento |
| `/configuracoes`, `/configuracoes/publicacoes` | Assinatura e uso, faturas, marca, implantação, exportação, encerramento; publicações com projeção e quatro olhos |
| `/administracao` | Planos, organizações (plano, status, faturas, encerramento), solicitações, operação |
| `/portal/[slug]`, `/portal/[slug]/[publicacao]`, `/solicitar-acesso` (públicas) | Portal com marca da organização; solicitação institucional |
| `/alertas` (abas eventos/assinaturas/entregas), `/relatorios`, `/alertas/descadastrar` (pública) | Opt-in, WhatsApp desligado com motivo, registro de entregas, relatório por período com fontes e hash |
| `/convenios`, `/convenios/[id]` | Filtros na URL, selo de dias até o fim da vigência, alerta de datas incoerentes, valores separados, linha do tempo |

**Shell** (`apps/web/src/components/shell/`): sidebar recolhível (gaveta < 1024 px), módulos futuros desabilitados "Em breve", breadcrumb, busca global + command palette (Ctrl/Cmd+K, cmdk), seletor de exercício (`?ano=`), seletor de organização, tema claro/escuro/sistema sem flash, menu do usuário, "Pular para o conteúdo". Diálogos com `<dialog>` nativo.

Componentes base em `apps/web/src/components/ui/` (button, input, label, field-error, alert, text-field, password-field) no estilo shadcn/ui. Tokens novos: `--input` (borda ≥ 3:1) e `--primary-hover` (contraste AA no hover).

## Capturas
- Etapa 02 (fluxo real): `docs/capturas/etapa-02/`.
- Etapa 05 (API simulada; telas com fixture marcadas "FIXTURE"): `docs/capturas/etapa-05/` — visão geral (claro/escuro), radar vazio, detalhe de emenda 360 px, central de integrações, gaveta mobile, municípios.
- Etapas 08–11 e 13: `docs/capturas/etapa-08-13/` (README com a lista).
- Etapas 06/07 (API simulada, "FIXTURE"): `docs/capturas/etapa-06/` — dossiês (lista, diálogo, documentos, elegibilidade, relatório claro/escuro, leitor) e convênios (lista, vazio, datas incoerentes).

## Pontos de melhoria visual sugeridos
- Tipografia final (P7) — hoje fonte do sistema.
- Tabela do radar em telas estreitas rola dentro de região focável (a página não rola horizontalmente); avaliar visão em cartões no mobile.
- Token `--primary` claro ajustado para `#077A87` (contraste AA sobre o fundo); `#087E8B` mantido na marca e no foco.
- Falta `favicon.ico`.
- Trilha de três níveis truncada no detalhe do lote de importação em 1440 px.
- Etapas 12 e 14: `docs/capturas/etapa-12-14/` (assistente IA, configurações, publicações, portal público, solicitação de acesso, administração SaaS). Pontos a revisar: densidade da resposta da IA, barras de uso, zona de perigo do encerramento, portal com cor da organização (contraste automático branco/preto).
- Capturas de página inteira mostram faixa vazia acima do cabeçalho fixo (artefato da captura; conferir no navegador).
- Dossiê: a API não devolve o conteúdo do plano/metas/lançamentos; as abas mostram só o registrado na sessão e avisam isso (limitação de contrato, não visual).
- `/seguranca/mfa` usa o layout de autenticação mesmo quando aberta do painel (até existir o shell da etapa 05).
- QR code do MFA não implementado (sem dependência nova); hoje mostra a chave em blocos e o link `otpauth:`.

## Execução local
Ver `DESENVOLVIMENTO.md` (`pnpm --filter web dev`, API em `uv run uvicorn --factory virtusgov.api.app:create_app`).

## Restrições
Não alterar regras de negócio, autenticação, contratos de API nem valores oficiais. Sem dados fictícios.
