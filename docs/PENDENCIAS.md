# Pendências e bloqueios
Atualizado em 24/11/2026 (etapa 16). Fonte única detalhada; o STATUS.md resume.

## Etapas finais (por decisão do usuário em 24/11/2026, ficam por último)
| Ordem | ID | Etapa | Observação |
|---|---|---|---|
| 1 | P2 + P15 | Revogar a chave CGU antiga, emitir uma nova e guardá-la só no ambiente; depois confirmar com a 1ª resposta real o formato de valores e datas e o fim da paginação da API CGU | Os dados de emendas já entram sem chave pelo download oficial (`integrations/cgu-download.md`). A chave segue necessária para documentos, convênios e sanções pela API |
| 2 | P32 | Staging no Coolify com HTTPS: publicar imagens, smoke test, restauração de teste no destino e medição do RTO | Exige autorização. Artefatos prontos: `compose.prod.yaml`, overlays, workflow de deploy e `GUIA-DEPLOY.md` |
| 3 | Backup externo | Agendar a cópia dos `.tar.gpg` para fora da VPS e repetir lá a restauração | Script e ensaios prontos (`runbooks/backup-e-restauracao.md`) |

## Bloqueios (exigem intervenção humana)
| ID | Bloqueio | Como resolver |
|---|---|---|
| B2 / P1 | Sem remote no GitHub nem autorização de push: o CI nunca rodou | Criar repositório privado e autorizar o push |

## Pendências abertas
| ID | Pendência | Depende de |
|---|---|---|
| P4 | Plano de trabalho da emenda piloto. **Verificado em 24/11/2026:** os dados financeiros agora são REAIS (download oficial), mas o plano não existe nos dados abertos: é transferência fundo a fundo do FNS e fica no InvestSUS, de acesso restrito. O gestor precisa anexá-lo ao dossiê | Gestor |
| P6 / P29 | Encarregado (DPO), política de privacidade, termos, RIPD; confirmar o prazo mínimo de 90 dias antes do expurgo após encerramento | Usuário / jurídico |
| P7 | Tipografia final (hoje é a fonte do sistema) | Decisão de produto |
| P8 / P20 | Domínio e SMTP de um provedor real. O protocolo SMTP com STARTTLS já foi validado contra servidor real local | Credencial do provedor |
| P19 | WAHA: parear um número, ter autorização institucional e avaliar os termos de uso. O contrato já foi validado contra instância real local | Usuário / instituição |
| P25 | Validação real dos provedores de IA (Anthropic, OpenAI ou Gemini): 1 pergunta de teste com evidência datada | Chave e autorização de custo |
| P30 | Preços dos planos comerciais (hoje nulos = contrato); cobrança manual | Comercial |
| P33 | Alertador externo (uptime, disco, falha de backup ou manutenção) ligado a `/admin/operacao` e aos logs | Escolha do serviço |
| P34 | Renovar periodicamente digests e SHAs fixados (postgres, ClamAV, Actions), por exemplo com Dependabot | Remote (B2) |
| P38 | Transferegov: módulos discricionárias/legais, fundo a fundo e TED ainda não verificados | Etapa futura |

## Resolvidas
| ID | Resolução (24/11/2026, salvo indicação) |
|---|---|
| B1 | PostgreSQL 17.12 portátil (dev/testes) e Docker Desktop validado (P10) |
| P3, P5, P9, P22, P26, P27 | Etapas 01–15 |
| P10 | Build e compose validados localmente em Docker (etapa 15) |
| P11 | Códigos de recuperação do MFA (migração 0017) |
| P12 | Limpeza diária de sessões, limites de tentativa, redefinições e convites (0019) |
| P13 | E-mail transacional por fila cifrada com reenvio pelo worker (0022) |
| P14 | Central de integrações e busca de municípios já existiam (pendência desatualizada) |
| P16 | Exclusão lógica de documento e expurgo após carência e retenção (0019) |
| P17 | Antivírus ClamAV opcional, obrigatório quando configurado (`compose.antivirus.yaml`); EICAR detectado em contêiner |
| P18 | CNPJ alfanumérico (IN RFB 2.229/2024, vigente desde 27/07/2026), com a regra oficial do DV (0016) |
| P21 | Detecção de eventos incremental por marca (0021) |
| P23 | Adaptadores OpenAI e Gemini implementados com contratos oficiais (validação real em P25) |
| P24 | Busca textual insensível a acento (0020) |
| P28 | Exportação em segundo plano e expurgo automatizado após encerramento (0019) |
| P31 | CSP com nonce, sem `'unsafe-inline'` em scripts |
| P35 | Lacunas de contrato (slug, logo autenticada, faturas por organização, quem preparou a publicação, lista de usuários) |
| P36 | Portal público indexável (decisão do usuário): robots, sitemap e metadados; API e app privado com `noindex` |
| P37 | Imagem própria do PostgreSQL sem gosu (Trivy: 0 HIGH/CRITICAL) |
