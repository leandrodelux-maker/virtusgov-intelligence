# WAHA (WhatsApp HTTP API): adaptador opcional de alertas
**Status:** contrato documentado e **não validado com instância real**. Fica desligado por padrão (`WAHA_ENABLED=false`).

## Contrato verificado em 24/11/2026
Fonte: documentação oficial, em https://waha.devlike.pro/docs/how-to/send-messages/ (consultada em 24/11/2026).

- **Requisição:** `POST /api/sendText`, com corpo JSON `{"session": "default", "chatId": "<número>@c.us", "text": "<mensagem>"}`.
- **Autenticação:** cabeçalho `X-Api-Key: <chave>`.
- **`chatId` para telefone:** número com DDI e DDD, sem `+`, seguido de `@c.us`. Exemplo do formato: `5564999990000@c.us`.

Os campos opcionais `linkPreview`, `reply_to` e `mentions` não são usados.

## Implementação
- `apps/api/src/virtusgov/alertas/canais.py` (`CanalWaha`):
  - não segue redirecionamentos e usa timeout de 15 s;
  - em caso de erro, registra só o código HTTP ou a classe da exceção. Nunca registra o telefone, o texto nem a chave.
- Configuração no servidor: `WAHA_ENABLED`, `WAHA_BASE_URL` (https obrigatório em staging e produção), `WAHA_API_KEY` e `WAHA_SESSION`. A chave fica só no ambiente do worker.
- A API recusa assinaturas pelo canal `whatsapp` com o código `canal_indisponivel` enquanto o canal estiver desligado.
- Assinaturas pelo WhatsApp exigem telefone (12 ou 13 dígitos) e consentimento explícito, registrado em `consent_at`. A API devolve só os 4 últimos dígitos do telefone.

## Testes
`tests/unit/test_alertas_canais.py` usa transporte simulado e verifica:
- caminho, cabeçalho e corpo conforme o contrato acima;
- respostas 500 e 401 e erro de rede tratados como `FalhaDeEntrega`, sem vazar conteúdo.

**Nenhum teste foi feito contra uma instância WAHA real.**

## Pré-requisitos para ligar (pendência P19)
1. **Instância WAHA própria**, com versão fixada e chave forte, acessível só pela rede interna do worker.
2. **Autorização institucional** para usar o WhatsApp como canal oficial.
3. **Avaliação do risco de termos de uso:** o WAHA automatiza o WhatsApp Web. Para canal institucional, avaliar a API oficial do WhatsApp Business.
4. **LGPD:** base legal e registro do consentimento, e telefone tratado como dado pessoal no RIPD (P6).
5. **Validação real:** envio para um número de teste da própria equipe, com a evidência datada registrada aqui.
