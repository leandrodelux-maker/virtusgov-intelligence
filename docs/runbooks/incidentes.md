# Runbook — incidentes e segredos

## Classificação
| Severidade | Exemplos | Resposta |
|---|---|---|
| **Crítica** | Vazamento entre organizações (falha de RLS ou de contexto); segredo exposto; documento privado publicado | Imediata, ver abaixo |
| Alta | Sistema fora do ar; backup falhando há mais de 24 h; fila parada | Dentro de 1 h |
| Média | Fonte oficial falhando; alertas sem entrega; p95 alto | No mesmo dia |

## Isolamento entre organizações (crítico)
1. **Conter:**
   - suspenda as organizações afetadas (`PUT /api/v1/admin/organizacoes/{id}/status`);
   - se o problema for amplo, coloque a `web` em manutenção.
2. **Preservar evidência:** copie `audit.events`, os logs com o `request_id` e a versão em execução. Não apague nada.
3. **Diagnosticar:**
   - procure consultas sem o contexto de organização, ou caminhos que usem o papel errado;
   - os testes A/B de RLS (`tests/db`) devem reproduzir a falha antes de qualquer correção.
4. **Corrigir:** teste de regressão primeiro, depois a correção, a revisão independente (Codex) e o deploy.
5. **Comunicar:** encarregado (DPO), organizações afetadas e, se aplicável, a ANPD, conforme a política (P6).

## Segredo exposto (chave, senha, token)
1. **Revogar e trocar imediatamente:**

   | Segredo | Como trocar | Efeito colateral |
   |---|---|---|
   | `CGU_API_KEY` | Portal da Transparência (P2) | — |
   | Senhas dos papéis do banco | `ALTER ROLE ... PASSWORD` e atualização das variáveis | Reinicia os serviços |
   | `SESSION_SECRET` | Gerar novo valor | Encerra todas as sessões e invalida links de descadastro antigos |
   | `MFA_ENCRYPTION_KEY` | Exige recriptografar os segredos TOTP | Não troque sem um script de migração |
   | `ANTHROPIC_API_KEY` | Console do provedor | — |
   | Token do Coolify | Painel do Coolify | — |

2. Procure o segredo no histórico do Git e nos logs. **Não** reescreva o histórico sem autorização; considere o segredo comprometido de qualquer forma.
3. Registre o ocorrido e a causa.

## Documento privado publicado por engano
1. Retire a publicação: `POST /api/v1/publicacoes/{id}/retirar`.
2. Verifique em `public_data.portal_publications` se não sobrou nenhuma cópia.
3. A projeção usa lista branca, então registre como o conteúdo entrou (por exemplo, um título digitado com dado sensível) e corrija a revisão.

## Pós-incidente
Registre a linha do tempo, a causa raiz, as ações e o teste de regressão. Atualize `docs/SEGURANCA.md` e este runbook.
