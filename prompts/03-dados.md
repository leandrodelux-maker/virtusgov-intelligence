# Prompt 03 — Catálogo e motor de ingestão

Você é o engenheiro responsável pelo VirtusGov Intelligence. Trabalhe na raiz do repositório. Leia CLAUDE.md, ESPECIFICACAO.md, FONTES.md, DADOS.md, OPERACAO.md e STATUS.md. Inspecione o estado real e não sobrescreva trabalho válido. PostgreSQL 17 puro é obrigatório, sem Supabase.

## Pré-requisitos
Confirme em STATUS.md que a etapa 02 está com status "Concluída" com evidência registrada. Se alguma estiver pendente, bloqueada ou sem evidência, não implemente: relate a lacuna e pare. Confirme que a árvore de trabalho está limpa e que você está em uma branch própria desta etapa (ex.: etapa-03).

## Objetivo
Implemente catálogo de fontes, municípios IBGE, beneficiários, raw records versionados, fila com leases e SKIP LOCKED, checkpoints, retry e dead-letter, logs redigidos. Adapte IBGE após validar documentação. Crie central de integrações com freshness, status e reprocessamento autorizado.

## Critérios de aceite
Teste paginação, 429, 401, timeout, concorrência, reinício, idempotência, alteração retroativa; nada de endpoints presumidos.

## Entrega
Apresente plano breve; implemente apenas esta etapa; execute verificações aplicáveis em ambiente isolado; registre arquivos alterados, comandos, resultados reais, riscos e limitações. Atualize STATUS.md e documentação. Não exponha segredos, não faça deploy nem operações destrutivas. Pare ao concluir esta etapa. Próximo prompt: prompts/04-emendas.md.
