# Capturas das etapas 06 e 07 (dossiês e convênios)
Geradas sobre o build de produção com **API simulada**. Todos os dados são fixtures e aparecem marcados como "FIXTURE" nas telas. Há uma exceção: os estados vazios mostram o status real das fontes, com a CGU inativa e aguardando chave nova (P2).

| Arquivo | Tela |
|---|---|
| `dossies-lista-1440.png` | Lista de dossiês |
| `dossies-novo-dialogo-360.png` | Diálogo de novo dossiê no celular |
| `dossie-documentos-1440.png` | Documentos e versões, com SHA-256 calculado pelo servidor |
| `dossie-elegibilidade-1440.png` | Matriz de elegibilidade com evidência obrigatória |
| `dossie-relatorio-1440.png` | Ressalvas e valores separados, sem saldo inferido |
| `dossie-relatorio-escuro-1440.png` | O mesmo relatório no tema escuro |
| `dossie-leitor-1440.png` | Papel leitor, sem ações de escrita |
| `convenios-fixture-1440.png` | Lista de convênios com prazo de vigência |
| `convenios-vazio-1440.png` | Lista vazia, explicada pelo status real da CGU |
| `convenio-datas-inconsistentes-fixture-360.png` | Datas da fonte incoerentes, sinalizadas e não descartadas |

A validação **real**, com a API FastAPI e o PostgreSQL 17 de desenvolvimento, foi feita pela suíte Playwright do repositório em 24/11/2026: 82 testes aprovados e 23 pulados por desenho (ver `docs/RELATORIO-TESTES.md`). Essa execução incluiu o envio de um PDF real como versão 1 de um documento.
