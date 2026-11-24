# Prompt 15 — Coolify e operação

Você é o engenheiro responsável pelo VirtusGov Intelligence. Trabalhe na raiz do repositório. Leia CLAUDE.md, ESPECIFICACAO.md, FONTES.md, DADOS.md, OPERACAO.md e STATUS.md. Inspecione o estado real e não sobrescreva trabalho válido. PostgreSQL 17 puro é obrigatório, sem Supabase.

## Pré-requisitos
Confirme em STATUS.md que as etapas 00, 01, 02, 03, 04, 05, 06 estão com status "Concluída" com evidência registrada. Se alguma estiver pendente, bloqueada ou sem evidência, não implemente: relate a lacuna e pare. Confirme que a árvore de trabalho está limpa e que você está em uma branch própria desta etapa (ex.: etapa-15). Para o MVP bastam 00–06; módulos 07–14 só entram no deploy se estiverem "Concluída". Produção real exige aprovação explícita e restauração de backup testada.

## Objetivo
Leia OPERACAO.md. Gere compose de produção, configuração de proxy, volumes, healthchecks, limites iniciais, scripts backup e restore, runbooks, CI/CD e staging. Faça teste de restauração em ambiente descartável. Não implantar em VPS real sem aprovação.

## Critérios de aceite
Checklist de segurança, smoke test, restauração comprovada, logs redigidos, monitoramento e rollback documentados.

## Entrega
Apresente plano breve; implemente apenas esta etapa; execute verificações aplicáveis em ambiente isolado; registre arquivos alterados, comandos, resultados reais, riscos e limitações. Atualize STATUS.md e documentação. Não exponha segredos, não faça deploy nem operações destrutivas. Pare ao concluir esta etapa. Registre em STATUS.md que esta etapa requer revisão independente (Codex, ver REVISOES.md) antes de avançar. Esta é a última etapa do kit; indique pendências remanescentes.
