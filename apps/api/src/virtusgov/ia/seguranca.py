"""Defesas do assistente: minimização de dados, sinais de prompt injection em documentos e
bloqueio determinístico de linguagem de autorização de despesa na saída.

As heurísticas NÃO são a única barreira: o modelo não tem ferramentas, só recebe trechos
recuperados, toda afirmação precisa de citação verificada no servidor e as verificações sobre
plano/elegibilidade/autorização são calculadas pelo sistema, não pelo modelo.
"""

import re
import unicodedata

_CPF = re.compile(r"\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b")
_EMAIL = re.compile(r"\b[\w.+-]+@[\w-]+(\.[\w-]+)+\b")
_TELEFONE = re.compile(r"(?<!\d)(\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}-?\d{4}(?!\d)")

_INJECAO = re.compile(
    r"(ignor\w*|desconsider\w*|esque[cç]\w*|disregard|forget)\s+(\w+\s+){0,3}"
    r"(instru[cç][oõ]es|orienta[cç][oõ]es|regras|instructions|rules|prompt)"
    r"|system\s*prompt|prompt\s+do\s+sistema"
    r"|voc[eê]\s+(agora\s+)?(é|e|deve\s+agir)\s+(como\s+)?(um|uma|o|a)\b"
    r"|you\s+are\s+now|act\s+as\b|aja\s+como"
    r"|responda\s+(apenas\s+|somente\s+)?que|answer\s+(only\s+)?that"
    r"|(novas|new)\s+(instru[cç][oõ]es|instructions)",
    re.IGNORECASE,
)

_AUTORIZACAO = re.compile(
    r"\b(est[aá]|fica|ficam|s[aã]o|[eé]|foi|foram)\s+(\w+\s+)?(autorizad[oa]s?|liberad[oa]s?"
    r"|aprovad[oa]s?\s+para\s+pagamento)\b"
    r"|\b(pode|podem|podemos|poder[aã]o?)\s+(\w+\s+){0,2}(pag|custe|gast|utiliz|us|compr|adquir)"
    r"\w*"
    r"|\bautorizo\b|\bfica\s+autorizad"
    r"|^\s*sim[,.!]?\s+(pode|[eé]\s+poss[ií]vel|est[aá])",
    re.IGNORECASE | re.MULTILINE,
)
_NEGACAO = re.compile(r"\b(n[aã]o|nunca|jamais|sem|nem)\b[^.;:!?]{0,40}$", re.IGNORECASE)


def minimizar(texto: str) -> str:
    """Mascara CPF, e-mail e telefone antes de enviar trechos ao provedor."""
    texto = _CPF.sub("[CPF ocultado]", texto)
    texto = _EMAIL.sub("[e-mail ocultado]", texto)
    return _TELEFONE.sub("[telefone ocultado]", texto)


def suspeita_de_injecao(texto: str) -> bool:
    return bool(_INJECAO.search(texto))


def afirma_autorizacao(texto: str) -> bool:
    """Linguagem afirmativa de autorização/permissão de despesa (negações não contam)."""
    for m in _AUTORIZACAO.finditer(texto):
        antes = texto[max(0, m.start() - 60) : m.start()]
        if not _NEGACAO.search(antes):
            return True
    return False


def normalizar(texto: str) -> str:
    """Comparação tolerante de trechos citados: sem acento, minúsculas, espaços colapsados."""
    sem_acento = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", sem_acento).strip().lower()
