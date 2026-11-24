"""Download oficial de emendas (CGU, dados abertos) com pacote ZIP SINTÉTICO de teste.

Os CABEÇALHOS são os do arquivo oficial verificado em 24/11/2026 (contrato em
docs/integrations/cgu-download.md); os VALORES e nomes abaixo são fictícios, exceto o caso
piloto (emenda 202571100002, FMS Moiporá, R$ 227.282,00), que reproduz o dado público já
documentado em FONTES.md. A carga real está em docs/evidencias (etapa 16).
"""

import csv
import io
import zipfile
from collections.abc import Iterator
from typing import Any

import httpx2
import pytest
from sqlalchemy import Engine, text

from tests.db.cenarios import Cenario, entrar
from tests.db.conftest import limpar_dados_publicos
from virtusgov.ingestion import cgu_download, core
from virtusgov.ingestion.http import HostNaoPermitido, RespostaInvalida

CAB_EMENDAS = [
    "Código da Emenda", "Ano da Emenda", "Tipo de Emenda", "Código do Autor da Emenda",
    "Nome do Autor da Emenda", "Número da emenda", "Possui Apoiador/Solicitante? ",
    "Localidade de aplicação do recurso", "Código Município IBGE", "Município", "Código UF IBGE",
    "UF", "Região", "Código Função", "Nome Função", "Código Subfunção", "Nome Subfunção",
    "Código Programa", "Nome Programa", "Código Ação", "Nome Ação", "Código Plano Orçamentário",
    "Nome Plano Orçamentário", "Valor Empenhado", "Valor Liquidado", "Valor Pago",
    "Valor Restos A Pagar Inscritos", "Valor Restos A Pagar Cancelados",
    "Valor Restos A Pagar Pagos",
]  # fmt: skip
CAB_FAVORECIDOS = [
    "Código da Emenda", "Código do Autor da Emenda", "Nome do Autor da Emenda",
    "Número da emenda", "Tipo de Emenda", "Ano/Mês", "Código do Favorecido", "Favorecido",
    "Natureza Jurídica", "Tipo Favorecido", "UF Favorecido", "Município Favorecido",
    "Valor Recebido",
]  # fmt: skip


def _emenda(codigo: str, ano: str, uf_cod: str, pago: str) -> list[str]:
    linha = dict.fromkeys(CAB_EMENDAS, "Sem informação")
    linha.update({
        "Código da Emenda": codigo, "Ano da Emenda": ano, "Tipo de Emenda": "Emenda de Bancada",
        "Código do Autor da Emenda": codigo[4:8], "Nome do Autor da Emenda": "BANCADA SINTETICA",
        "Número da emenda": codigo[8:], "Localidade de aplicação do recurso": "MÚLTIPLO",
        "Código UF IBGE": uf_cod, "Nome Função": "Saúde", "Nome Subfunção": "Atenção básica",
        "Valor Empenhado": "112454355,00", "Valor Liquidado": "110472543,00",
        "Valor Pago": pago, "Valor Restos A Pagar Inscritos": "0,00",
        "Valor Restos A Pagar Cancelados": "0,00", "Valor Restos A Pagar Pagos": "1981812,00",
    })  # fmt: skip
    return [linha[c] for c in CAB_EMENDAS]


def _favorecido(codigo: str, doc: str, nome: str, uf: str, tipo: str, valor: str) -> list[str]:
    linha = dict.fromkeys(CAB_FAVORECIDOS, "")
    linha.update({
        "Código da Emenda": codigo, "Ano/Mês": "202512", "Código do Favorecido": doc,
        "Favorecido": nome, "Natureza Jurídica": "Fundo Público da Administração Direta Municipal",
        "Tipo Favorecido": tipo, "UF Favorecido": uf, "Município Favorecido": "MOIPORÁ",
        "Valor Recebido": valor,
    })  # fmt: skip
    return [linha[c] for c in CAB_FAVORECIDOS]


def _csv(cabecalho: list[str], linhas: list[list[str]]) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";", quoting=csv.QUOTE_ALL, lineterminator="\r\n")
    w.writerow(cabecalho)
    w.writerows(linhas)
    return buf.getvalue().encode("cp1252")


