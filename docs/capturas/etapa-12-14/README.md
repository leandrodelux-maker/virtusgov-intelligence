# Capturas das etapas 12 (assistente IA) e 14 (SaaS, conta, publicações e portal)
Todas geradas sobre o build de produção (com CSP) a partir de uma **API simulada**, com fixtures marcadas como "FIXTURE" ou "SINTÉTICO". A logo do portal é um PNG sintético de 1×1 pixel.

| Arquivo | Tela |
|---|---|
| `ia-resposta-1440.png` | Resposta: aviso fixo, alertas de segurança, verificações do sistema, afirmações com citação (documento, versão e página), lacunas e custo |
| `ia-configuracao-360.png` | Política, aceite e orçamento em US$ (administrador da organização) |
| `ia-historico-1440.png` | Histórico e revisão humana |
| `conta-assinatura-1440.png` | Plano, limites, uso e excessos |
| `conta-marca-360.png` | Marca com prévia acessível |
| `conta-encerramento-1440.png` | Zona de perigo: retenção explicada; confirmação pelo identificador; nada é apagado |
| `publicacoes-em-revisao-1440.png` | Projeção exatamente como será publicada; aprovação por quatro olhos |
| `portal-lista-1440.png`, `portal-detalhe-360.png` | Portal público, sem login |
| `solicitar-acesso-360.png` | Solicitação institucional com consentimento |
| `admin-organizacoes-1440.png`, `admin-operacao-1440.png` | Administração da plataforma e métricas de operação |

**Validação real** (24/11/2026): Playwright contra a API FastAPI e o PostgreSQL 17.12 de dev, com CSP. Resultado: 409 testes, 347 aprovados, 62 pulados por desenho e 0 falhas. Nos testes reais, as ações de impacto (encerramento, suspensão, plano, faturas) não são executadas.
