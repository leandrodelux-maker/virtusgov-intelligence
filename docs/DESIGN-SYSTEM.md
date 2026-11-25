# Design System — VirtusGov Intelligence v2.0

**Data:** 2026-11-24  
**Vitrine interativa:** `/design-system` (disponível em desenvolvimento e para `admin_plataforma`)  
**Arquivos centrais:** `apps/web/src/app/globals.css`, `apps/web/src/app/layout.tsx`, `apps/web/src/components/ui/*`

---

## 1. Arquitetura de tokens

Todos os componentes consomem tokens semânticos definidos em `apps/web/src/app/globals.css` e expostos ao Tailwind CSS v4 via `@theme inline`. Nenhuma cor literal é espalhada pelos módulos.

### Superfícies e hierarquia de elevação
| Token | Claro | Escuro | Uso |
|---|---|---|---|
| `--background` | `#F6F8FB` | `#070E1A` | Canvas geral da aplicação |
| `--surface` | `#FFFFFF` | `#0E192B` | Cartões, tabelas, painéis analíticos |
| `--surface-elevated` | `#FFFFFF` | `#132238` | Modais, gavetas, popovers, busca global |
| `--surface-subtle` | `#F8FAFC` | `#0B1526` | Cabeçalhos de tabela, rodapés internos, sub-blocos |
| `--surface-muted` | `#EDF2F7` | `#182942` | Hover sutil, fundos de badges neutros, skeletons |
| `--border` | `#DFE6EF` | `#223654` | Divisores estruturais suaves |
| `--input` | `#76889E` | `#5D789B` | Contorno de inputs/selects (contraste ≥ 3,3:1 — WCAG 1.4.11) |

### Cores institucionais e semânticas
| Token | Claro | Escuro | Contraste AA |
|---|---|---|---|
| `--foreground` | `#0A1628` | `#EAF0F7` | > 15:1 sobre `--surface` |
| `--muted-foreground` | `#47586E` | `#9BB0C9` | > 6,5:1 sobre `--surface` |
| `--primary` | `#07727E` | `#2DD4BF` | ≥ 5,4:1 (claro) / > 10:1 (escuro) |
| `--sidebar` | `#08101E` | `#050B14` | Navegação institucional escura |
| `--success` | `#16794B` | `#3DD68C` | Status ativo / conferido |
| `--warning` | `#9A5B00` | `#F5B841` | Ressalva / revisão / atenção |
| `--danger` | `#B42318` | `#FF7A6E` | Erro / ação crítica |

### Paleta de visualização de dados (`--chart-1` a `--chart-6`)
Coordenada entre temas claro e escuro para leitura de séries orçamentárias e estatísticas sem fadiga visual.

---

## 2. Tipografia

Carregada com `next/font/google` em `apps/web/src/app/layout.tsx` (100% auto-hospedada em `'self'`, sem violações da CSP `font-src 'self' data:`):

- **Display (`--font-display`):** `Plus Jakarta Sans` (500, 600, 700, 800) — títulos `h1`–`h3`, cifras de KPIs executivos, wordmark.
- **Interface (`--font-sans`):** `Inter` (400, 500, 600, 700) — corpo, tabelas densas, formulários, navegação; `font-feature-settings: "tnum" 1` ativo globalmente para alinhamento vertical de valores monetários.
- **Técnica (`--font-mono`):** `JetBrains Mono` (400, 500, 600) — códigos de emenda, CNPJ, IBGE, hashes SHA-256, atalhos de teclado.

---

## 3. Catálogo de componentes principais

- **`IndicadorFinanceiro`** (`components/ui/indicador-financeiro.tsx`): cartão executivo de métrica com borda superior de acento semântico, ícone contextual, valor tabular e estilização explícita para `ausente` (`"Não informado"`).
- **`CartaoAnalitico`** (`components/ui/cartao-analitico.tsx`): contêiner estruturado para gráficos, matrizes e blocos de dados com cabeçalho, corpo e rodapé de proveniência.
- **`TabelaDados`** (`components/ui/tabela-dados.tsx`): tabela TanStack v9 com legenda fora do scroll, região rolável focável por teclado, sombra direcional CSS pura (`sombra-rolagem-x`) e alinhamento numérico automático.
- **`ListaAbas` / `PainelAba`** (`components/ui/abas.tsx`): abas WAI-ARIA adaptativas (pílulas em telas estreitas, sublinhado clássico em `xl+`).
- **`Dialogo` / `RodapeDialogo`** (`components/ui/dialogo.tsx`): `<dialog>` nativo com backdrop suave, foco preso e rodapé sticky com ordem `[Cancelar] [Confirmar]`.
- **`Button`, `Input`, `Select`, `Textarea`, `Badge`, `Alert`, `Suspenso`**: primitivos consistentes com raios `rounded-lg`/`rounded-xl`, elevação sutil e proteção `prefers-reduced-motion`.
