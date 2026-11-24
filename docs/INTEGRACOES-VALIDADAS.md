# Integrações validadas
Uma integração só é "validada" quando testada contra a fonte oficial real, com contrato
documentado em `docs/integrations/<fonte>.md`. Testes com mocks/fixtures **não** validam integração.

| Fonte | Contrato documentado | Teste com fonte real | Status |
|---|---|---|---|
| CGU Portal da Transparência | **sim** — `integrations/cgu.md` (OpenAPI oficial v3 arquivado) | não (sem chave nova — P2) | adaptador implementado e testado com fixture do piloto; fonte **desativada** até validação real |
| **IBGE Localidades** | **sim** — `integrations/ibge.md` | **sim (24/11/2026)**: teste `externo` (GO: 27 UFs + 246 municípios) e sincronização nacional no banco dev: 27 UFs + **5.571 municípios**; reexecução 100% inalterada (idempotente); Moiporá = 5213400 | **VALIDADA** |
| **PNCP** | **sim** — `integrations/pncp.md` (OpenAPI arquivado) | **sim (24/11/2026)**: teste `externo` (Goiânia, 1 dia, Dispensa, com itens) e sincronização no banco dev (571 registros); 204 = sem resultados | **VALIDADA** |
| **SICONFI** | **sim** — `integrations/siconfi.md` | **sim (24/11/2026)**: teste `externo` (Moiporá RREO 2024 6º bim. Anexo 01) e sincronização no banco dev (1.238 linhas, 8 anexos, 0 perdidas) | **VALIDADA** |
| Transferegov | não (API oficial não verificada) | não | catálogo `nao_verificado`, sem conector |
| FNS / InvestSUS / Goiás / SISLOG | `integrations/goias-saude.md` (sem API verificada; CKAN padrão de Goiás retorna HTML) | não | **desativadas**; entrada por importação autorizada (staging + revisão humana) |
| DOU | não | não | não verificado |
| Anthropic (assistente IA) | **sim** — `integrations/ia-provedores.md` (SDK oficial 2.8.0; comportamento conferido com transporte simulado, 24/11/2026) | **não** (sem chave; chamada paga — P25) | adaptador implementado; desligado por padrão (`IA_PROVEDOR=nenhum`) |
| OpenAI / Gemini (assistente IA) | não | não | sem adaptador (P23) |
| WAHA (WhatsApp, alertas) | **sim** — `integrations/waha.md` (documentação oficial, 24/11/2026) | **não** (sem instância nem autorização institucional — P19) | adaptador implementado e testado com transporte simulado; **desligado** (`WAHA_ENABLED=false`) |

Etapa 00 verificou apenas disponibilidade HTTP das páginas de documentação (ver
`evidencias/2026-11-24-etapa-00.md`) — isso **não** valida contrato.
