# Prompt 11 — Goiás e saúde

Você é o engenheiro responsável pelo VirtusGov Intelligence. Trabalhe na raiz do repositório. Leia CLAUDE.md, ESPECIFICACAO.md, FONTES.md, DADOS.md, OPERACAO.md e STATUS.md. Inspecione o estado real e não sobrescreva trabalho válido. PostgreSQL 17 puro é obrigatório, sem Supabase.

## Pré-requisitos
Confirme em STATUS.md que as etapas 03, 06 estão com status "Concluída" com evidência registrada. Se alguma estiver pendente, bloqueada ou sem evidência, não implemente: relate a lacuna e pare. Confirme que a árvore de trabalho está limpa e que você está em uma branch própria desta etapa (ex.: etapa-11).

## Objetivo
Catalogue SISLOG, dados abertos Goiás, FNS e InvestSUS. Priorize CSV/JSON oficiais e importação autorizada de planos. Não presumir API, não contornar CAPTCHA, autenticação ou restrições. Implemente staging de importação com mapeamento, validação e relatório.

## Critérios de aceite
Teste arquivos malformados, duplicidade, origem e revisão; conectores não verificados permanecem explicitamente desativados.

## Entrega
Apresente plano breve; implemente apenas esta etapa; execute verificações aplicáveis em ambiente isolado; registre arquivos alterados, comandos, resultados reais, riscos e limitações. Atualize STATUS.md e documentação. Não exponha segredos, não faça deploy nem operações destrutivas. Pare ao concluir esta etapa. Próximo prompt: prompts/12-ia.md.
