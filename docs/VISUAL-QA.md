# Relatório de QA Visual e Validação Automatizada — Redesign VirtusGov

**Data:** 2026-11-24  
**Branch:** `redesign-virtusgov`  
**Capturas comparativas:**
- Antes (baseline): `docs/capturas/redesign/antes/`
- Depois (redesign final): `docs/capturas/redesign/depois/`

---

## 1. Matriz de validação visual em navegador real (Chromium)

Todas as telas principais foram renderizadas em produção local (`next build` + `next start`) com fixtures rotuladas `FIXTURE/SINTÉTICO`, inspecionadas visualmente e auditadas com `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa`):

| Tela / fluxo | Temas | Larguras verificadas | Estouro horizontal | Violações graves axe-core |
|---|---|---|---|---|
| `/entrar` (Autenticação) | Claro, Escuro | 1440, 390 | `0 px` | 0 |
| `/painel` (Painel executivo 3 níveis) | Claro, Escuro | 1440, 768, 390 | `0 px` | 0 |
| `/emendas` e `/emendas/[id]` | Claro, Escuro | 1440, 768, 390 | `0 px` | 0 |
| `/dossies/[id]?aba=relatorio` | Claro, Escuro | 1440 | `0 px` | 0 |
| `/compras?termo=papel` | Claro, Escuro | 1440, 768, 390 | `0 px` | 0 |
| `/integracoes` | Claro | 1440 | `0 px` | 0 |
| `/configuracoes` | Claro, Escuro | 1440, 768 | `0 px` | 0 |
| `/portal/[slug]/[publicacao]` | Claro, Escuro | 1440, 390 | `0 px` | 0 |
| `/assistente` | Claro | 1440 | `0 px` | 0 |
| `/design-system` (Vitrine interna) | Claro, Escuro | 1440 | `0 px` | 0 |

---

## 2. Defeitos encontrados durante o QA iterativo e corrigidos

1. **Contraste no cabeçalho do portal público (`portal-organizacao.tsx`):** `opacity-85` reduzia contraste abaixo de 4,5:1 sobre `#087e8b` → removida a opacidade para manter contraste pleno calculado por `avaliarCor()`.
2. **Atributo ARIA no símbolo isolado (`marca.tsx`):** `span[aria-label]` sem `role="img"` violava `aria-prohibited-attr` → adicionado `role="img"`.
3. **Nome acessível composto da marca (`marca.tsx`):** `<span>VirtusGov</span><span>Intelligence</span>` sem espaço literal gerava `label-content-name-mismatch` contra `aria-label="VirtusGov Intelligence — Visão geral"` → inserido espaço explícito `{" "}`.
4. **Truncamento no seletor de exercício (`seletor-exercicio.tsx`):** `"Todos os exercícios"` cortava 1 caractere em `lg:w-44` → ampliado para `lg:w-48`.
5. **Acabamento de borda superior em KPIs (`indicador-financeiro.tsx`, `valores-separados.tsx`):** `border-t-2` afilava nas curvas `rounded-xl` → substituído por barra interna `before:h-[2.5px]` com `overflow-hidden`.
6. **Overflow mobile em `/transferencias-especiais` (`consulta-planos.tsx`):** botão `"CNPJ da organização: ..."` excedia 28 px em 360 px → aplicada quebra responsiva (`h-auto min-h-10 max-w-full whitespace-normal py-2 text-left`).
7. **Alvo de toque parcialmente ocluído em `/fiscal` (`tabela-dados.tsx`):** padding vertical ampliado deslocou a linha anterior do botão `"Série"` para sob o cabeçalho fixo ao rolar para `#fiscal-serie` → restaurado `py-2.5` denso nas células.

---

## 3. Comandos executados e resultados reais

1. `pnpm --filter web lint` (`eslint --max-warnings=0 .`) → **aprovado (0 erros, 0 avisos)**.
2. `pnpm --filter web typecheck` (`next typegen && tsc --noEmit`) → **aprovado (0 erros)**.
3. `pnpm --filter web build` (Next.js 16.4.6 Turbopack) → **aprovado** (35 rotas compiladas, fontes Google auto-hospedadas em `'self'`, manifesto PWA e ícones gerados).
4. **Suíte Playwright completa (`PW_CHANNEL=chrome`, build de produção local sem credenciais da API real):**
   - Execução completa (533 testes): **295 aprovados, 2 falhas iniciais, 236 pulados** (blocos `(API real)` pulados por ausência de `E2E_EMAIL`/`E2E_SENHA`, conforme esperado).
   - Após correção dos 2 casos (`fiscal.spec.ts` e `transferencias-especiais.spec.ts`) e novo build: reexecução de `e2e/fiscal.spec.ts` e `e2e/transferencias-especiais.spec.ts` → **11 aprovados, 0 falhas, 12 pulados**.
   - **Não executados nesta rodada:** blocos `(API real)` (dependem de banco PostgreSQL 17 + API FastAPI + credenciais locais).
