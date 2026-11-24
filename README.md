# VirtusGov Intelligence — kit de desenvolvimento
Versão de planejamento 1.1 | 24/11/2026 | PostgreSQL 17 puro

## Como iniciar
1. Esta pasta é a raiz do repositório. Se ainda não for git, inicialize (`git init`) e vincule a um repositório privado no GitHub (ex.: `virtusgov-intelligence`). Abra a pasta no Antigravity.
2. Copie `.env.example` para `.env` apenas localmente e preencha fora do Git. `.gitignore` já impede o versionamento de `.env`. Não use chaves reais em dev.
3. Abra o Claude Code na raiz. Envie o prompt de `prompts/00-inicio.md` integralmente.
4. Execute um prompt de cada vez na ordem do índice abaixo, cada um em sua branch (`etapa-XX`). Cada prompt confere seus pré-requisitos em `STATUS.md` e para se faltarem. Revise o resultado, rode os testes e faça commit antes de avançar. Não execute todos de uma vez.
5. Use Gemini para revisão visual e Codex para revisão independente conforme `REVISOES.md`. Não deixe agentes editarem a mesma branch simultaneamente.
6. Use ambiente local ou staging com dados sintéticos; produção somente após aprovação e restauração de backup testada.

## Desenvolvimento
Comandos de backend, frontend, contratos e compose: [docs/DESENVOLVIMENTO.md](docs/DESENVOLVIMENTO.md). Estado atual e próxima ação: [STATUS.md](STATUS.md).

## Ordem de execução
| Etapa | Arquivo | Resultado |
|---|---|---|
| 00 | prompts/00-inicio.md | diagnóstico, plano e decisões |
| 01 | prompts/01-fundacao.md | monorepo, Docker, PostgreSQL 17 |
| 02 | prompts/02-seguranca.md | autenticação e multi-tenant |
| 03 | prompts/03-dados.md | catálogo territorial e ingestão |
| 04 | prompts/04-emendas.md | radar de emendas federais |
| 05 | prompts/05-interface.md | experiência e dashboards |
| 06 | prompts/06-dossie.md | dossiês, planos de trabalho e execução |
| 07 | prompts/07-transferencias.md | transferências e convênios |
| 08 | prompts/08-compras.md | PNCP e preços |
| 09 | prompts/09-compliance.md | fornecedores e sanções |
| 10 | prompts/10-fiscal.md | SICONFI e IBGE |
| 11 | prompts/11-estadual.md | Goiás, FNS e fontes complementares |
| 12 | prompts/12-ia.md | assistente documental com evidências |
| 13 | prompts/13-alertas.md | alertas e relatórios |
| 14 | prompts/14-saas.md | administração comercial e portal público |
| 15 | prompts/15-deploy.md | implantação e operação |

MVP: etapas 00–06 e 15 (staging), com piloto em Moiporá. Demais módulos em incrementos. Dependências e revisões obrigatórias por etapa estão na tabela de `STATUS.md`. O kit é uma especificação de desenvolvimento, não um sistema já implementado.

## Alterações 1.1
- Cada prompt ganhou seção "Pré-requisitos" e indica o próximo prompt e a revisão independente exigida.
- `STATUS.md` com uma linha por etapa, dependências e pendências conhecidas.
- `.env.example` com papéis de banco separados (runtime não é `postgres`), SMTP completo e base CGU a confirmar.
- `.gitignore` e `.gitattributes` mínimos (proteção de segredos e LF em ambiente Windows).
- `CLAUDE.md` e `AGENTS.md` devem permanecer idênticos.
