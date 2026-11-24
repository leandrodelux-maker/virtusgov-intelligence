# Prompt 01 — Fundação do monorepo

Você é o engenheiro responsável pelo VirtusGov Intelligence. Trabalhe na raiz do repositório. Leia CLAUDE.md, ESPECIFICACAO.md, FONTES.md, DADOS.md, OPERACAO.md e STATUS.md. Inspecione o estado real e não sobrescreva trabalho válido. PostgreSQL 17 puro é obrigatório, sem Supabase.

## Pré-requisitos
Confirme em STATUS.md que a etapa 00 está com status "Concluída" com evidência registrada. Se alguma estiver pendente, bloqueada ou sem evidência, não implemente: relate a lacuna e pare. Confirme que a árvore de trabalho está limpa e que você está em uma branch própria desta etapa (ex.: etapa-01).

## Objetivo
Crie estrutura apps/web, apps/api, apps/worker, packages/contracts, infra, docs e tests. Configure Next.js, FastAPI, SQLAlchemy, Alembic, psycopg, Dockerfiles multi-stage, compose dev com postgres:17, volumes, rede privada, healthchecks, .gitignore e CI. Crie roles separadas e migração inicial. Configure fila PostgreSQL básica. Gere OpenAPI e cliente TS.

## Critérios de aceite
Compose sobe em ambiente local; readiness, migração em banco vazio, lint, testes e build passam; DB sem porta pública em produção.

## Entrega
Apresente plano breve; implemente apenas esta etapa; execute verificações aplicáveis em ambiente isolado; registre arquivos alterados, comandos, resultados reais, riscos e limitações. Atualize STATUS.md e documentação. Não exponha segredos, não faça deploy nem operações destrutivas. Pare ao concluir esta etapa. Próximo prompt: prompts/02-seguranca.md.