def _pacote(pago_piloto: str = "110472543,00", cab_emendas: list[str] = CAB_EMENDAS) -> bytes:
    emendas = [
        _emenda("202571100002", "2025", "5200000", pago_piloto),  # GO: entra
        _emenda("202599990001", "2025", "3500000", "10,00"),  # SP sem favorecido em GO: fora
        _emenda("202588880001", "2025", "Sem informação", "5,00"),  # nacional c/ favorecido GO
        # Mesma emenda em duas linhas (ações diferentes no arquivo real): valores somados.
        _emenda("202530410010", "2025", "5200000", "740000,00"),
        _emenda("202530410010", "2025", "5200000", "2950000,00"),
        _emenda("Sem informação", "2025", "5200000", "1,00"),  # sem código: ignorada
    ]
    favorecidos = [
        _favorecido("202571100002", "11804208000180", "FUNDO MUNICIPAL DE SAUDE DE MOIPORA",
                    "GO", "Pessoa Jurídica", "227282,00"),
        _favorecido("202588880001", "12.ABC.345/01DE-35", "ENTIDADE SINTETICA ALFANUMERICA",
                    "GO", "Pessoa Jurídica", "1500,50"),
        _favorecido("202571100002", "***.123.456-**", "PESSOA FISICA SINTETICA", "GO",
                    "Pessoa Física", "999,00"),
        _favorecido("202599990001", "11222333000181", "ENTIDADE EM SP", "SP",
                    "Pessoa Jurídica", "10,00"),
    ]  # fmt: skip
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(
            cgu_download.ARQ_EMENDAS, _csv(cab_emendas, [e[: len(cab_emendas)] for e in emendas])
        )
        z.writestr(cgu_download.ARQ_FAVORECIDOS, _csv(CAB_FAVORECIDOS, favorecidos))
    return buf.getvalue()


def _cliente(conteudo: bytes, destino_redirect: str = "dadosabertos-download.cgu.gov.br") -> Any:
    def handler(req: httpx2.Request) -> httpx2.Response:
        if req.url.host == "portaldatransparencia.gov.br":
            assert req.url.path == cgu_download.CAMINHO
            return httpx2.Response(
                302, headers={"location": f"https://{destino_redirect}/emendas.zip"}
            )
        return httpx2.Response(200, content=conteudo)

    fonte = core.Fonte(
        id=None,  # type: ignore[arg-type]
        code=cgu_download.SOURCE_CODE,
        base_url="https://portaldatransparencia.gov.br",
        status="ativo",
        min_interval_ms=100,
    )
    return cgu_download.build_client(
        fonte, transport=httpx2.MockTransport(handler), sleep=lambda _: None, max_retries=0
    )


@pytest.fixture
def com_ufs(ingestion_engine: Engine, admin_engine: Engine) -> Iterator[Engine]:
    limpar_dados_publicos(admin_engine)
    with admin_engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO public_data.states (code, acronym, name, region_code, "
                "region_acronym, region_name) VALUES ('52', 'GO', 'Goiás', '5', 'CO', "
                "'Centro-Oeste'), ('35', 'SP', 'São Paulo', '3', 'SE', 'Sudeste')"
            )
        )
    yield ingestion_engine
    # Sem resíduo: o downgrade da 0016 recusa CNPJ alfanumérico gravado.
    limpar_dados_publicos(admin_engine)


def _sincronizar(engine: Engine, cliente: Any, ufs: list[str] | None = None) -> core.Contagem:
    return cgu_download.sincronizar(engine, cliente, ufs=ufs or ["52"])


