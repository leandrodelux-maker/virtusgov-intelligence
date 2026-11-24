# Catálogo de fontes e contratos de integração
Verificação documental inicial: 23/11/2026. Antes de codificar cada conector, confirmar URL, parâmetros, autenticação, paginação, limites, licença, cobertura e formato na documentação oficial vigente. Não tratar esta lista como garantia operacional.

| Fonte | Referência | Escopo | Estratégia |
|---|---|---|---|
| CGU | https://api.portaldatransparencia.gov.br/swagger-ui/index.html | Emendas, documentos, recursos recebidos, convênios, sanções, compras federais | REST com cabeçalho chave-api-dados; CSV para cargas amplas |
| CGU dados em massa | https://portaldatransparencia.gov.br/download-de-dados | arquivos históricos | ingestão streaming e checksum |
| IBGE | https://servicodados.ibge.gov.br/api/docs/ | localidades e indicadores | REST pública |
| PNCP | https://pncp.gov.br/api/consulta/swagger-ui/index.html | contratações, atas e contratos | API de consulta, validar cobertura |
| SICONFI | https://apidatalake.tesouro.gov.br/docs/siconfi/ | RREO, RGF, DCA | API pública, validar parâmetros |
| Transferegov | https://www.gov.br/transferegov/pt-br | instrumentos e transferências | APIs/arquivos oficiais por modalidade |
| FNS | https://consultafns.saude.gov.br/ | repasses SUS | consulta pública; API não presumida |
| InvestSUS | https://investsus.saude.gov.br/ | propostas e planos | importação institucional autorizada |
| Goiás dados abertos | https://dadosabertos.go.gov.br/ | emendas estaduais | arquivos oficiais, API a confirmar |
| SISLOG | https://sislog.go.gov.br/ | EmendasGO | exportação oficial quando disponível; não presumir API |
| DOU | https://www.in.gov.br/ | portarias | links e importação oficial |
| Legislação Saúde | https://bvsms.saude.gov.br/ | normas SUS | catálogo de evidências |

CGU: iniciar com GET /api-de-dados/despesas/documentos/{codigo} (consulta já demonstrada pelo usuário), /emendas e /emendas/documentos/{codigo} (verificar parâmetros no Swagger). Não reutilizar chave compartilhada. Descobrir OpenAPI pela documentação; registrar contrato de cada endpoint em docs/integrations/. Limite configurável por fonte, inicialmente conservador, obedecer Retry-After, backoff exponencial com jitter, circuit breaker, timeout e 401/403 sem retry cego. Não contornar bloqueios. Sincronização incremental com checkpoint, janela de reprocessamento e upsert idempotente. Carga nacional histórica via CSV quando disponível, API para detalhe/incremento. Não confundir API de dados federais com contabilidade municipal.

Caso piloto fornecido pelo gestor: documento 257001000012025OB070620, pagamento 04/12/2025, R$ 227.282,00, emenda 71100002, autor Bancada de Goiás, proposta 36000706769202500, processo 25000209909202519, ação 2E89, favorecido FMS Moiporá CNPJ 11804208000180. Fixture de teste com proveniência 'resposta fornecida pelo usuário', sem afirmar atualização em tempo real. Plano de trabalho não fornecido. Não inferir saldo ou elegibilidade. Fonte original: https://portaldatransparencia.gov.br/despesas/pagamento/257001000012025OB070620
