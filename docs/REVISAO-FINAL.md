# Revisão final: opções guardadas para decisão
Registrado em 24/11/2026, a pedido do usuário ("salve estas opções para revisão final"). **Nada deste documento foi executado.** Cada item aguarda decisão.

Conteúdo:
1. diagnóstico do plano original ("Virtus Gestão Pública 360") × sistema entregue;
2. opções O1–O6 para chegar ao plano;
3. revisão visual do Gemini (REV-01 a REV-23);
4. revisões ainda pendentes.

## 1. Diagnóstico: plano original × sistema entregue
Análise feita só com leitura do repositório e do banco de desenvolvimento, em 24/11/2026. Volumes pela estatística do PostgreSQL (`pg_stat_user_tables`).

### 1.1 Integrações
| Fonte do plano | Situação | Evidência no banco dev |
|---|---|---|
| Portal da Transparência, API (P0 no plano) | 🟡 Código pronto, **nunca rodou**: falta a chave nova (P2) | 0 documentos de despesa, 0 vínculos emenda–documento, 0 convênios, 0 sanções |
| Portal da Transparência, download oficial | ✅ Real (etapa 16; não estava no plano) | 5.634 emendas de GO, 21.792 repasses |
| IBGE | ✅ Real, só o cadastro de localidades | 5.571 municípios; sem população ou indicadores |
| PNCP | ✅ Real, amostra pequena | 44 contratações, 599 itens |
| SICONFI | ✅ Real | 1.238 observações, 39 entregas |
| Transferegov | 🟠 Só transferências especiais (PIX) | 2.290 planos de ação; discricionárias, fundo a fundo e TED não feitos (P38) |
| FNS, Dados Abertos GO, DOU, Legislação Saúde | ❌ Só catalogadas como "não verificado" | Nenhum conector |
| InvestSUS, SISLOG | ❌ Só importação manual de arquivo | Nenhum dado |
| WAHA (WhatsApp) | 🟡 Pronto, sem número pareado (P19) | — |
| OpenAI, Claude, Gemini | 🟡 Prontos, sem chave (P25) | Assistente só no modo extrativo |
| Catálogo de APIs gov.br | ❌ Não usado | — |

### 1.2 Onde falhou
1. **Dependência da chave da CGU.** O plano pôs a API do Portal da Transparência como P0. Dependem dela:
   - documentos de despesa (empenho, liquidação e pagamento);
   - convênios;
   - sanções (CEIS, CNEP e CEPIM);
   - o "radar financeiro".

   A chave compartilhada antes foi tratada como comprometida (regra do CLAUDE.md), e a troca ficou para o fim por decisão do usuário. Por isso as telas Convênios e Fornecedores estão vazias.
2. **O painel não mostra os dados reais.**
   - O card "Emendas favorecidas à organização" (`api/routes/visao_geral.py`) só lê `public_data.financial_documents`, que vem da API da CGU e está zerada.
   - Os repasses reais (`amendment_recipients`) e os planos do Transferegov, carregados na etapa 16, **não foram ligados ao painel**.
   - Resultado: o painel diz "nenhum documento financeiro" para o FMS de Moiporá, embora o repasse real de R$ 227.282,00 (12/2025) esteja na base.
   - O painel mostra só contagens: não tem os cards nem o gráfico por área do protótipo.
3. **O roteiro de construção foi mais estreito que o plano.** Os prompts 00–15 priorizaram segurança, multi-tenant e procedência. O prompt 11 mandou deixar desativadas as fontes sem API verificada. Nunca viraram etapa:
   - transferências federais por "recursos recebidos";
   - licitações e contratos federais da CGU;
   - benefícios sociais (Bolsa Família, BPC, Garantia-Safra, Seguro Defeso);
   - rastreamento completo de despesas (itens de empenho, documentos relacionados);
   - inteligência parlamentar;
   - geração de ofícios e justificativas;
   - indicadores socioeconômicos.
4. **Status enganoso.** No STATUS.md, "Concluída" significou "código e testes prontos" (muitas vezes com dados simulados), e não "operando com dados reais".

**Diferenças que não são falhas:**
- **Supabase trocado por PostgreSQL 17 puro:** é regra do projeto.
- **Valores do protótipo** (R$ 18,42 mi, 8 convênios, gráfico por área): eram ilustrativos. A regra de não exibir dado fictício impede reproduzi-los sem a fonte real.

### 1.3 Módulos do plano × sistema atual
| Módulo | Situação | Observação |
|---|---|---|
| Visão geral | 🟠 | Só contagens; não usa repasses, Transferegov nem PNCP; sem gráficos |
| Radar de emendas | ✅ federais / ❌ estaduais | Filtros por código, autor, CNPJ, UF e município; SISLOG não integrado |
| Transferências | 🟠 | Emendas PIX e repasses de emendas ✅; transferências federais gerais e FNS ❌ |
| Convênios | 🟡 | Tela pronta, 0 registros (chave) |
| Dossiês | ✅ | Upload, elegibilidade com evidência, relatório, exclusão com motivo |
| Planos de trabalho | 🟠 | Registro manual no dossiê; planos do Transferegov só para PIX |
| Banco de preços | ✅ | PNCP real, pouca carga |
| Fornecedores | 🟡 | Consultas de sanções prontas, 0 dados; histórico de contratos federais ❌ |
| Inteligência fiscal | ✅ | SICONFI: RREO e série comparável |
| Municípios | 🟠 | Cadastro IBGE; comparativo só na série fiscal |
| Virtus IA | 🟡 | Sem chave de provedor e sem base de legislação carregada |
| Central de alertas | 🟠 | E-mail local; WhatsApp sem pareamento; poucos eventos (38) porque as fontes federais estão vazias |
| Relatórios | 🟠 | Relatório do dossiê e exportação; ofícios e justificativas ❌ |
| Portal público | ✅ | Indexável, aprovação em quatro olhos |
| Central de integrações | ✅ | Status, última sincronização, registros e erros |
| Administração SaaS | ✅ | Multi-tenant com RLS, permissões, faturas; preço dos planos em aberto (P30) |

