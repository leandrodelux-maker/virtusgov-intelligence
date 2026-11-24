# Prompt 04 — Radar federal de emendas

Você é o engenheiro responsável pelo VirtusGov Intelligence. Trabalhe na raiz do repositório. Leia CLAUDE.md, ESPECIFICACAO.md, FONTES.md, DADOS.md, OPERACAO.md e STATUS.md. Inspecione o estado real e não sobrescreva trabalho válido. PostgreSQL 17 puro é obrigatório, sem Supabase.

## Pré-requisitos
Confirme em STATUS.md que a etapa 03 está com status "Concluída" com evidência registrada. Se alguma estiver pendente, bloqueada ou sem evidência, não implemente: relate a lacuna e pare. Confirme que a árvore de trabalho está limpa e que você está em uma branch própria desta etapa (ex.: etapa-04).

## Objetivo
Valide Swagger CGU e implemente adaptador server-side com chave no ambiente. Consulte emendas, documentos e vínculos, conforme contratos confirmados. Modele fatos financeiros e relações muitos-para-muitos. Crie API paginada, filtros e detalhe. Use fixture Moiporá de FONTES.md; integração real somente com chave nova autorizada.

## Critérios de aceite
Fixture retorna R$ 227.282,00 como pagamento, não saldo; testes de dedupe, nulos, agregação e rastreabilidade; links oficiais; status real de sync.

## Entrega
Apresente plano breve; implemente apenas esta etapa; execute verificações aplicáveis em ambiente isolado; registre arquivos alterados, comandos, resultados reais, riscos e limitações. Atualize STATUS.md e documentação. Não exponha segredos, não faça deploy nem operações destrutivas. Pare ao concluir esta etapa. Registre em STATUS.md que esta etapa requer revisão independente (Codex, ver REVISOES.md) antes de avançar. Próximo prompt: prompts/05-interface.md.
