"""P17: upload com antivírus obrigatório (clamd FALSO local; dados SINTÉTICOS)."""

import socket
from pathlib import Path

from tests.db.cenarios import Cenario, entrar
from tests.db.test_saas import _upload
from tests.unit.test_antivirus import MARCADOR, _servidor
from virtusgov.storage import LocalStorage


def test_upload_bloqueado_limpo_e_antivirus_fora_do_ar(cenario: Cenario, tmp_path: Path) -> None:
    porta, t = _servidor()
    client = cenario.client(clamav_host="127.0.0.1", clamav_port=porta)
    client.app.state.storage = LocalStorage(tmp_path)  # type: ignore[attr-defined]
    entrar(client, cenario.admin_a.email)
    dossie = client.post("/api/v1/dossies", json={"titulo": "Dossiê antivírus"}).json()["id"]
    doc = client.post(
        f"/api/v1/dossies/{dossie}/documentos", json={"tipo": "outro", "titulo": "Anexo"}
    ).json()["id"]
    bloqueado = _upload(client, dossie, doc, "anexo.txt", b"texto " + MARCADOR)
    assert bloqueado.status_code == 422 and bloqueado.json()["codigo"] == "arquivo_infectado"
    t.join(timeout=5)
    assert not any(tmp_path.rglob("*")) or not any(p.is_file() for p in tmp_path.rglob("*")), (
        "arquivo bloqueado não é gravado"
    )

    porta2, t2 = _servidor()
    client.app.state.settings = client.app.state.settings.model_copy(  # type: ignore[attr-defined]
        update={"clamav_port": porta2}
    )
    assert _upload(client, dossie, doc, "anexo.txt", b"texto limpo").status_code == 201
    t2.join(timeout=5)

    livre = socket.socket()
    livre.bind(("127.0.0.1", 0))
    porta_fechada = livre.getsockname()[1]
    livre.close()
    client.app.state.settings = client.app.state.settings.model_copy(  # type: ignore[attr-defined]
        update={"clamav_port": porta_fechada}
    )
    fora = _upload(client, dossie, doc, "anexo.txt", b"texto")
    assert fora.status_code == 503 and fora.json()["codigo"] == "antivirus_indisponivel"
