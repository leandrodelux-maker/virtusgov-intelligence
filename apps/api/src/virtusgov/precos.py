"""Estatística de preços sobre amostra comparável (Decimal; sem float).

Metodologia (exibida ao usuário):
- amostra: itens do PNCP com valor unitário estimado informado, não sigilosos, mesma unidade
  normalizada e descrição contendo todos os termos pesquisados;
- quartis por interpolação linear (método inclusivo); outliers fora de
  [Q1 - 1,5·IQR, Q3 + 1,5·IQR] excluídos com justificativa, somente com 4 ou mais valores;
- amostra com menos de 3 valores é insuficiente: estatísticas apenas informativas;
- resultado é subsídio de pesquisa de preços, não pesquisa definitiva.
"""

from dataclasses import dataclass, field
from decimal import Decimal

MINIMO_SUFICIENTE = 3
MINIMO_PARA_OUTLIER = 4
_K = Decimal("1.5")
_Q4 = Decimal("0.0001")


@dataclass(frozen=True)
class Estatisticas:
    n: int
    minimo: Decimal
    maximo: Decimal
    media: Decimal
    mediana: Decimal
    q1: Decimal
    q3: Decimal


@dataclass(frozen=True)
class Outlier:
    valor: Decimal
    motivo: str


@dataclass
class Analise:
    total: int
    mantidos: int
    estatisticas: Estatisticas | None
    outliers: list[Outlier] = field(default_factory=list)
    alertas: list[str] = field(default_factory=list)

    @property
    def suficiente(self) -> bool:
        return self.mantidos >= MINIMO_SUFICIENTE


def _quantil(ordenados: list[Decimal], p: Decimal) -> Decimal:
    pos = (len(ordenados) - 1) * p
    base = int(pos)
    frac = pos - base
    if base + 1 >= len(ordenados):
        return ordenados[base]
    return ordenados[base] + (ordenados[base + 1] - ordenados[base]) * frac


def estatisticas(valores: list[Decimal]) -> Estatisticas:
    ordenados = sorted(valores)
    n = len(ordenados)
    meio = n // 2
    mediana = ordenados[meio] if n % 2 else (ordenados[meio - 1] + ordenados[meio]) / 2
    return Estatisticas(
        n=n,
        minimo=ordenados[0],
        maximo=ordenados[-1],
        media=(sum(ordenados, Decimal(0)) / n).quantize(_Q4),
        mediana=mediana,
        q1=_quantil(ordenados, Decimal("0.25")),
        q3=_quantil(ordenados, Decimal("0.75")),
    )


def analisar(valores: list[Decimal]) -> Analise:
    if not valores:
        return Analise(
            total=0,
            mantidos=0,
            estatisticas=None,
            alertas=["Nenhum valor comparável encontrado no recorte."],
        )
    analise = Analise(total=len(valores), mantidos=len(valores), estatisticas=None)
    mantidos = list(valores)
    if len(valores) >= MINIMO_PARA_OUTLIER:
        base = estatisticas(valores)
        iqr = base.q3 - base.q1
        baixo, alto = base.q1 - _K * iqr, base.q3 + _K * iqr
        mantidos = []
        for v in valores:
            if v < baixo:
                analise.outliers.append(
                    Outlier(v, f"abaixo do limite inferior {baixo.quantize(_Q4)} (Q1 - 1,5·IQR)")
                )
            elif v > alto:
                analise.outliers.append(
                    Outlier(v, f"acima do limite superior {alto.quantize(_Q4)} (Q3 + 1,5·IQR)")
                )
            else:
                mantidos.append(v)
    analise.mantidos = len(mantidos)
    analise.estatisticas = estatisticas(mantidos) if mantidos else None
    if analise.mantidos < MINIMO_SUFICIENTE:
        analise.alertas.append(
            f"Amostra insuficiente ({analise.mantidos} valor(es)); "
            "estatísticas apenas informativas."
        )
    return analise
