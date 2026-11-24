"""Exporta o OpenAPI da API para packages/contracts/openapi.json (determinístico).

Uso: uv run python -m virtusgov.scripts.export_openapi [caminho_saida]
Não conecta ao banco: usa uma URL fictícia apenas para montar a aplicação.
"""

import json
import sys
from pathlib import Path

from virtusgov.api.app import create_app
from virtusgov.config import Settings

DEFAULT_OUT = Path(__file__).resolve().parents[5] / "packages" / "contracts" / "openapi.json"


def render() -> str:
    settings = Settings(
        database_url="postgresql+psycopg://openapi:openapi@127.0.0.1:1/openapi",
        app_env="development",
    )
    spec = create_app(settings).openapi()
    return json.dumps(spec, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def main() -> None:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_OUT
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(render(), encoding="utf-8", newline="\n")
    print(f"OpenAPI exportado para {out}")


if __name__ == "__main__":
    main()
