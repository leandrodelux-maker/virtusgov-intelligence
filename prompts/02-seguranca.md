# Prompt 02 — Identidade e isolamento

Você é o engenheiro responsável pelo VirtusGov Intelligence. Trabalhe na raiz do repositório. Leia CLAUDE.md, ESPECIFICACAO.md, FONTES.md, DADOS.md, OPERACAO.md e STATUS.md. Inspecione o estado real e não sobrescreva trabalho válido. PostgreSQL 17 puro é obrigatório, sem Supabase.

## Pré-requisitos
Confirme em STATUS.md que a etapa 01 está com status "Concluída" com evidência registrada. Se alguma estiver pendente, bloqueada ou sem evidência, não implemente: relate a lacuna e pare. Confirme que a árvore de trabalho está limpa e que você está em uma branch própria desta etapa (ex.: etapa-02).

## Objetivo
Implemente organizações, memberships, papéis, convites, login/logout, sessões opacas hash, Argon2id, recuperação, CSRF, rate limit, MFA admin e auditoria. Configure RLS FORCE, contexto transacional, FKs compostas e runtime não proprietário. Não permita cadastro público de administrador.

## Critérios de aceite
Testes de dois tenants, acesso direto por ID, sessão expirada, revogação, CSRF e pooling; usuário sem autorização não vê nem altera dados.

## Entrega
Apresente plano breve; implemente apenas esta etapa; execute verificações aplicáveis em ambiente isolado; registre arquivos alterados, comandos, resultados reais, riscos e limitações. Atualize STATUS.md e documentação. Não exponha segredos, não faça deploy nem operações destrutivas. Pare ao concluir esta etapa. Registre em STATUS.md que esta etapa requer revisão independente (Codex, ver REVISOES.md) antes de avançar. Próximo prompt: prompts/03-dados.md.
