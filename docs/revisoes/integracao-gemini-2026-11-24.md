# Integração da revisão visual do Gemini (24/11/2026)
- **Relatório de origem:** `docs/revisoes/relatorio-gemini-2026-11-24.md` (REV-01 a REV-23).
- **Branch:** `revisao-gemini-2026-11-24`, a partir de `etapa-16` (`410f05e`).
- **Autorização:** pedido do usuário "Valide e execute a revisão do Gemini" (24/11/2026).
- **Escopo:** só `apps/web`. Nenhuma alteração em `apps/api`, `packages/contracts`, autenticação ou arquitetura.

## Como cada proposta foi validada
Cada item foi conferido no código atual antes de ser implementado: arquivo, linha e comportamento descrito. Resultado:
- **20 confirmadas** como descritas;
- **2 aceitas com ajuste** (REV-01 e REV-09);
- **1 recusada em parte** (REV-22, item 3).

Itens marcados como opcionais pelo próprio revisor ficaram de fora e estão listados no fim.

| ID | Validação no código | Decisão | O que foi feito |
|---|---|---|---|
| REV-01 | Botões ficam dentro da área rolável do diálogo, sem rodapé fixo. O diálogo **rola**, então não bloqueia o uso de fato | Aceita com ajuste: severidade real é consistência/usabilidade | `RodapeDialogo` (sticky no fim da área rolável) em `ui/dialogo.tsx`, mantendo os botões dentro do `<form>`; no celular o diálogo usa até 90dvh. Aplicado a `DialogoConfirmacao`, novo dossiê, sincronizar, salvar busca, excluir assinatura, gaveta de planos e de assinatura |
| REV-02 | `semCabecalho` ocultava o "Fechar"; `<kbd>Esc</kbd>` some abaixo de `sm` | Aceita | Botão "Fechar busca" (36 px) na paleta; dicas ↑ ↓ / Enter / Esc só a partir de `sm` |
| REV-03 | Moldura com `overflow-hidden` cortava o anel de foco (offset +2 px); `<caption>` rolava junto com a tabela larga | Aceita | Legenda visível fora da área rolável (`aria-hidden`, sem elementos interativos) e `<caption>` oculta preservada para leitores de tela. Anel de foco interno (`-2px`) e sombra lateral só com CSS (`sombra-rolagem-x`) indicando colunas fora da vista. Mesmo tratamento no histórico de execuções |
| REV-04 | `focus:outline-none` + `focus-visible:outline-2` deixava `outline-style: none` (Tailwind v4); sem `scroll-padding-top` | Aceita | Painel de aba e caixa de ressalvas usam a regra global de `:focus-visible`; `scroll-padding-top: 4.5rem` no `html`; `scroll-mt-20` nos alvos de foco programático |
| REV-05 | Item selecionado só com `bg-surface-muted` (1,17:1 e 1,26:1) | Aceita | Barra lateral `inset 3px var(--primary)`, fundo `primary/10` e ícone na cor primária |
| REV-06 | O cartão excluído desmonta e o foco vai para o `<body>`; botão neutro | Aceita | Foco vai para o aviso com a data de expurgo (`tabIndex=-1`, `scroll-mt-20`); botão "Excluir documento…" em vermelho. Texto explícito e confirmação continuam |
| REV-07 | `SeletorExercicio` branco sobre a gaveta escura | Aceita | `variante="gaveta"` (cores da barra lateral, `color-scheme: dark`); `Select` ganhou `classeCampo`/`classeIcone` |
| REV-08 | Em 768 px a trilha ficava com cerca de 156 px; organização oculta abaixo de `lg`; `/transferencias-especiais/[id]` caía em "Detalhe" | Aceita (item 2 adaptado) | Busca `md:w-40 lg:w-56`, exercício `md:w-36 lg:w-48`, trilha "Plano de ação". Em vez de mais um controle no cabeçalho, a **organização ativa aparece no menu do usuário** (cabe em qualquer largura) |
| REV-09 | **Premissa parcialmente incorreta:** o ano não filtra só o radar de emendas; também é o padrão das telas fiscal e de novo dossiê | Aceita com ajuste | O seletor some só onde o ano não tem efeito (configurações, administração, integrações, assistente); o `title` passou a descrever o efeito real |
| REV-10 | Abas com `flex-wrap` deixavam o sublinhado no meio das linhas; links de compras quebravam em 360 px | Aceita | Abaixo de `xl`, abas em "pílulas" com borda própria (sublinhado só em `xl+`, quando cabem numa linha); navegação de compras em 2 colunas iguais no celular |
| REV-11 | Ordem dos botões divergente entre diálogos | Aceita | Padrão único `[Cancelar (secondary)] [Ação]` à direita, via `RodapeDialogo`; foco inicial em "Cancelar" nas ações de perigo mantido |
| REV-12 | Borda e espaçamento duplicados no rodapé da aba Usuários | Aceita | Rodapé sem moldura própria (o `TabelaDados` já emoldura) |
| REV-13 | Grade de 4 colunas dentro da gaveta de 672 px; rótulo de pagamento no cancelamento | Aceita | `ResumoAssinatura compacto` (2 colunas) na gaveta; rótulo e ajuda próprios para cancelamento de fatura |
| REV-14 | Atalho `ghost` parecia texto; `aria-pressed` sem efeito visual; erro do IBGE não limpava ao digitar | Aceita | Botão `secondary` com estado ativo (`aria-pressed:` borda e fundo primários), texto "Usar município da organização…", erro limpo ao corrigir. **Ajuste após teste:** o texto maior estourava 22 px em 360 px; o atalho agora encolhe e quebra linha |
| REV-15 | `<Input type="file">` truncava em 360 px; prévia em `bg-surface` | Aceita (itens 1 e 2) | Campo no mesmo padrão do upload de documentos; prévia em fundo branco |
| REV-16 | Sem estado de erro (caía no formulário); ajuda mandava perguntar o slug que a sessão já tem | Aceita | `EstadoErro` com "Tentar novamente" quando a situação da conta não carrega; ajuda "Digite exatamente: {slug}", **sem preencher o campo** |
| REV-17 | 6 campos de CNPJ (o relatório citou 4) sem exemplo alfanumérico; o do novo dossiê nem mencionava letras | Aceita | Ajuda com o exemplo oficial `12.ABC.345/01DE-35` nos 6 campos (emendas, novo dossiê, solicitar acesso, fornecedores, convênios e transferências especiais) |
| REV-18 | Rodapé do login supunha administrador; "Já guardei os códigos" descartava os códigos com um clique | Aceita (itens 1 e 2) | Rodapé válido também para quem pede o primeiro acesso; concluir exige marcar "Copiei ou baixei os códigos…" |
| REV-19 | Grades `gap-px bg-border` com contagem ímpar deixavam vão cinza | Aceita | A última célula ocupa a linha quando sobraria vão (`last-child:nth-child(odd)`, só nas larguras de 2 colunas); mediana dos preços com 2 colunas abaixo de `xl` |
| REV-20 | "·" solto no painel e no portal; "Portal público" repetido; portal sem alternador de tema | Aceita (itens 1–3) | Separadores viraram espaçamento flex; o cabeçalho da organização mostra só o tipo; `AlternarTema` no cabeçalho público |
| REV-21 | Status crus da fila (o relatório viu `done`, que só existe na **fixture**; o contrato real é `queued`, `running`, `succeeded`, `dead`, `cancelled`); plural "(es)"; resumo sem destaque | Aceita | Rótulos em português com fallback; plurais corretos (também "convite pendente"); `Alert` quando há indicador acima do limite; grade `xl:grid-cols-4`. **Fixture corrigida** para `succeeded` (espelha o CHECK da migração 0001) |
| REV-22 | Legenda repetia as 4 descrições do formulário; descrição fora do `<label>` não marcava a opção | Aceita (itens 1 e 2); **item 3 recusado** | Legenda compacta (selos + contagens) com as descrições num bloco recolhível; matriz antes do formulário. A descrição virou um segundo `<label>` do mesmo rádio, e o nome acessível continua só o rótulo (`aria-labelledby`). **Item 3 recusado:** os `<h3>` de metas e itens já ficam abaixo do `<h2>` do plano de trabalho, sem salto de nível |
| REV-23 | Todos os 5 pontos conferidos (inclusive o espaço duplo em "Nenhum município  na base") | Aceita | Identificação da emenda em 2 colunas no celular; `EstadoVazio` no plano de ação; "Limpar filtros" em municípios e organizações; motivo curto visível na central de integrações (completo em `aria-describedby`); ícone no aviso de 80%; chips com 28 px; `icon.svg` e `favicon.ico` derivados do símbolo da marca |

