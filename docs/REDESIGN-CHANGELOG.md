# Changelog do Master Redesign — VirtusGov Intelligence

**Data:** 2026-11-24  
**Branch:** `redesign-virtusgov` (a partir de `revisao-gemini-2026-11-24` / `fc91483`)  
**Escopo:** Exclusivamente frontend (`apps/web`), ativos de marca e documentação (`docs/`, `STATUS.md`). Nenhuma alteração em `apps/api`, `packages/contracts`, banco PostgreSQL 17, RLS, autenticação ou regras de domínio.

---

## Resumo das entregas

### 1. Identidade visual e branding
- Criado símbolo geométrico original **Prisma Meridiano** (`apps/web/src/components/marca.tsx`) com variantes `horizontal`/`padrao`, `vertical`, `sidebar`, `simbolo`/`compacta`, `monocromatica` e `documento`.
- Atualizados `apps/web/src/app/icon.svg` e `apps/web/src/app/favicon.ico` (16×16 e 32×32).
- Adicionados `apps/web/src/app/apple-icon.png`, `apps/web/public/icons/icon-192.png`, `apps/web/public/icons/icon-512.png` e `apps/web/src/app/manifest.ts`.
- Documentado em `docs/BRAND-GUIDELINES.md`.

### 2. Design System v2.0 e tipografia
- Configuradas fontes auto-hospedadas via `next/font/google` (`Plus Jakarta Sans`, `Inter`, `JetBrains Mono`) em `apps/web/src/app/layout.tsx`, preservando integralmente CSP `font-src 'self' data:`.
- Renovados todos os tokens semânticos claro/escuro, elevação e paleta de gráficos `--chart-1..6` em `apps/web/src/app/globals.css`.
- Refinados primitivos de UI (`button`, `input`, `select`, `textarea`, `badge`, `alert`, `abas`, `tabela-dados`, `dialogo`, `suspenso`, `dados/estados`).
- Criados novos componentes executivos: `IndicadorFinanceiro` (`components/ui/indicador-financeiro.tsx`) e `CartaoAnalitico` (`components/ui/cartao-analitico.tsx`).
- Criada vitrine interna `/design-system` (`app/(app)/design-system/page.tsx`, restrita a desenvolvimento ou `admin_plataforma`).
- Documentado em `docs/DESIGN-SYSTEM.md`.

### 3. Autenticação e navegação global
- Reconstruído `apps/web/src/app/(auth)/layout.tsx` com composição editorial assimétrica Midnight Navy, geometria meridiana sutil, pilares institucionais, alternância de tema e cartão elevado.
- Refinados `barra-lateral.tsx`, `navegacao-principal.tsx`, `cabecalho.tsx`, `seletor-exercicio.tsx`, `seletor-organizacao.tsx`, `menu-usuario.tsx`, `paleta-comandos.tsx`, `cabecalho-pagina.tsx` e `shell-autenticado.tsx`.

### 4. Painel executivo e visualização de dados
- Reconstruído `/painel` (`components/painel/visao-geral.tsx`) em 3 níveis voltados ao gestor público (Emendas da organização no topo → Gráfico comparativo de fases + Fluxos estratégicos → Base pública consolidada e Fontes oficiais), preservando 100% dos dados reais e regiões acessíveis.
- Elevados os gráficos ECharts (`grafico-fases.tsx`, `grafico-serie.tsx`) com tooltips interativos formatados em BRL/`%`, paleta semântica coordenada e alternativas tabulares.

### 5. Módulos operacionais e governança
- Refinamento visual coeso em Emendas (`detalhe-emenda.tsx`, `formulario-filtros.tsx`), Transferências Especiais (`consulta-planos.tsx`, corrigindo borda dupla no rodapé e overflow mobile), Dossiês (`valores-separados.tsx`, `aba-relatorio.tsx`), Compras/PNCP (`grupo-precos.tsx`, `pesquisa-precos.tsx`), Assistente IA (`resposta-ia.tsx`), Configurações (`resumo-assinatura.tsx`) e Portal Público (`portal-organizacao.tsx`, `(publico)/layout.tsx`).

### 6. Documentação e QA
- Criados `docs/DESIGN-AUDIT.md`, `docs/BRAND-GUIDELINES.md`, `docs/DESIGN-SYSTEM.md`, `docs/UI-UX-REDESIGN.md`, `docs/VISUAL-QA.md`, `docs/ACCESSIBILITY.md`, `docs/REDESIGN-CHANGELOG.md`.
- Capturas comparativas organizadas em `docs/capturas/redesign/antes/` e `docs/capturas/redesign/depois/`.
- Atualizados `docs/HANDOFF-CODEX.md` e `STATUS.md`.
