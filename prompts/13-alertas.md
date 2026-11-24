# Prompt 13 — Alertas e relatórios

Você é o engenheiro responsável pelo VirtusGov Intelligence. Trabalhe na raiz do repositório. Leia CLAUDE.md, ESPECIFICACAO.md, FONTES.md, DADOS.md, OPERACAO.md e STATUS.md. Inspecione o estado real e não sobrescreva trabalho válido. PostgreSQL 17 puro é obrigatório, sem Supabase.

## Pré-requisitos
Confirme em STATUS.md que as etapas 02, 03 estão com status "Concluída" com evidência registrada. Se alguma estiver pendente, bloqueada ou sem evidência, não implemente: relate a lacuna e pare. Confirme que a árvore de trabalho está limpa e que você está em uma branch própria desta etapa (ex.: etapa-13).

## Objetivo
Implemente preferências, eventos de mudança verificáveis, dedupe, outbox em PostgreSQL, scheduler, SMTP e adaptador WhatsApp opcional WAHA após validar contrato e autorização. Relatórios por período, fontes e ressalvas.

## Critérios de aceite
Teste retry sem duplicar envio, opt-out, timezone, falhas de entrega e usuários sem acesso. Nenhum alerta de dado não confirmado.

## Entrega
Apresente plano breve; implemente apenas esta etapa; execute verificações aplicáveis em ambiente isolado; registre arquivos alterados, comandos, resultados reais, riscos e limitações. Atualize STATUS.md e documentação. Não exponha segredos, não faça deploy nem operações destrutivas. Pare ao concluir esta etapa. Próximo prompt: prompts/14-saas.md.
