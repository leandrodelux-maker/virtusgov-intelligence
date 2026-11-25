# Redesign de UI/UX e Experiência de Produto — VirtusGov Intelligence

**Data:** 2026-11-24  
**Branch:** `redesign-virtusgov`

---

## 1. Transformação de experiência alcançada

### 1.1 Identidade e posicionamento nacional
- Substituição integral do símbolo genérico ("V em um quadrado") pelo símbolo geométrico original **Prisma Meridiano** (`apps/web/src/components/marca.tsx`, `icon.svg`, `favicon.ico`, `apple-icon.png`, `manifest.ts`).
- Adoção de tipografia dedicada e auto-hospedada (`Plus Jakarta Sans` + `Inter` + `JetBrains Mono`) com alinhamento tabular global para valores monetários e códigos oficiais.

### 1.2 Fluxo de entrada e segurança (`(auth)/layout.tsx`)
- Composição assimétrica editorial em Midnight Navy com geometria meridiana sutil, três pilares verificáveis de governança, alternância de tema direto na entrada e cartão elevado para os formulários de autenticação, MFA, recuperação e solicitação de acesso institucional.

### 1.3 Navegação executiva e busca global (`components/shell/*`)
- **Barra lateral executiva:** superfícies calibradas (`#08101E` / `#0F1C31`), destaque de item ativo com barra vertical teal e anel sutil, preservando o estado recolhido sem salto visual e todos os rótulos/atalhos testados.
- **Cabeçalho translúcido:** trilha de navegação limpa, gatilho `Ctrl+K` com visual integrado de comando e seletores de contexto (exercício e organização) harmonizados sem aparência de linha de campos de formulário.
- **Paleta de comandos (`Ctrl+K`):** modal elevado com cabeçalho diferenciado, foco visível e suporte completo a teclado e toque.

### 1.4 Painel Executivo (`/painel`)
Reconstrução em **três níveis orientados ao gestor público**, utilizando exclusivamente dados reais de `GET /api/v1/visao-geral` e `GET /api/v1/integracoes`:
1. **Nível 1 — Visão estratégica da organização:** emendas vinculadas, documentos e fases financeiras (`Empenhado`, `Liquidado`, `Pago`) promovidos para o topo da tela com cartões `IndicadorFinanceiro` e ressalvas de governança.
2. **Nível 2 — Leitura analítica e operação:** gráfico horizontal ECharts comparativo entre fases (com tooltip em BRL e tabela acessível equivalente) lado a lado com a central de **Fluxos estratégicos** (Emendas, Dossiês, Compras/PNCP, Inteligência Fiscal, Assistente IA, Município).
3. **Nível 3 — Base pública consolidada e fontes oficiais:** contagens nacionais (IBGE, CGU) e saúde operacional do catálogo de fontes com status, cobertura e última sincronização em horário de Brasília.

### 1.5 Coesão across-the-board nos módulos
- **Visualização de dados (`grafico-fases.tsx`, `grafico-serie.tsx`):** tooltips interativos formatados em BRL/`%`, paleta coordenada entre temas claro e escuro (`--chart-1..6`), bordas arredondadas, linhas de grade tracejadas e respeito rigoroso a `prefers-reduced-motion`.
- **Emendas, Dossiês, Compras/PNCP, Transferências, Assistente IA, Configurações e Portal Público:** superfícies padronizadas (`cartao-superficie`, `TabelaDados` v2, `ValoresSeparados` com acento distinto por esfera federal/conciliação/local, destaque da mediana em pesquisa de preços, briefing analítico na IA e cabeçalho institucional elevado no portal público).
- **Correção estrutural em Transferências Especiais:** removida a borda dupla no rodapé de `consulta-planos.tsx`.