## Fora desta rodada (opcionais no relatório)
- **REV-15, item 3:** logo dentro da prévia do cabeçalho do portal.
- **REV-18, item 3:** trazer `/seguranca/mfa` para dentro do shell. O próprio revisor sugeriu avaliar numa etapa futura.
- **REV-20, item 4:** `openGraph.images` do portal. A rota pública da logo existe, mas `/api` responde `noindex`; avaliar junto com o domínio de produção.

## O que não mudou (seção 4 do relatório, conferida)
Continuam iguais:
- fases não somadas e saldo não inferido;
- ausência ≠ zero;
- avisos obrigatórios;
- quatro olhos;
- exclusão lógica com motivo;
- CSP com nonce;
- `noindex` na área autenticada.

Nenhuma regra de domínio ou segurança foi tocada.

## Verificação (executada em 24/11/2026)
- **Lint e tipos:** `pnpm --filter web lint` e `pnpm --filter web typecheck` saíram com 0.
- **Build:** `pnpm --filter web build` saiu com 0.
- **Suíte Playwright completa**, com o build de produção, API real (banco dev) e API simulada:
  - **533 testes: 436 aprovados, 97 pulados, 0 falhas** (17,4 min);
  - antes da revisão eram 517 testes: 427 aprovados e 90 pulados;
  - os pulados são os mesmos de sempre: testes que dependem de credencial ou fonte externa e os casos do projeto mobile que a spec nova não repete.
- **Falha real achada pela spec nova e corrigida:** o atalho "Usar município da organização…" estourava 22 px em 360 px (a base do botão tem `shrink-0`). Agora ele encolhe e quebra linha.
- **Capturas do "depois":** `docs/capturas/revisao-gemini/` (API simulada, dados FIXTURE).
- `e2e/revisao-visual.spec.ts`: critérios de aceite em 360, 768 e 1440 px, com API simulada:
  - paleta;
  - rodapé dos diálogos em 360×640 e 360×420;
  - legenda e foco das tabelas;
  - abas;
  - navegação de compras;
  - atalho do município;
  - grades sem vão;
  - favicon.
- Specs existentes ajustadas aos textos novos:
  - `administracao` (plural e status traduzidos);
  - `compras` ("Usar município…");
  - `recuperacao-mfa` (confirmação antes de concluir).
