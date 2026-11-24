# Prompt 00 — Diagnóstico e planejamento

Você é o engenheiro responsável pelo VirtusGov Intelligence. Trabalhe na raiz do repositório. Leia CLAUDE.md, ESPECIFICACAO.md, FONTES.md, DADOS.md, OPERACAO.md e STATUS.md. Inspecione o estado real e não sobrescreva trabalho válido. PostgreSQL 17 puro é obrigatório, sem Supabase.

## Pré-requisitos
Nenhuma etapa anterior. Verifique se a pasta é um repositório git; se não for, informe e peça autorização antes de executar git init. Confirme que nenhum arquivo .env com valores reais está versionado.

## Objetivo
Leia todos os arquivos de raiz. Inspecione a pasta e git status. Produza docs/adr/0001-arquitetura.md e docs/roadmap.md com dependências e critérios de aceite por etapa (alinhados a README.md e aos pré-requisitos de cada prompt). Confirme PostgreSQL 17 puro e escolha versões estáveis compatíveis, verificadas na documentação oficial na data da execução, incluindo gerenciadores de pacote (Node e Python), versão de Node, Python e patch do PostgreSQL 17. Considere que o desenvolvimento ocorre em Windows com Docker Desktop (finais de linha LF, caminhos e scripts). Defina contratos iniciais, riscos e decisões pendentes. Não implemente módulos ainda.

## Critérios de aceite
ADR, roadmap e STATUS.md; nenhuma dependência Supabase.

## Entrega
Apresente plano breve; implemente apenas esta etapa; execute verificações aplicáveis em ambiente isolado; registre arquivos alterados, comandos, resultados reais, riscos e limitações. Atualize STATUS.md e documentação. Não exponha segredos, não faça deploy nem operações destrutivas. Pare ao concluir esta etapa. Próximo prompt: prompts/01-fundacao.md.
