# CGU: download oficial de emendas parlamentares (dados abertos, sem chave)
**Status:** contrato verificado em 24/11/2026 com o arquivo real; **integração real validada**, com carga de Goiás no banco de desenvolvimento. Não usa a chave da API da CGU (P2).

## Contrato
- **Entrada:** `GET https://portaldatransparencia.gov.br/download-de-dados/emendas-parlamentares/UNICO`.
  - Responde `302` para `https://dadosabertos-download.cgu.gov.br/PortalDaTransparencia/saida/emendas-parlamentares/EmendasParlamentares.zip`.
  - Só esses dois hosts são permitidos, inclusive no redirecionamento (anti-SSRF).
- **Arquivo verificado em 24/11/2026:** ZIP de 47.223.045 bytes, SHA-256 `41b4d15365bfaa824d002d0fb7f33f709b9624f902e87bb24827d021271f8f04`, CSVs gerados em 23/11/2026.
- **CSVs:** separador `;`, aspas duplas, codificação **cp1252**, valores no formato brasileiro (`112454355,00`).

| Arquivo | Uso |
|---|---|
| `EmendasParlamentares.csv` (94.948 linhas; 77.081 códigos) | Totais por emenda: empenhado, liquidado, pago e restos a pagar |
| `EmendasParlamentares_PorFavorecido.csv` | Valor recebido por favorecido e mês (`Ano/Mês` = AAAAMM) |
| `…_Convenios.csv`, `…_Parcerias.csv`, `…_PlanodeTrabalho*.csv` | Não importados nesta etapa |

**Colunas exigidas** (se faltar alguma, o arquivo é recusado: o contrato mudou e nada é gravado):
- **`EmendasParlamentares.csv`:** `Código da Emenda`, `Ano da Emenda`, `Tipo de Emenda`, `Código do Autor da Emenda`, `Nome do Autor da Emenda`, `Número da emenda`, `Localidade de aplicação do recurso`, `Código UF IBGE`, `Nome Função`, `Nome Subfunção` e os seis valores.
- **`EmendasParlamentares_PorFavorecido.csv`:** `Código da Emenda`, `Ano/Mês`, `Código do Favorecido`, `Favorecido`, `Natureza Jurídica`, `Tipo Favorecido`, `UF Favorecido`, `Município Favorecido`, `Valor Recebido`.

## Regras de carga (`apps/api/src/virtusgov/ingestion/cgu_download.py`)
1. **Recorte por UF:** entram as emendas com UF de aplicação no recorte **ou** com favorecido no recorte (emendas nacionais ou "Múltiplo" com repasse à UF).
2. **Código da emenda:** o arquivo real usa 12 dígitos, ano + autor + número (`202571100002`). A busca da API também aceita só autor + número (`71100002`), forma que aparece na observação do pagamento.
3. **Linhas sem código** ("Sem informação", 17.810 linhas no arquivo inteiro, como emendas de relator sem identificação) não identificam emenda: são contadas como ignoradas.
4. **Mesma emenda em várias linhas** (59 códigos, com ação, programa ou localidade diferentes): os valores são **somados** por emenda. Os textos distintos são unidos com ` | `, e o registro bruto guarda todas as linhas.
5. **Favorecidos:** só **pessoa jurídica**. CPF, inclusive mascarado, nunca é guardado (LGPD). CNPJ alfanumérico é aceito.
6. **Registro bruto:** um por emenda e um por repasse, com versão e hash. Republicação vira nova versão; carga repetida sem mudança fica "inalterado".

## Carga real (24/11/2026, banco de desenvolvimento, recorte GO)
- 1ª carga: 1 min 46 s.
- Após a correção das regras 3 e 4: 31 s.
- Resultado: **5.634 emendas** e **21.792 repasses** a pessoas jurídicas.
- **Caso piloto (dado real):**
  - Emenda `202571100002` (2025, Bancada de Goiás, Saúde / Atenção básica, ação 2E89 "Incremento temporário ao custeio dos serviços de atenção primária à saúde para cumprimento de metas").
  - Valores: empenhado R$ 112.454.355,00; pago R$ 110.472.543,00; restos a pagar pagos R$ 1.981.812,00.
  - Repasse ao FMS de Moiporá (CNPJ 11.804.208/0001-80) em 12/2025: **R$ 227.282,00**, o mesmo valor do pagamento informado pelo gestor (documento 2025OB070620).
- **Plano de trabalho:** não existe nos dados abertos para essa emenda. Ela é transferência fundo a fundo do FNS (proposta 36000706769202500), e o plano está no InvestSUS, de acesso restrito ao gestor. Por isso continua sendo anexado ao dossiê.

## Operação
- **Agendamento:** semanal, quando `DADOS_ABERTOS_UFS` está definido (ex.: `GO`).
- **Execução manual:** `uv run python -m virtusgov.scripts.sincronizar cgu.download --uf 52`, ou pela central de integrações (admin da plataforma, informando as UFs).
- **Arquivo temporário:** fica em `<STORAGE_ROOT>/.downloads` (no contêiner o `/tmp` tem só 64 MB) e é apagado ao final.
- **Testes:**
  - `tests/db/test_cgu_download.py`: pacote sintético com os cabeçalhos reais; cobre recorte, soma, linha sem código, pessoa física, idempotência, contrato alterado, host proibido e ZIP inválido;
  - `tests/externo/test_dados_abertos_real.py`: redirecionamento e ZIP reais, com `RUN_EXTERNAL=1`.
