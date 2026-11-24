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
   | `SESSION_SECRET` | Gerar novo valor (o mesmo na API e no worker) | Encerra todas as sessões e invalida links de descadastro antigos; e-mails ainda na fila ficam ilegíveis e são marcados como falha definitiva (reenvie os convites) |
   | `MFA_ENCRYPTION_KEY` | Exige recriptografar os segredos TOTP | Não troque sem um script de migração; os códigos de recuperação do MFA também deixam de valer (os usuários geram novos) |
   | `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` | Console do provedor | — |
   | Token do Coolify | Painel do Coolify | — |

2. Procure o segredo no histórico do Git e nos logs. **Não** reescreva o histórico sem autorização; considere o segredo comprometido de qualquer forma.
3. Registre o ocorrido e a causa.

## Documento privado publicado por engano
1. Retire a publicação: `POST /api/v1/publicacoes/{id}/retirar`.
2. Verifique em `public_data.portal_publications` se não sobrou nenhuma cópia.
3. A projeção usa lista branca, então registre como o conteúdo entrou (por exemplo, um título digitado com dado sensível) e corrija a revisão.

## Arquivos órfãos ou restauração de banco antigo
- A manutenção diária **relata** arquivos sem registro no banco com mais de 24 h (`orfaos_encontrados` no log `manutencao_concluida`) e **não apaga** enquanto `MANUTENCAO_REMOVER_ORFAOS=false`.
- **Depois de restaurar um backup antigo do banco** com o volume de documentos mais novo, os arquivos posteriores ao backup aparecem como órfãos. **Não** ligue a remoção antes de conferir:
  1. confronte com o manifesto do backup;
  2. recupere o que for preciso;
  3. só então ligue `MANUTENCAO_REMOVER_ORFAOS=true` por uma execução.
- Diretório de organização sem registro no banco nunca é apagado automaticamente (`manutencao_diretorio_desconhecido`).

## Upload recusado pelo antivírus
- **422 `arquivo_infectado`:** o arquivo não foi gravado. O log `upload_bloqueado_antivirus` traz só a assinatura. Oriente o usuário a obter o documento de outra fonte.
- **503 `antivirus_indisponivel`:** com o overlay `compose.antivirus.yaml`, nenhum upload entra sem verificação.
  1. Veja o healthcheck do `clamav`. Depois de um reinício, ele leva alguns minutos para carregar as assinaturas.
  2. Confira a memória (cerca de 1 GB).

## Pós-incidente
Registre a linha do tempo, a causa raiz, as ações e o teste de regressão. Atualize `docs/SEGURANCA.md` e este runbook.
