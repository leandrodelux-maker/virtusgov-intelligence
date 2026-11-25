# Pendências e bloqueios
Atualizado em 24/11/2026 (etapa 16). Fonte única detalhada; o STATUS.md resume.

## Etapas finais (por decisão do usuário em 24/11/2026, ficam por último)
| Ordem | ID | Etapa | Observação |
|---|---|---|---|
| 1 | P2 + P15 | Revogar a chave CGU antiga, emitir uma nova e guardá-la só no ambiente; depois confirmar com a 1ª resposta real o formato de valores e datas e o fim da paginação da API CGU | Os dados de emendas já entram sem chave pelo download oficial (`integrations/cgu-download.md`). A chave segue necessária para documentos, convênios e sanções pela API |
| 2 | P32 | Staging no Coolify com HTTPS: publicar imagens, smoke test, restauração de teste no destino e medição do RTO | Exige autorização. Artefatos prontos: `compose.prod.yaml`, overlays, workflow de deploy e `GUIA-DEPLOY.md`. **Caminho simplificado** para Coolify que já tem PostgreSQL 17: `compose.coolify.yaml`, simulado localmente com smoke aprovado (`evidencias/2026-11-24-coolify-banco-existente.md`). Precisa do repositório no GitHub (B2) |
| 3 | Backup externo | Agendar a cópia dos `.tar.gpg` para fora da VPS e repetir lá a restauração | Script e ensaios prontos (`runbooks/backup-e-restauracao.md`) |

## Para revisão final (opções salvas em 24/11/2026, nada executado)
Detalhes, evidência e ordem recomendada estão em `docs/REVISAO-FINAL.md`:
- opções O1–O6 (plano original × sistema entregue);
- revisão visual do Gemini: REV-01 a REV-23, integrada na branch `revisao-gemini-2026-11-24` (falta o merge);
- revisão do Codex, ainda sem relatório.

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
| P39 | Painel (`/painel`) sem os dados reais já carregados: lê só documentos da API CGU (zerados) e ignora repasses do download CGU, Transferegov, PNCP e SICONFI (opção O1) | Decisão na revisão final |
| P40 | Conectores FNS, Dados Abertos GO e DOU: só catalogados, sem verificação de contrato (opção O3) | Revisão final |
| P41 | Base de legislação e portarias para o assistente de IA (opção O4) | P25 e revisão final |
| P42 | Módulos do plano original não construídos (opção O5):<br>• dependem da chave CGU: recursos recebidos, licitações e contratos federais, benefícios sociais agregados, rastreamento completo de despesas;<br>• não dependem: inteligência parlamentar, ofícios e justificativas, comparativo entre municípios, indicadores do IBGE | P2 (parte) e revisão final |
| P43 | STATUS.md deve separar "código pronto" de "operando com dados reais" (opção O6) | Revisão final |
| P44 | Revisão visual do Gemini: **integrada** na branch `revisao-gemini-2026-11-24` (`docs/revisoes/integracao-gemini-2026-11-24.md`; Playwright 533 testes, 0 falhas). Falta o merge na `etapa-16`. Adiados: logo na prévia do portal, MFA dentro do shell e `og:image` | Autorização do merge |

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
