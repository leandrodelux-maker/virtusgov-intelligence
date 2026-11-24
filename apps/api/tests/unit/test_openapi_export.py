import json

from virtusgov.scripts.export_openapi import DEFAULT_OUT, render


def test_export_e_deterministico_e_tem_rotas_de_saude() -> None:
    first, second = render(), render()
    assert first == second
    spec = json.loads(first)
    assert "/api/v1/saude/vivo" in spec["paths"]
    assert "/api/v1/saude/pronto" in spec["paths"]


def test_contrato_commitado_esta_atualizado() -> None:
    assert DEFAULT_OUT.exists(), "rode: uv run python -m virtusgov.scripts.export_openapi"
    assert DEFAULT_OUT.read_text(encoding="utf-8") == render(), (
        "packages/contracts/openapi.json desatualizado; exporte novamente"
    )


def test_nomes_de_esquema_unicos_e_estaveis() -> None:
    spec = json.loads(render())
    ambiguos = [nome for nome in spec["components"]["schemas"] if "__" in nome]
    assert ambiguos == [], f"modelos com nomes repetidos entre módulos: {ambiguos}"
