# Capturas das etapas 08 a 11 e 13
Geradas sobre o build de produção com **API simulada** (porta 8100). Exceção: o RREO da tela fiscal usa a **resposta real do SICONFI** (Moiporá, 2024, 6º bimestre), arquivada no repositório e marcada como FIXTURE. Dados sintéticos aparecem marcados "SINTÉTICO" ou "FIXTURE".

| Arquivo | Tela |
|---|---|
| `compras-pesquisa-1440.png` / `compras-pesquisa-escuro-1440.png` | Pesquisa de preços: grupos por unidade, estatísticas, outliers com justificativa, metodologia e ressalvas |
| `compras-contratacoes-360.png` | Contratações do PNCP no celular |
| `fornecedores-sem-consulta-409-1440.png` | CNPJ válido, CGU inativa (409) e a explicação "nada a declarar não é certidão" |
| `fornecedores-sancoes-sintetico-360.png` | Registros de sanção (sintéticos) |
| `fiscal-rreo-1440.png` | RREO com unidade, per capita com população do exercício, série e entregas |
| `importacoes-lote-relatorio-1440.png` | Relatório de validação do lote e revisão humana |
| `alertas-assinaturas-1440.png`, `alertas-entregas-1440.png` | Preferências (opt-in) e registro de entregas |
| `alertas-assinatura-whatsapp-422-360.png` | WhatsApp desligado: motivo exibido (422 `canal_indisponivel`) |
| `relatorios-alertas-1440.png` | Relatório por período com fontes, ressalvas e hash |
| `descadastrar-confirmar-360.png` | Página pública de descadastro (exige clique de confirmação) |

**Validação real** (24/11/2026), com Playwright na API FastAPI, no PostgreSQL 17.12 de dev e com o CSP ativo: 201 testes aprovados, 48 pulados por desenho e 0 falhas (ver `docs/RELATORIO-TESTES.md`).
