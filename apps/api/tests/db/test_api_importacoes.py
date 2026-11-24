"""Importação de arquivos oficiais (dados SINTÉTICOS de teste) com PostgreSQL 17 real."""

from fastapi.testclient import TestClient

from tests.db.cenarios import Cenario, entrar

CABECALHO = "Nº Emenda;Ano;Parlamentar;CNPJ Beneficiário;Valor\n"
MAPA = {
    "numero_emenda": "Nº Emenda",
    "ano": "Ano",
    "autor": "Parlamentar",
    "cnpj_beneficiario": "CNPJ Beneficiário",
    "valor": "Valor",
}


def _enviar(
    c: TestClient, conteudo: str, nome: str = "emendas.csv", fonte: str = "goias.sislog"
) -> object:
    return c.post(
        "/api/v1/importacoes",
        params={"modelo": "emendas_estaduais", "fonte": fonte, "nome": nome},
        content=conteudo.encode(),
        headers={"Content-Type": "text/csv"},
    )


def test_fluxo_validacao_revisao_e_duplicidade_entre_lotes(cenario: Cenario) -> None:
    admin = cenario.client()
    entrar(admin, cenario.admin_a.email)
    ok = _enviar(admin, CABECALHO + "100/2025;2025;Dep. A;11804208000180;1.000,00\n")
    assert ok.status_code == 201, ok.text  # type: ignore[attr-defined]
    lote = ok.json()  # type: ignore[attr-defined]
    rel = admin.put(
        f"/api/v1/importacoes/{lote['id']}/mapeamento", json={"mapeamento": MAPA}
    ).json()
    assert rel["status"] == "validado" and rel["erros"] == 0
    assert (
        admin.post(f"/api/v1/importacoes/{lote['id']}/revisao", json={"decisao": "aprovar"}).json()[
            "status"
        ]
        == "aprovado"
    )

    segundo = _enviar(
        admin,
        CABECALHO + "100/2025;2025;Dep. A;11804208000180;1.000,00\n"
        "101/2025;2025;Dep. B;11804208000181;abc\n",
        nome="segundo.csv",
    ).json()  # type: ignore[attr-defined]
    rel2 = admin.put(
        f"/api/v1/importacoes/{segundo['id']}/mapeamento", json={"mapeamento": MAPA}
    ).json()
    assert rel2["status"] == "com_erros" and rel2["erros"] == 1 and rel2["duplicadas"] == 1
    linhas = {p["linha"]: p for p in rel2["amostra_problemas"]}
    assert linhas[2]["duplicada"] is True, "já aprovada em lote anterior"
    assert {e["campo"] for e in linhas[3]["erros"]} == {"cnpj_beneficiario", "valor"}
    bloqueado = admin.post(
        f"/api/v1/importacoes/{segundo['id']}/revisao", json={"decisao": "aprovar"}
    )
    assert bloqueado.status_code == 409 and bloqueado.json()["codigo"] == "lote_com_erros"


def test_arquivo_malformado_repetido_e_origem(cenario: Cenario) -> None:
    c = cenario.client()
    entrar(c, cenario.admin_a.email)
    ruim = _enviar(c, 'a;b\n"aberta;1\n')
    assert ruim.status_code == 422 and ruim.json()["codigo"] == "arquivo_malformado"  # type: ignore[attr-defined]
    corpo = CABECALHO + "200/2025;2025;Dep. C;11804208000180;5,00\n"
    assert _enviar(c, corpo, nome="x.csv").status_code == 201  # type: ignore[attr-defined]
    repetido = _enviar(c, corpo, nome="y.csv")
    assert repetido.status_code == 409  # type: ignore[attr-defined]
    origem = _enviar(c, corpo, fonte="cgu.api")
    assert origem.status_code == 422 and origem.json()["codigo"] == "origem_invalida"  # type: ignore[attr-defined]
    lote = c.get("/api/v1/importacoes").json()[0]
    falta = c.put(
        f"/api/v1/importacoes/{lote['id']}/mapeamento",
        json={"mapeamento": {"numero_emenda": "Nº Emenda"}},
    )
    assert falta.status_code == 422 and falta.json()["codigo"] == "mapeamento_invalido"


def test_revisao_restrita_e_isolamento(cenario: Cenario) -> None:
    a = cenario.client()
    entrar(a, cenario.admin_a.email)
    lote = _enviar(a, CABECALHO + "300/2025;2025;Dep. D;11804208000180;7,00\n").json()  # type: ignore[attr-defined]
    a.put(f"/api/v1/importacoes/{lote['id']}/mapeamento", json={"mapeamento": MAPA})
    leitor = cenario.client()
    entrar(leitor, cenario.leitor_a.email)
    assert (
        leitor.post(
            f"/api/v1/importacoes/{lote['id']}/revisao", json={"decisao": "aprovar"}
        ).status_code
        == 403
    )
    assert _enviar(leitor, CABECALHO + "1/2025;2025;X;11804208000180;1,00\n").status_code == 403  # type: ignore[attr-defined]
    b = cenario.client()
    entrar(b, cenario.admin_b.email)
    assert b.get(f"/api/v1/importacoes/{lote['id']}").status_code == 404
    assert b.get("/api/v1/importacoes").json() == []
