import pytest

from virtusgov import importacao

CSV_OK = (
    "Nº Emenda;Ano;Parlamentar;CNPJ Beneficiário;Valor;Data\n"
    "123/2025;2025;Deputado Teste;11.804.208/0001-80;150.000,00;10/03/2025\n"
    "124/2025;2025;Deputada Teste;11804208000180;1.500,50;11/03/2025\n"
).encode()
MAPA = {
    "numero_emenda": "Nº Emenda",
    "ano": "Ano",
    "autor": "Parlamentar",
    "cnpj_beneficiario": "CNPJ Beneficiário",
    "valor": "Valor",
    "data": "Data",
}


def test_le_csv_utf8_com_ponto_e_virgula() -> None:
    arq = importacao.ler_csv(CSV_OK)
    assert arq.delimitador == ";" and arq.codificacao == "utf-8"
    assert arq.colunas[0] == "Nº Emenda" and len(arq.linhas) == 2


def test_le_csv_windows_1252() -> None:
    arq = importacao.ler_csv("Município;Valor\nMoiporá;1,00\n".encode("cp1252"))
    assert arq.codificacao == "cp1252" and arq.linhas[0]["Município"] == "Moiporá"


@pytest.mark.parametrize(
    "ruim",
    [
        b"",
        b"\x00\x01\x02binario",
        b"so,cabecalho\n",
        b'a;b\n"aberta;1\n',
        ("x;" * 600 + "\n1").encode(),
    ],
)
def test_arquivos_malformados(ruim: bytes) -> None:
    with pytest.raises(importacao.ArquivoInvalido):
        importacao.ler_csv(ruim)


def test_validacao_normaliza_e_aponta_erros() -> None:
    arq = importacao.ler_csv(CSV_OK + b"125/2025;2025;X;11804208000181;abc;31/02/2025\n")
    linhas = importacao.validar(arq, "emendas_estaduais", MAPA)
    ok = linhas[0]
    assert ok.erros == [] and ok.normalizado["valor"] == "150000.00"
    assert ok.normalizado["cnpj_beneficiario"] == "11804208000180"
    assert ok.normalizado["data"] == "2025-03-10"
    ruim = linhas[2]
    campos = {e["campo"] for e in ruim.erros}
    assert campos == {"cnpj_beneficiario", "valor", "data"}


def test_mapeamento_incompleto_ou_coluna_inexistente() -> None:
    arq = importacao.ler_csv(CSV_OK)
    with pytest.raises(importacao.MapeamentoInvalido, match="obrigatório"):
        importacao.validar(arq, "emendas_estaduais", {"numero_emenda": "Nº Emenda"})
    with pytest.raises(importacao.MapeamentoInvalido, match="não existe"):
        importacao.validar(arq, "emendas_estaduais", {**MAPA, "valor": "Valor Pago"})


def test_duplicidade_dentro_do_lote() -> None:
    dup = CSV_OK + b"123/2025;2025;Deputado Teste;11804208000180;150.000,00;10/03/2025\n"
    linhas = importacao.validar(importacao.ler_csv(dup), "emendas_estaduais", MAPA)
    assert [ln.duplicada for ln in linhas] == [False, False, True]
