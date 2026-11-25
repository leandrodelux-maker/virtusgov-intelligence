# Auditoria Visual e de Experiência — VirtusGov Intelligence

**Data:** 2026-11-24  
**Branch:** `redesign-virtusgov`  
**Escopo:** Frontend (`apps/web`), identidade visual, design system, composição das telas, visualização de dados, acessibilidade e percepção institucional/comercial.  
**Referências de captura baseline:** `docs/capturas/redesign/antes/`

---

## 1. Síntese executiva

O VirtusGov Intelligence possui hoje uma arquitetura de informação sólida, aderência rigorosa às regras de domínio público (separação entre pagamento federal e saldo municipal, proveniência explícita, tratamento honesto de ausência de dados, proteção contra injection na IA, controle de quatro olhos em publicações e segurança CSP/MFA/RLS) e alta cobertura de testes automatizados.

Contudo, **a apresentação visual e a experiência de produto ainda comunicam um painel administrativo genérico de pequeno porte**, abaixo do posicionamento estratégico nacional que a plataforma exige para prefeituras, governos estaduais, secretarias, fundos municipais, controladorias e equipes de compras.

---

## 2. Diagnóstico detalhado por dimensão

### 2.1 Identidade visual e branding (`components/marca.tsx`, `app/icon.svg`, `app/favicon.ico`)
- **Logotipo genérico:** o símbolo atual é literalmente uma letra `V` desenhada dentro de um quadrado arredondado (`<rect>` + `<path d="M9 10.5 16 22l7-11.5">`), sem originalidade geométrica nem conceito de inteligência governamental, integração de dados ou precisão analítica.
- **Ausência de sistema de marca completo:** faltam variações formalizadas (horizontal, vertical, símbolo isolado, monocromática, versão editorial para relatórios/documentos e manifesto PWA com ícones dedicados).
- **Desconexão entre marca e produto:** o `wordmark` usa fonte de sistema sem refinamento tipográfico ou subtítulo hierarquizado para *Intelligence*.

### 2.2 Tipografia e leitura financeira (`app/globals.css`, `app/layout.tsx`)
- **Fonte de sistema sem personalidade:** `--font-sans` depende exclusivamente de `system-ui, "Segoe UI", Roboto`, gerando variações visuais entre sistemas operacionais e aparência de template padrão.
- **Ausência de distinção entre display editorial e leitura densa:** títulos de páginas, KPIs financeiros e rótulos de formulários compartilham a mesma família sem contraste de peso/tracking refinado.
- **Códigos técnicos e hashes:** identificadores (CNPJ, IBGE, emendas, processos, SHA-256) usam monospace genérico do sistema (`ui-monospace`) sem alinhamento ótico consistente com o texto principal.
- **Restrição técnica mapeada (CSP):** a política de segurança impõe `font-src 'self' data:`. Portanto, a nova tipografia deve ser **auto-hospedada no build** via `next/font/google` (`Plus Jakarta Sans` + `Inter` + `JetBrains Mono`), eliminando qualquer requisição externa e preservando 100% da CSP.

### 2.3 Paleta, profundidade e hierarquia de superfícies (`app/globals.css`)
- **Superfícies excessivamente planas:** quase todos os cartões são retângulos brancos idênticos com borda `1px solid #cbd5e1` sobre `#f1f5f9`, sem distinção entre superfície base, superfície elevada, cartão analítico primário e contêiner de filtro secundário.
- **Saturação de bordas:** o uso generalizado de `border-slate-300` (`#cbd5e1`) gera ruído visual ("grade de planilha") em telas densas como `/painel`, `/dossies/[id]`, `/compras` e `/administracao`.
- **Tema escuro com contraste funcional mas aparência pouco sofisticada:** fundo `#0b111b` e cartões `#111a28` carecem de separação tonal sutil e de paleta de gráficos coordenada entre claro e escuro.

### 2.4 Experiência de entrada e autenticação (`app/(auth)/layout.tsx`, `components/auth/*`)
- **Painel institucional estático e genérico:** a coluna esquerda de `/entrar` exibe um fundo marinho chapado com um subtítulo longo e três marcadores simples com texto pequeno, sem narrativa visual de plataforma nacional de inteligência.
- **Área do formulário subaproveitada:** o formulário flutua em um fundo plano sem card elevado ou moldura estrutural clara, reduzindo a percepção de robustez e segurança corporativa (MFA, sessão auditada, separação por organização).
- **Falta de alternância de tema rápida** e acabamento visual consistente em `/solicitar-acesso`, `/recuperar-senha`, `/redefinir-senha` e `/seguranca/mfa`.

### 2.5 Navegação global e barra superior (`components/shell/*`)
- **Barra lateral funcional, porém utilitária:** o agrupamento de 14 módulos não destaca visualmente o contexto da organização nem usa indicadores sutis de estado ativo com precisão (como destaque lateral/pílula translúcida com contraste refinado).
- **Barra superior lembra "linha de campos de formulário":** busca, seletor de exercício e seletor de organização compartilham o mesmo peso visual de inputs brancos contornados, competindo com a trilha de navegação e poluindo o topo.
- **Paleta de comandos (`Ctrl+K`):** funcional, mas com visual básico de modal simples, sem a clareza tátil e agrupamento editorial de ferramentas corporativas modernas.

