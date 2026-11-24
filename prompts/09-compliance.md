# Prompt 09 — Fornecedores e sanções

Você é o engenheiro responsável pelo VirtusGov Intelligence. Trabalhe na raiz do repositório. Leia CLAUDE.md, ESPECIFICACAO.md, FONTES.md, DADOS.md, OPERACAO.md e STATUS.md. Inspecione o estado real e não sobrescreva trabalho válido. PostgreSQL 17 puro é obrigatório, sem Supabase.

## Pré-requisitos
Confirme em STATUS.md que a etapa 04 está com status "Concluída" com evidência registrada. Se alguma estiver pendente, bloqueada ou sem evidência, não implemente: relate a lacuna e pare. Confirme que a árvore de trabalho está limpa e que você está em uma branch própria desta etapa (ex.: etapa-09).

## Objetivo
Valide CEIS/CNEP/CEPIM no Swagger CGU. Consulte por CNPJ normalizado, preserve vigência, órgão, fonte e data da coleta. Gere comprovante de consulta com ressalva de cobertura e revisão humana. Restrinja dados pessoais.

## Critérios de aceite
Testes de homônimos, CNPJ inválido, sanção vencida, API indisponível; não confundir ausência de registros com certidão negativa.

## Entrega
Apresente plano breve; implemente apenas esta etapa; execute verificações aplicáveis em ambiente isolado; registre arquivos alterados, comandos, resultados reais, riscos e limitações. Atualize STATUS.md e documentação. Não exponha segredos, não faça deploy nem operações destrutivas. Pare ao concluir esta etapa. Registre em STATUS.md que esta etapa requer revisão independente (Codex, ver REVISOES.md) antes de avançar. Próximo prompt: prompts/10-fiscal.md.
