# Prompt 08 — PNCP e banco de preços

Você é o engenheiro responsável pelo VirtusGov Intelligence. Trabalhe na raiz do repositório. Leia CLAUDE.md, ESPECIFICACAO.md, FONTES.md, DADOS.md, OPERACAO.md e STATUS.md. Inspecione o estado real e não sobrescreva trabalho válido. PostgreSQL 17 puro é obrigatório, sem Supabase.

## Pré-requisitos
Confirme em STATUS.md que as etapas 03, 05 estão com status "Concluída" com evidência registrada. Se alguma estiver pendente, bloqueada ou sem evidência, não implemente: relate a lacuna e pare. Confirme que a árvore de trabalho está limpa e que você está em uma branch própria desta etapa (ex.: etapa-08).

## Objetivo
Valide API de consulta PNCP. Importe contratações e itens por recorte. Normalize unidade e descrição com revisão; filtre região, data, quantidade e modalidade. Calcule estatísticas sobre amostra comparável, apresente metodologia, outliers e fontes; exporte subsídio de pesquisa de preços.

## Critérios de aceite
Testes de unidades incompatíveis, amostra pequena, duplicidades, valores ausentes e exportação reproduzível.

## Entrega
Apresente plano breve; implemente apenas esta etapa; execute verificações aplicáveis em ambiente isolado; registre arquivos alterados, comandos, resultados reais, riscos e limitações. Atualize STATUS.md e documentação. Não exponha segredos, não faça deploy nem operações destrutivas. Pare ao concluir esta etapa. Registre em STATUS.md que esta etapa requer revisão independente (Gemini, ver REVISOES.md) antes de avançar. Próximo prompt: prompts/09-compliance.md.
