# Provedores de IA do assistente documental
**Status:**

| Provedor | Situação |
|---|---|
| Anthropic | Adaptador implementado com o SDK oficial e contrato testado com transporte simulado. **Sem validação com chamada real** (P25). |
| OpenAI | Adaptador por HTTP (Responses API), contrato e preço conferidos na documentação oficial em 24/11/2026 e testados com transporte simulado. **Sem validação com chamada real** (P25). |
| Gemini | Adaptador por HTTP (Interactions API), contrato e preço conferidos na documentação oficial em 24/11/2026 e testados com transporte simulado. **Sem validação com chamada real** (P25). |

## Configuração (somente no servidor)
| Variável | Padrão | Uso |
|---|---|---|
| `IA_PROVEDOR` | `nenhum` | `nenhum` deixa o assistente em modo extrativo: sem envio a terceiros e sem custo. `anthropic`, `openai` ou `gemini` ligam o adaptador correspondente. |
| `IA_MODELO` | `claude-opus-5-5` | Precisa estar na tabela de preços (`ia/precos.py`). Modelo desconhecido é recusado. |
| `IA_ESFORCO` | `high` | `low`, `medium`, `high`, `xhigh` ou `max`. |
| `IA_MAX_TOKENS` | `16000` | Teto de saída por pergunta; entra no cálculo prévio de custo. |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` | — | Só no ambiente da API, e só a do provedor escolhido é exigida. Nunca vão para o navegador, logs ou banco. |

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

## Contrato usado (OpenAI), conferido em 24/11/2026
Fontes oficiais baixadas em Markdown, com o SHA-256 abreviado de cada cópia:
- referência `POST /v1/responses` (`developers.openai.com/api/reference/resources/responses/methods/create.md`, `5f3fedc460ad0693`);
- guia de saídas estruturadas (`…/guides/structured-outputs.md`, `fbabb4598029cbae`);
- preços (`…/docs/pricing.md`, `6ebbb366b72d25d7`).

Contrato:
- **Requisição:** `POST https://api.openai.com/v1/responses` com `Authorization: Bearer <chave>`. Corpo:
  - `model`;
  - `instructions` (sistema);
  - `input` (mensagem);
  - `text.format = {"type": "json_schema", "name": "resposta_assistente", "schema": ESQUEMA, "strict": true}`. O modo estrito exige todos os campos obrigatórios e `additionalProperties: false`, que o esquema do assistente já cumpre;
  - `max_output_tokens`;
  - `store: false`, para que o provedor não guarde a conversa.
- **Resposta:**
  - texto em `output[]` do tipo `message`, em `content[]` do tipo `output_text`;
  - recusa vem como `content[]` do tipo `refusal`, ou como `status: incomplete` com motivo `content_filter`;
  - uso em `usage.input_tokens` e `usage.output_tokens`.
- **Preços** (por milhão de tokens, contexto curto de até 272 mil tokens de entrada): `gpt-6.2-astra` US$ 8,00 / US$ 40,00 e `gpt-6.2-sol` US$ 2,00 / US$ 10,00.

## Contrato usado (Gemini), conferido em 24/11/2026
Fontes oficiais baixadas em Markdown, com o SHA-256 abreviado de cada cópia:
- referência da Interactions API (`ai.google.dev/api/interactions.md.txt`, `0f1371aeedbcc693`);
- guia de saída estruturada;
- preços (`…/gemini-api/docs/pricing.md.txt`, `3d7b87d69e839c4c`).

Contrato:
- **Requisição:** `POST https://generativelanguage.googleapis.com/v1beta/interactions` com `x-goog-api-key: <chave>`. Corpo:
  - `model`;
  - `system_instruction`;
  - `input`;
  - `response_format = {"type": "text", "mime_type": "application/json", "schema": ESQUEMA}`;
  - `generation_config.max_output_tokens`;
  - `store: false`.
- **Resposta:**
  - `status` vale `completed`, `incomplete`, `failed` etc. `failed`, `cancelled` e `requires_*` viram `ProvedorIndisponivel`;
  - o texto vem em `steps[]` do tipo `model_output`, em `content[]` do tipo `text`;
  - uso em `usage.total_input_tokens`, `total_output_tokens` e `total_thought_tokens`. O raciocínio é cobrado como saída.
- **Preço:** `gemini-3.8-flash` custa US$ 0,75 / US$ 3,75 até 31/12/2026 e US$ 1,50 / US$ 7,50 a partir de 01/01/2027. A tabela usa o valor **maior**, conservador para o orçamento.

**Nos dois adaptadores:**
- HTTP direto (`httpx2`, sem SDK novo);
- host fixo, sem seguir redirecionamentos;
- sem ferramentas;
- erros registrados só com o código HTTP ou a classe da exceção.

Testes em `tests/unit/test_ia_provedores_http.py`, com transporte simulado no formato dos exemplos oficiais. **Não validados com chave real (P25).**
