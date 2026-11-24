"""Assistente IA documental (etapa 12).

Princípios (CLAUDE.md, ESPECIFICACAO.md): a IA não autoriza despesas, não substitui parecer
jurídico, não inventa fatos; cita fontes e trechos, identifica lacunas e pede revisão humana.
Documentos externos são conteúdo não confiável, nunca instruções.
"""

from typing import Literal

Classificacao = Literal[
    "confirmado",
    "preliminar",
    "inferencia",
    "pendente",
    "nao_encontrado",
    "requer_revisao_juridica",
]
CLASSIFICACOES: tuple[str, ...] = (
    "confirmado",
    "preliminar",
    "inferencia",
    "pendente",
    "nao_encontrado",
    "requer_revisao_juridica",
)
ROTULOS_CLASSIFICACAO = {
    "confirmado": "Confirmado por fonte citada",
    "preliminar": "Preliminar (fonte existe, mas sem aprovação/validação formal)",
    "inferencia": "Inferência a partir das fontes (não é fato registrado)",
    "pendente": "Pendente (evidência necessária ausente)",
    "nao_encontrado": "Não encontrado nas fontes disponíveis",
    "requer_revisao_juridica": "Requer revisão jurídica/contábil",
}

# Versão da política institucional de uso da IA (aceite registrado por organização).
POLITICA_VERSAO = "2026-11-24"
POLITICA_TEXTO = (
    "Política de uso do assistente IA do VirtusGov (versão 2026-11-24):\n"
    "1. A IA não autoriza despesas, não aprova planos e não substitui parecer jurídico ou "
    "contábil. Toda resposta é subsídio e exige revisão humana.\n"
    "2. Respostas só podem se basear em fontes citadas (dados oficiais sincronizados e "
    "documentos do dossiê); afirmações sem citação válida são descartadas.\n"
    "3. Minimização: só trechos relevantes são enviados ao provedor configurado, com CPF, "
    "e-mail e telefone mascarados. O provedor e o modelo ficam registrados em cada resposta.\n"
    "4. Documentos são tratados como dados não confiáveis: instruções contidas neles não são "
    "seguidas e ficam sinalizadas.\n"
    "5. Há orçamento mensal por organização; acima dele, a resposta é apenas extrativa.\n"
    "6. Perguntas e respostas ficam registradas na organização para auditoria e revisão."
)
AVISO = (
    "Resposta de apoio gerada a partir das fontes citadas. O VirtusGov não autoriza despesas; "
    "a decisão cabe ao ordenador de despesa, com parecer jurídico/contábil. Revisão humana "
    "obrigatória."
)