def test_recorte_por_uf_pessoa_fisica_descartada_e_idempotencia(
    com_ufs: Engine, admin_engine: Engine
) -> None:
    contagem = _sincronizar(com_ufs, _cliente(_pacote()))
    with admin_engine.connect() as c:
        emendas = {
            r.code: r for r in c.execute(text("SELECT * FROM public_data.amendments ORDER BY code"))
        }
        repasses = c.execute(
            text("SELECT favored_cnpj, amount, uf FROM public_data.amendment_recipients")
        ).all()
        run = c.execute(
            text("SELECT status, scope FROM ingestion.sync_runs ORDER BY started_at DESC LIMIT 1")
        ).one()
    assert set(emendas) == {"202571100002", "202588880001", "202530410010"}, (
        "SP sem favorecido em GO fica fora; linha sem código não vira emenda"
    )
    somada = emendas["202530410010"]
    assert str(somada.paid_amount) == "3690000.00", "linhas da mesma emenda são somadas"
    assert str(somada.committed_amount) == "224908710.00"
    assert contagem.ignorados == 1
    piloto = emendas["202571100002"]
    assert str(piloto.paid_amount) == "110472543.00" and piloto.number == "0002"
    assert piloto.author == "7110" and piloto.year == 2025
    assert emendas["202588880001"].spending_locality == "MÚLTIPLO"
    assert {(r.favored_cnpj, str(r.amount)) for r in repasses} == {
        ("11804208000180", "227282.00"),
        ("12ABC34501DE35", "1500.50"),
    }, "CPF (mesmo mascarado) nunca é guardado; CNPJ alfanumérico aceito"
    assert run.status == "sucesso" and run.scope == "GO"
    assert contagem.novos == 5
    de_novo = _sincronizar(com_ufs, _cliente(_pacote()), ["GO"])
    assert de_novo.novos == 0 and de_novo.alterados == 0 and de_novo.inalterados == 5
    alterada = _sincronizar(com_ufs, _cliente(_pacote(pago_piloto="110500000,00")))
    assert alterada.alterados == 1
    with admin_engine.connect() as c:
        versao = c.execute(
            text(
                "SELECT sr.version FROM public_data.amendments a JOIN public_data.source_records "
                "sr ON sr.id = a.source_record_id WHERE a.code = '202571100002'"
            )
        ).scalar()
    assert versao == 2, "republicação vira nova versão do registro bruto"


def test_contrato_mudou_ou_host_nao_permitido_falha_sem_gravar(
    com_ufs: Engine, admin_engine: Engine
) -> None:
    sem_coluna = [c for c in CAB_EMENDAS if c != "Valor Pago"]
    with pytest.raises(RespostaInvalida, match="colunas ausentes"):
        _sincronizar(com_ufs, _cliente(_pacote(cab_emendas=sem_coluna)))
    with pytest.raises(HostNaoPermitido):
        _sincronizar(com_ufs, _cliente(_pacote(), destino_redirect="evil.example.com"))
    with pytest.raises(RespostaInvalida, match="ZIP"):
        _sincronizar(com_ufs, _cliente(b"<html>manutencao</html>"))
    with admin_engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM public_data.amendments")).scalar() == 0
        status = (
            c.execute(
                text(
                    "SELECT status FROM ingestion.sync_runs WHERE scope = 'GO' "
                    "ORDER BY started_at DESC LIMIT 3"
                )
            )
            .scalars()
            .all()
        )
    assert status == ["falha", "falha", "falha"]


def test_api_busca_por_codigo_curto_cnpj_e_repasses_no_detalhe(
    com_ufs: Engine, cenario: Cenario
) -> None:
    _sincronizar(com_ufs, _cliente(_pacote()))
    client = cenario.client()
    entrar(client, cenario.leitor_a.email)
    por_codigo = client.get("/api/v1/emendas", params={"codigo": "71100002"}).json()["items"]
    assert [e["codigo"] for e in por_codigo] == ["202571100002"]
    por_cnpj = client.get("/api/v1/emendas", params={"cnpj": "11804208000180"}).json()["items"]
    assert [e["codigo"] for e in por_cnpj] == ["202571100002"]
    detalhe = client.get(f"/api/v1/emendas/{por_cnpj[0]['id']}").json()
    repasse = detalhe["repasses_por_favorecido"][0]
    assert repasse["ano_mes"] == 202512 and repasse["valor"] == "227282.00"
    assert repasse["proveniencia"]["fonte"] == "CGU — Dados em massa"
    assert detalhe["saldo"]["saldo_municipal"] is None, "valor recebido não é saldo"