Também ficaram de fora: inteligência parlamentar (só há filtro por autor), benefícios sociais e licitações e contratos federais.

## 2. Opções para decisão
| ID | Opção | Depende de | Pendência |
|---|---|---|---|
| **O1** | **Ligar o painel aos dados reais que já existem:** repasses recebidos, planos PIX, contratações PNCP e indicadores SICONFI, mais distribuição por função. Não precisa de chave nem de integração nova | Nada externo | P39 |
| **O2** | **Antecipar a troca da chave CGU (P2)**, mantendo Coolify (P32) e backup externo por último. Libera convênios, sanções e documentos de despesa | Decisão do usuário; nova chave no ambiente | P2 / P15 |
| **O3** | **Conectores sem chave:** Transferegov discricionárias, fundo a fundo e TED (P38); FNS, Dados Abertos GO e DOU, cada um só após verificar a documentação oficial | Verificação de contrato | P38, P40 |
| **O4** | **IA de verdade:** chave de um provedor e base de legislação e portarias (ex.: ação 2E89), com citação das fontes | Chave e autorização de custo | P25, P41 |
| **O5** | **Módulos do plano não construídos:**<br>• recursos recebidos;<br>• licitações e contratos federais;<br>• benefícios sociais em agregados;<br>• rastreamento completo de despesas;<br>• inteligência parlamentar;<br>• ofícios e justificativas;<br>• comparativo entre municípios;<br>• indicadores do IBGE.<br>Os quatro primeiros dependem da chave CGU (O2) | O2 para parte deles | P42 |
| **O6** | **Corrigir o STATUS.md** para separar "código pronto" de "operando com dados reais" | Nada externo | P43 |

**Ordem recomendada:**
1. O1 e O6, que não dependem de nada externo;
2. O2;
3. O5, a parte que depende da chave;
4. O3;
5. O4.

Depois, as etapas finais já combinadas: P32 (Coolify) e o backup externo.

## 3. Revisão visual do Gemini (24/11/2026)
- **Relatório:** `docs/revisoes/relatorio-gemini-2026-11-24.md`, sobre as etapas 05, 06, 08 e 14 mais o adendo da 16.
- **Método:** capturas, leitura do código, contraste calculado e Playwright com axe em 1440, 768 e 360 px, com API simulada.
- **Pontos já validados por ele:**
  - 0 violações axe;
  - sem rolagem horizontal da página;
  - tokens de cor dentro do AA;
  - avisos de transparência íntegros.
- **Situação (atualizada em 24/11/2026):** a pedido do usuário ("valide e execute"), as 23 propostas foram **conferidas no código e integradas** na branch `revisao-gemini-2026-11-24`. O detalhe está em `docs/revisoes/integracao-gemini-2026-11-24.md`:
  - 20 confirmadas;
  - 2 aceitas com ajuste (REV-01 e REV-09);
  - 1 recusada em parte (REV-22, item 3);
  - 3 itens opcionais adiados.

  Suíte Playwright: 533 testes, 0 falhas. Falta decidir o **merge** da branch na `etapa-16`.

| Severidade | Propostas |
|---|---|
| Bloqueia uso (2) | **REV-01:** botões dos diálogos cortados em 360 px.<br>**REV-02:** paleta Ctrl+K sem botão de fechar no celular |
| Acessibilidade (4) | **REV-03:** foco e legenda cortados nas tabelas.<br>**REV-04:** foco invisível nos painéis de abas e foco sob o cabeçalho fixo.<br>**REV-05:** item selecionado da paleta com contraste 1,17:1.<br>**REV-06:** foco perdido após excluir documento |
| Consistência (12) | **REV-07:** seletor de exercício branco na gaveta.<br>**REV-08:** trilha truncada e organização oculta em 768 px.<br>**REV-09:** escopo do seletor de exercício.<br>**REV-10:** abas quebrando em várias linhas.<br>**REV-11:** ordem dos botões nos diálogos.<br>**REV-12:** borda dupla na aba Usuários.<br>**REV-13:** grade espremida na gaveta de organização e rótulo do cancelamento de fatura.<br>**REV-14:** atalho "Município da organização" parece texto.<br>**REV-15:** campo e prévia da logo.<br>**REV-16:** erro não tratado na aba Encerramento.<br>**REV-17:** exemplo de CNPJ alfanumérico nos campos.<br>**REV-18:** rodapé do "Solicitar acesso" e MFA fora do shell |
| Polimento (5) | **REV-19:** células vazias nas grades (inclui `/painel`).<br>**REV-20:** "·" órfão e título duplicado.<br>**REV-21:** status em inglês e plural mecânico na aba Operação.<br>**REV-22:** densidade da elegibilidade.<br>**REV-23:** estados vazios e botão "Limpar" em filtros |

**Observações para a decisão:**
- REV-19 e REV-20 tocam o `/painel`; se O1 for aprovada, entram junto com ela.
- O Gemini sugere incluir a largura de 768 px no Playwright.
- A lista "o que NÃO deve mudar" (seção 4 do relatório) confere com as regras do projeto: fases não somadas, ausência ≠ zero, avisos obrigatórios, quatro olhos, segurança.

## 4. Revisões ainda pendentes
- **Codex:** pedido em `docs/revisoes/PEDIDO-CODEX.md`, com adendo da etapa 16; nenhum relatório recebido.
