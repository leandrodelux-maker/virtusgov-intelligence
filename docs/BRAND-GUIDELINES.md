# Diretrizes de Marca — VirtusGov Intelligence

**Versão:** 2.0 (Redesign Master)  
**Data:** 2026-11-24  
**Nome comercial:** VirtusGov Intelligence  

---

## 1. Posicionamento e personalidade da marca

O **VirtusGov Intelligence** é uma plataforma nacional de inteligência governamental, recursos públicos e governança financeira destinada a prefeituras, governos estaduais, fundos municipais, secretarias, controladorias, câmaras e equipes técnicas de planejamento e compras.

**Atributos centrais:**
- **Autoridade institucional:** sobriedade, rigor documental e clareza técnica.
- **Precisão analítica:** dados verificáveis, proveniência explícita e rigor numérico.
- **Convergência sem mistura indevida:** integração entre bases federais, estaduais e controle interno municipal mantendo fronteiras claras de governança.
- **Modernidade atemporal:** geometria limpa que envelhece com elegância em telas densas, relatórios oficiais e portais públicos.

---

## 2. Estudo comparativo de propostas conceituais

Foram avaliadas três direções geométricas originais, eliminando integralmente clichês do setor (letra "V" em quadrado, escudos, prédios públicos, brasões, bandeiras, checkmarks, robôs ou cérebros artificiais):

| Proposta | Conceito | Pontos fortes | Limitações | Decisão |
|---|---|---|---|---|
| **1. Prisma Meridiano** | Anel hexagonal aberto formado por dois braços prismáticos entrelaçados (simetria rotacional de 180°) envolvendo um núcleo analítico central | Originalidade elevada; metáfora direta da arquitetura do VirtusGov (esferas federais e locais convergindo sem se confundir ao redor de uma fonte íntegra); leitura impecável em `16px`, monocromia e dark/light | Exige espaçamento calibrado (corte paralelo a 30°) para preservar nitidez em tamanhos reduzidos | **Selecionada** |
| **2. Malha Vetorial** | Matriz 3×3 de pontos coordenados cortados por vetor diagonal | Referência direta a dados territoriais e séries temporais | Perde definição abaixo de `20px` (favicon) e se aproxima de marcas genéricas de analytics | Descartada |
| **3. Monólito Estratificado** | Três colunas escalonadas representando fases orçamentárias | Forte peso institucional | Baixa diferenciação frente a ferramentas financeiras/BI tradicionais | Descartada |

---

## 3. Anatomia do símbolo selecionado — Prisma Meridiano

Construído sobre malha matemática `32 × 32` com cortes paralelos a `30°`:

1. **Braço Superior-Esquerdo (Esfera Institucional / Inteligência):** tonalidade petróleo/teal de assinatura (`#087E8B` em fundo claro; `#2DD4BF` em fundo escuro). Representa captação estruturada de fontes públicas oficiais.
2. **Braço Inferior-Direito (Governança & Controle Interno):** tonalidade marinho profundo (`#0E1B2E` em fundo claro; `#F1F5F9` em fundo escuro). Representa a gestão, dossiês e prestação de contas do ente público.
3. **Núcleo Prismático Central:** núcleo hexagonal calibrado em verde-petróleo luminoso (`#0FA3B1` / `#36D4BD`), simbolizando inteligência verificável e integridade documental.
4. **Espaço negativo calibrado:** abertura de `3px` em ângulo de `30°` entre os dois braços — garante legibilidade mesmo em `16×16` e traduz visualmente a regra estrutural da plataforma (dados federais e gestão municipal convergem com separação transparente).

---

## 4. Variações oficiais da marca

Implementadas de forma centralizada em `apps/web/src/components/marca.tsx`:

| Variante (`prop variante`) | Uso recomendado |
|---|---|
| `horizontal` (ou `padrao`) | Cabeçalhos institucionais, páginas públicas, documentação, telas de acesso em fundos claros ou escuros |
| `sidebar` | Barra lateral escura (`#08101E`) da aplicação autenticada, com ajuste de contraste luminoso |
| `vertical` | Capas de relatórios, telas de abertura institucional, materiais de apresentação |
| `simbolo` (ou `compacta`) | Barra lateral recolhida, favicon, ícones de aplicativo (PWA), selos compactos |
| `monocromatica` | Impressão P&B, marcas d'água, cabeçalhos monocromáticos (`currentColor`) |
| `documento` | Cabeçalho editorial de dossiês, relatórios exportados e projeções do portal público |

---

## 5. Paleta da marca

### Núcleo institucional
- **Midnight Navy (Primária institucional):** `#08101E` (fundo de navegação e superfícies escuras nobres)
- **Slate Navy (Estrutural):** `#0F1D32` (superfícies elevadas escuras e texto principal)
- **Petrol Authority (Acento primário claro):** `#07727E` (botões primários, links ativos — contraste ≥ 5.5:1 com branco)
- **Intelligence Teal (Acento luminoso escuro):** `#2DD4BF` / `#36D4BD` (destaques sobre Midnight Navy — contraste ≥ 10:1)

### Neutros editoriais
- **Porcelain Canvas (Fundo base claro):** `#F6F8FB`
- **Pure Surface (Superfície de cartões):** `#FFFFFF`
- **Hairline Border:** `#E2E8F0` (claro) / `#1E2D44` (escuro)

---

## 6. Área de proteção, tamanho mínimo e usos proibidos

- **Área de proteção mínima:** equivalente à altura do núcleo central (`0.35×` da altura do símbolo) em todos os quatro lados.
- **Tamanho mínimo:** `16px` para o símbolo isolado (`favicon`); `24px` para o logotipo horizontal em tela; `10mm` para documentos impressos.
- **Usos proibidos:** não distorcer proporções; não enclausurar o símbolo dentro de caixas ou bordas desnecessárias (exceto ícones de sistema operacional/PWA); não aplicar sombras pesadas ou gradientes neon; não alterar a grafia do nome comercial **VirtusGov Intelligence**.
