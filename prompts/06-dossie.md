# Prompt 06 — Dossiê e plano de trabalho

Você é o engenheiro responsável pelo VirtusGov Intelligence. Trabalhe na raiz do repositório. Leia CLAUDE.md, ESPECIFICACAO.md, FONTES.md, DADOS.md, OPERACAO.md e STATUS.md. Inspecione o estado real e não sobrescreva trabalho válido. PostgreSQL 17 puro é obrigatório, sem Supabase.

## Pré-requisitos
Confirme em STATUS.md que a etapa 05 está com status "Concluída" com evidência registrada. Se alguma estiver pendente, bloqueada ou sem evidência, não implemente: relate a lacuna e pare. Confirme que a árvore de trabalho está limpa e que você está em uma branch própria desta etapa (ex.: etapa-06).

## Objetivo
Implemente upload privado com limites e MIME verificado, nomes internos aleatórios, hash, versionamento, download autorizado, auditoria e políticas de retenção. Crie dossiês, metas, elementos de despesa, revisão de elegibilidade, lançamentos e conciliação manual. Exporte relatório com ressalvas.

## Critérios de aceite
Teste acesso cruzado, path traversal, arquivo inválido, versionamento e cálculo Decimal. Caso piloto deve indicar plano ausente e despesa condicionada, sem autorização automática.

## Entrega
Apresente plano breve; implemente apenas esta etapa; execute verificações aplicáveis em ambiente isolado; registre arquivos alterados, comandos, resultados reais, riscos e limitações. Atualize STATUS.md e documentação. Não exponha segredos, não faça deploy nem operações destrutivas. Pare ao concluir esta etapa. Registre em STATUS.md que esta etapa requer revisão independente (Codex e Gemini, ver REVISOES.md) antes de avançar. Próximo prompt: prompts/07-transferencias.md (ou prompts/15-deploy.md para fechar o MVP em staging).
