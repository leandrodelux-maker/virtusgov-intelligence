# Integrações validadas
Uma integração só é "validada" quando testada contra a fonte oficial real, com contrato
documentado em `docs/integrations/<fonte>.md`. Testes com mocks/fixtures **não** validam integração.

| Fonte | Contrato documentado | Teste com fonte real | Status |
|---|---|---|---|
| CGU Portal da Transparência | não | não | pendente (etapa 04; exige chave nova — P2) |
| IBGE | não | não | pendente (etapa 03) |
| PNCP | não | não | pendente (etapa 08) |
| SICONFI | não | não | pendente (etapa 10) |
| Transferegov | não | não | pendente (etapa 07) |
| FNS / InvestSUS / Goiás / SISLOG / DOU | não | não | pendente (etapa 11) |

Etapa 00 verificou apenas disponibilidade HTTP das páginas de documentação (ver
`evidencias/2026-11-24-etapa-00.md`) — isso **não** valida contrato.
