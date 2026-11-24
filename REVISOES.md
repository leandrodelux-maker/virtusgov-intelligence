# Prompts para revisão independente
## Codex (após etapas 02, 04, 06, 09, 12, 15)
Leia AGENTS.md, ESPECIFICACAO.md, DADOS.md e STATUS.md. Revise o diff da branch atual sem alterar código inicialmente. Priorize falhas de autorização multi-tenant, RLS e pooling, exposição de segredos, SSRF, XSS/CSRF, concorrência de jobs, perda de dados, migrações, precisão financeira, deduplicação e contratos externos. Execute testes seguros em ambiente isolado e relate achados por severidade com caminho/linha, reprodução, impacto e correção proposta. Diferencie achado confirmado de hipótese. Não faça deploy. Após aprovação, corrija apenas os achados selecionados em branch separada, com testes de regressão.

## Gemini no Antigravity (após etapas 05 e demais módulos com UI)
Leia a especificação e abra o ambiente local/staging com dados sintéticos. Revise desktop 1440, tablet 768 e mobile 360, teclado, contraste, hierarquia, tabelas, filtros, gráficos, estados vazios, loading e erro. Proponha melhorias específicas com evidência visual e critérios de aceitação. Não modifique arquitetura, autenticação ou contratos de API. Não invente dados nem altere valores oficiais. Após aprovação, implemente apenas refinamentos visuais em branch separada e rode testes visuais.

## Claude Code — integração de revisão
Leia o relatório do revisor, confira cada achado no código, classifique e proponha correções mínimas. Execute testes de regressão, registre divergências fundamentadas, atualize STATUS.md. Não aceite mudanças automaticamente de outro agente.
