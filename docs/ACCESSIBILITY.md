# Auditoria de Acessibilidade (WCAG 2.2 AA) — Redesign VirtusGov

**Data:** 2026-11-24  
**Padrão alvo:** WCAG 2.2 Nível AA (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`)  
**Ferramenta de validação automatizada:** `@axe-core/playwright` em temas claro e escuro

---

## 1. Contraste e percepção visual
- **Texto principal:** `#0A1628` sobre `#FFFFFF` (> 16:1 no claro); `#EAF0F7` sobre `#0E192B` (> 14:1 no escuro).
- **Texto secundário (`--muted-foreground`):** `#47586E` (> 6,5:1 no claro); `#9BB0C9` (> 7,5:1 no escuro).
- **Cor primária (`--primary`):** `#07727E` (≥ 5,4:1 com texto branco e sobre `#F6F8FB` no claro); `#2DD4BF` (> 10:1 sobre `#0E192B` e com texto `#070E1A` no escuro).
- **Controles de formulário (`--input`):** `#76889E` (≥ 3,3:1 no claro) e `#5D789B` (≥ 3,6:1 no escuro), atendendo WCAG 1.4.11.
- **Sinais semânticos:** badges e alertas nunca dependem apenas de cor — combinam texto legível (`text-foreground`), borda e ícone.

## 2. Correções detectadas e resolvidas pelo axe-core durante o redesign
1. **Portal público (`portal-organizacao.tsx`):** `opacity-85` sobre texto branco em fundo `#087e8b` reduziu o contraste abaixo de 4,5:1. Removida a opacidade para manter contraste pleno calculado por `avaliarCor()`.
2. **Símbolo isolado (`marca.tsx`):** `span[aria-label]` sem `role="img"` violava `aria-prohibited-attr`. Adicionado `role="img"` à variante `simbolo`/`compacta`.

## 3. Teclado, foco, gráficos e movimento
- **Skip link:** primeiro Tab foca `"Pular para o conteúdo"` -> `main#conteudo`.
- **Foco visível:** `:focus-visible` global com anel de 2px em `--focus-ring`; tabelas roláveis usam `outline-offset: -2px` para evitar recorte.
- **Gráficos ECharts:** todos possuem `aria-hidden="true"` acompanhados de tabela HTML semântica equivalente com os mesmos valores exatos.
- **Movimento reduzido:** `@media (prefers-reduced-motion: reduce)` desativa transições/animações CSS e `echarts` consulta `matchMedia("(prefers-reduced-motion: reduce)")` antes de animar.
- **Responsividade:** zero rolagem horizontal verificada em 1440, 768, 390 e 360 px.
