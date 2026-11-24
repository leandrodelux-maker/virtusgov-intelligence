# Provedores de IA do assistente documental
**Status:**

| Provedor | Situação |
|---|---|
| Anthropic | Adaptador implementado com o SDK oficial e contrato testado com transporte simulado. **Sem validação com chamada real** (P25). |
| OpenAI e Gemini | Interface pronta, mas sem adaptador: o contrato oficial ainda precisa ser validado (P23). |

## Configuração (somente no servidor)
| Variável | Padrão | Uso |
|---|---|---|
| `IA_PROVEDOR` | `nenhum` | `nenhum` deixa o assistente em modo extrativo: sem envio a terceiros e sem custo. `anthropic` liga o adaptador. |
| `IA_MODELO` | `claude-opus-5-5` | Precisa estar na tabela de preços (`ia/precos.py`). Modelo desconhecido é recusado. |
| `IA_ESFORCO` | `high` | `low`, `medium`, `high`, `xhigh` ou `max`. |
| `IA_MAX_TOKENS` | `16000` | Teto de saída por pergunta; entra no cálculo prévio de custo. |
| `ANTHROPIC_API_KEY` | — | Só no ambiente da API. Nunca vai para o navegador, logs ou banco. |

Para usar o provedor, a organização ainda precisa:
- ter a IA **habilitada** por um `admin_org`, com aceite da política vigente (`POLITICA_VERSAO`);
- ter **orçamento mensal** definido em USD.

## Contrato usado (Anthropic)
Detalhes e data da verificação em `docs/evidencias/2026-11-24-etapa-12-ia.md`.

- Chamada: `client.beta.messages.create(...)`, com estes campos:
  - `model`, `max_tokens`, `system`;
  - `messages=[{"role": "user", "content": ...}]`;
  - `output_config={"effort": ..., "format": {"type": "json_schema", "schema": ESQUEMA}}`;
  - `betas=["server-side-fallback-2026-07-01"]` e `fallbacks="default"`, apenas nos modelos que têm fallback.
- **Sem ferramentas:** o modelo não pode buscar URLs nem executar ações. Como o servidor não busca nenhum endereço citado nos documentos, isso fecha o caminho para SSRF.
- **Host fixo:** só `https://api.anthropic.com`. Outro endereço configurado é recusado.
- **Erros:** qualquer `anthropic.APIError` vira `ProvedorIndisponivel`, registrado só com o nome da classe, e a resposta cai para o modo extrativo com um alerta.

## Garantias que independem do provedor
- Plano, elegibilidade e autorização são verificados pelo **servidor**, a partir do dossiê. A autorização de despesa é sempre `requer_revisao_juridica`.
- Toda afirmação precisa citar uma fonte que exista e conter um trecho **literal** dela; sem isso, é descartada.
- Linguagem de autorização de despesa é bloqueada.
- Documentos entram como `<documento>` escapado e são tratados como dado. Trechos com padrão de instrução ficam marcados e aparecem nos alertas.
- Antes de enviar, CPF, e-mail e telefone são mascarados, e só os trechos recuperados vão ao provedor (até 6 trechos e 40 mil caracteres).
- **Controle de custo:**
  - teto estimado antes da chamada;
  - custo real registrado por pergunta;
  - orçamento mensal por organização;
  - limite de 30 perguntas por hora por usuário.
