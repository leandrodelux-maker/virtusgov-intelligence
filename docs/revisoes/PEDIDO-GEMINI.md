# Pedido de revisão visual independente — Gemini (Antigravity)
**Data:** 24/11/2026 · **Etapas:** 05, 06, 08, 14 (`REVISOES.md`). As demais telas (07, 09–13) podem ser avaliadas como bônus · **Branch:** `etapa-15` (HEAD `6450f5b`)

Copie o bloco abaixo inteiro para o Gemini no Antigravity, com a pasta `D:\GITHUB\VIRTUS-GESTAO-PUBLICA` aberta.

---

Você é o revisor de interface e experiência do VirtusGov Intelligence, uma plataforma de inteligência sobre recursos públicos usada por equipes de prefeituras e fundos de saúde. Leia `ESPECIFICACAO.md`, `docs/HANDOFF-GEMINI.md`, `STATUS.md` e os READMEs de `docs/capturas/`.

**Regras:**
- Escreva em português do Brasil.
- **Não modifique arquitetura, autenticação, contratos de API (`packages/contracts`) nem `apps/api`.**
- Não invente dados nem altere valores oficiais.
- Não leia nem copie arquivos `.env`.
- Não faça push nem deploy.

Nesta rodada, só revise e proponha; não implemente.

**O que revisar:**

| Etapa | Telas (`apps/web`) | Capturas |
|---|---|---|
| 05 — interface base | shell (barra lateral, busca Ctrl+K, seletores, tema), `/painel`, `/emendas`, `/emendas/[id]`, `/municipios`, `/integracoes` | `docs/capturas/etapa-05/` |
| 06 — dossiês | `/dossies`, `/dossies/[id]` (abas documentos, plano, elegibilidade, execução, relatório) | `docs/capturas/etapa-06/` |
| 08 — compras | `/compras`, `/compras/contratacoes` | `docs/capturas/etapa-08-13/` |
| 14 — SaaS | `/configuracoes`, `/configuracoes/publicacoes`, `/administracao`, `/portal/[slug]`, `/solicitar-acesso` | `docs/capturas/etapa-12-14/` |

**Para cada tela:**
- **Larguras e entrada:** 1440, 768 e 360 px; teclado (ordem e foco visível); contraste AA nos temas claro e escuro.
- **Conteúdo:** hierarquia, densidade, tabelas e filtros, gráficos (sempre com alternativa em tabela).
- **Estados:** vazio, carregando e erro.
- **Transparência:** fonte, cobertura e data visíveis; avisos que não podem sumir (pagamento ≠ saldo; IA não autoriza despesas; "nada a declarar" ≠ certidão).

**Como abrir com dados** (escolha um caminho):
1. **Dados sintéticos interativos (recomendado).** As specs Playwright têm uma API simulada no navegador, com fixtures rotuladas FIXTURE/SINTÉTICO. Rode em modo interativo:
   ```sh
   pnpm install
   pnpm --filter web build && pnpm --filter web start   # http://localhost:3000
   cd apps/web
   E2E_BASE_URL=http://localhost:3000 PW_CHANNEL=chrome npx playwright test e2e/compras.spec.ts --ui
   ```
   Specs com API simulada: `compras.spec.ts` (08), `configuracoes.spec.ts`, `publicacoes-portal.spec.ts` e `administracao.spec.ts` (14), além de `fornecedores`, `fiscal`, `importacoes`, `alertas` e `assistente-ia` (bônus). Os blocos "(API real)" são pulados sem credenciais, como esperado.
2. **Ambiente local com a API real** (necessário para as etapas **05** e **06**, cujas specs só usam a API real). Siga `docs/DESENVOLVIMENTO.md`.
   - Dados públicos reais: IBGE, PNCP e SICONFI de Moiporá.
   - Peça à equipe um usuário numa **organização sintética de revisão** (ex.: "Organização de Revisão (SINTÉTICO)"). Nela você pode criar dossiês e documentos de teste à vontade.
   - **Não crie nem altere dados da organização piloto (FMS Moiporá).**

**Entrega.** Salve `docs/revisoes/relatorio-gemini-2026-MM-DD.md` com uma tabela de propostas. Para cada proposta:
- tela e largura;
- problema;
- evidência: captura e passos;
- severidade (bloqueia uso, acessibilidade, consistência, polimento);
- proposta;
- critério de aceite verificável.

Inclua também a lista do que **não** deve mudar, por ser regra do domínio ou de segurança.

Depois da aprovação humana, refinamentos **apenas visuais** em branch separada (`revisao-gemini-...`), com `pnpm lint`, `pnpm typecheck` e a suíte Playwright passando.

---

## Depois da revisão
Avise o Claude Code com o caminho do relatório. Ele confere cada proposta contra as regras do domínio e de acessibilidade e integra só o que for aprovado.

---

## Adendo — etapa 16 (24/11/2026, branch `etapa-16`)
Telas novas ou alteradas para revisão visual e de acessibilidade:
- verificação em duas etapas com **código de recuperação** e tela de segurança da conta (gerar, copiar e baixar códigos);
- **Administração**: aba Usuários (busca e "carregar mais") e faturas por organização;
- **Configurações**: endereço do portal, logo, exportação em segundo plano e publicações com "preparada por" e "revisada por";
- **Emendas**: filtro por código, repasses por favorecido e planos de ação do Transferegov, com dados reais de GO no banco dev;
- **Dossiê**: exclusão de documento com motivo e data de expurgo;
- **Portal público** indexável: título, descrição e Open Graph;
- campos de **CNPJ alfanumérico** (máscara `12.ABC.345/01DE-35`).