### 2.6 Painel executivo (`/painel` — `components/painel/visao-geral.tsx`)
- **Inversão de prioridade executiva (problema crítico de UX):** o painel abre exibindo contagens técnicas de banco de dados (`Base de dados públicos: 27 UFs, 5.571 Municípios, 5.634 Emendas`) no topo da tela, como se fosse uma tela de diagnóstico de DBA, relegando os recursos e emendas favorecidas à organização para o segundo plano.
- **Ausência de visualização gráfica executiva no painel:** não há leitura visual comparativa imediata das fases financeiras da organização (`Empenhado`, `Liquidado`, `Pago`) acompanhada de alternativa tabular e ressalva de governança.
- **Navegação operacional discreta:** os atalhos para fluxos críticos do gestor (Emendas, Dossiês, Compras/PNCP, Inteligência Fiscal, Assistente IA) aparecem como links simples em uma caixa secundária no rodapé da página.

### 2.7 Módulos operacionais, tabelas e gráficos
- **Gráficos ECharts básicos (`grafico-fases.tsx`, `grafico-serie.tsx`):** visual de gráfico padrão sem tooltip rico formatado em BRL, sem acabamento editorial de eixos/gridlines e com cores pouco harmonizadas com o tema escuro.
- **Bug remanescente identificado na auditoria:** `components/transferencias/consulta-planos.tsx` mantém `border-t p-3` interno no `rodape` de `TabelaDados`, gerando borda dupla e padding redundante (mesmo defeito corrigido em `aba-usuarios.tsx` na revisão anterior).
- **Cards de métricas financeiros e estatísticos (`dossies`, `compras`, `emendas`, `fiscal`):** exibem valores corretos e honestos, mas sem hierarquia tipográfica de KPI executivo (número principal em destaque tabular, rótulo claro, nota de proveniência e separação visual rigorosa entre fases/esferas).
- **Assistente IA (`components/ia/*`):** entrega corretamente evidências, lacunas e revisão humana, mas a resposta pode ser apresentada como um **parecer/briefing analítico estruturado** com melhor separação visual entre resumo verificado, citações numeradas, lacunas de informação e alertas de segurança.
- **Portal público (`/portal/[slug]`):** merece acabamento editorial institucional de referência em transparência pública, respeitando integralmente a personalização controlada da organização (`cor_primaria`, logo e aviso de escopo).

### 2.8 Ausência de vitrine interna de Design System
- Não existe página `/design-system` para inspeção de tokens, variações de marca, tipografia, botões, badges, alertas, cartões financeiros, tabelas e estados vazios/erro/carregando nos temas claro e escuro.

---

## 3. Regras invioláveis preservadas no redesign

Todas as melhorias propostas e executadas respeitam integralmente:
1. **Nenhuma alteração em backend ou contratos:** `apps/api` e `packages/contracts` permanecem intocados; PostgreSQL 17 nativo, sem Supabase.
2. **Transparência e domínio financeiro:** pagamento federal ≠ saldo municipal; nunca somar empenho + liquidação + pagamento; `null` exibido como `"Não informado"` (nunca `R$ 0,00`); separação visual estrita entre dados federais, conciliação e lançamentos locais.
3. **Avisos obrigatórios preservados:** subsídio em `/compras`, IA não autoriza despesas, "nada a declarar" ≠ certidão negativa, controle de quatro olhos em `/configuracoes/publicacoes`, exclusão lógica em `/dossies`.
4. **Contratos de acessibilidade e E2E:** WCAG 2.2 AA em claro e escuro, foco visível por teclado, zero rolagem horizontal em 360/768/1440 px, CSP estrita com nonce sem `unsafe-inline`, rótulos de navegação e títulos `h1` esperados pela suíte Playwright.

---

## 4. Plano de execução estruturado

1. **Identidade visual (Fase B):** 3 conceitos avaliados, novo símbolo geométrico original em SVG, variantes completas, favicon e manifesto PWA (`docs/BRAND-GUIDELINES.md`).
2. **Tipografia & Design System (Fase C):** `Plus Jakarta Sans` + `Inter` + `JetBrains Mono` via `next/font/google`, tokens refinados em `globals.css`, primitivos de UI reconstruídos, novos componentes financeiros/gráficos e página `/design-system` (restrita a dev ou `admin_plataforma`).
3. **Autenticação e Shell Global (Fases D–E):** redesign completo de `/entrar` e fluxos `(auth)/*`, sidebar executiva, topbar limpa e paleta `Ctrl+K` refinada.
4. **Painel Executivo (Fase F):** reconstrução em 3 níveis (Estratégico da Organização -> Visual Analítico -> Inteligência Operacional e Base Pública Consolidada).
5. **Módulos Analíticos e Governança (Fases G–K):** aplicação coesa em Emendas, Transferências (com correção da borda dupla), Convênios, Dossiês, Compras/PNCP, Fornecedores, Fiscal, Municípios, Assistente IA, Integrações, Importações, Alertas, Relatórios, Configurações, Publicações, Administração e Portal Público.
6. **QA Visual, Testes e Documentação (Fases L–O):** build, validação visual antes/depois em claro e escuro, suíte Playwright + axe-core, revisão iterativa e entrega completa da documentação.
