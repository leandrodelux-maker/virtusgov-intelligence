"""Manutenção diária executada pelo worker (P12, P16, P28).

1. Limpeza do banco: limites de tentativa, sessões, redefinições de senha e convites vencidos.
2. Expurgo de arquivos de documentos excluídos logicamente, depois da carência E da retenção.
3. Expurgo de organizações encerradas cujo `purge_after` passou (dados de trabalho e diretório).
4. Exportações vencidas: arquivo apagado; gerações travadas marcadas como falha.
5. Varredura de órfãos (arquivos sem registro no banco, com mais de 24 h). Por segurança só
   RELATA por padrão; a remoção exige MANUTENCAO_REMOVER_ORFAOS=true (ver runbook de incidentes:
   depois de restaurar um backup antigo do banco, arquivos mais novos aparecem como "órfãos").

O worker só fala com o banco por funções SECURITY DEFINER do schema `ingestion`.
"""

import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import Engine, text

from virtusgov.logging import get_logger
from virtusgov.storage import LocalStorage

JOB_TYPE = "manutencao.executar"
LOTE_DOCUMENTOS = 200
LOTE_ORGANIZACOES = 10
IDADE_MINIMA_ORFAO_S = 24 * 3600
log = get_logger(__name__)


@dataclass
class ResultadoManutencao:
    limpeza: dict[str, Any] = field(default_factory=dict)
    arquivos_expurgados: int = 0
    organizacoes_expurgadas: int = 0
    exportacoes_expiradas: int = 0
    orfaos_encontrados: int = 0
    orfaos_removidos: int = 0
    falhas: int = 0


def _apagar(storage: LocalStorage, org: uuid.UUID, chave: str, res: ResultadoManutencao) -> bool:
    try:
        storage.delete(org, chave)
    except (OSError, ValueError) as exc:
        res.falhas += 1
        log.error("manutencao_falha_ao_apagar", organizacao=str(org), erro=type(exc).__name__)
        return False
    return True


def _varrer_orfaos(
    engine: Engine,
    storage: LocalStorage,
    res: ResultadoManutencao,
    *,
    remover: bool,
    agora: float,
) -> None:
    orgs = storage.organizations()
    if not orgs:
        return
    with engine.begin() as conn:
        situacao = {
            r.id: r.expurgada
            for r in conn.execute(
                text("SELECT * FROM ingestion.manutencao_situacao_organizacoes(:i)"),
                {"i": orgs},
            )
        }
    for org in orgs:
        if org not in situacao:
            # Diretório sem organização no banco: nunca apagar automaticamente.
            log.warning("manutencao_diretorio_desconhecido", organizacao=str(org))
            continue
        if situacao[org]:
            storage.delete_organization(org)  # expurgo que não terminou na execução anterior
            continue
        antigos = [n for n, mtime in storage.files(org) if agora - mtime > IDADE_MINIMA_ORFAO_S]
        temporarios = [n for n in antigos if n.endswith(".tmp")]
        chaves = [n for n in antigos if not n.endswith(".tmp")]
        vivas: set[str] = set()
        if chaves:
            with engine.begin() as conn:
                vivas = set(
                    conn.execute(
                        text("SELECT ingestion.manutencao_chaves_vivas(:o, :k)"),
                        {"o": org, "k": chaves},
                    ).scalar_one()
                )
        orfaos = [c for c in chaves if c not in vivas]
        res.orfaos_encontrados += len(orfaos) + len(temporarios)
        if not remover:
            continue
        for nome in temporarios:
            storage.delete_temporary(org, nome)
            res.orfaos_removidos += 1
        for chave in orfaos:
            if _apagar(storage, org, chave, res):
                res.orfaos_removidos += 1


def executar(
    engine: Engine,
    storage: LocalStorage,
    *,
    carencia_dias: int = 30,
    remover_orfaos: bool = False,
    heartbeat: Callable[[], None] = lambda: None,
    agora: float | None = None,
) -> ResultadoManutencao:
    res = ResultadoManutencao()
    with engine.begin() as conn:
        res.limpeza = dict(conn.execute(text("SELECT ingestion.manutencao_limpeza()")).scalar_one())
        res.limpeza["emails"] = conn.execute(text("SELECT ingestion.email_limpeza()")).scalar_one()

    while True:
        # Commit ANTES de apagar arquivos: se o processo cair no meio, sobra no máximo um
        # arquivo sem registro (órfão), nunca um registro apontando para arquivo inexistente
        # que ainda deveria existir.
        with engine.begin() as conn:
            lote = conn.execute(
                text("SELECT * FROM ingestion.manutencao_expurgar_documentos(:c, :l)"),
                {"c": carencia_dias, "l": LOTE_DOCUMENTOS},
            ).all()
        for r in lote:
            if _apagar(storage, r.organization_id, r.storage_key, res):
                res.arquivos_expurgados += 1
        heartbeat()
        if len(lote) < LOTE_DOCUMENTOS:
            break

    with engine.begin() as conn:
        orgs = (
            conn.execute(
                text("SELECT * FROM ingestion.manutencao_expurgar_organizacoes(:l)"),
                {"l": LOTE_ORGANIZACOES},
            )
            .scalars()
            .all()
        )
    for org in orgs:
        try:
            storage.delete_organization(org)
            res.organizacoes_expurgadas += 1
        except OSError as exc:
            res.falhas += 1  # a varredura de órfãos tenta de novo na próxima execução
            log.error("manutencao_falha_expurgo_org", organizacao=str(org), erro=type(exc).__name__)

    with engine.begin() as conn:
        vencidas = conn.execute(text("SELECT * FROM ingestion.manutencao_exportacoes()")).all()
    for r in vencidas:
        if r.storage_key and _apagar(storage, r.organization_id, r.storage_key, res):
            res.exportacoes_expiradas += 1
    heartbeat()

    _varrer_orfaos(
        engine, storage, res, remover=remover_orfaos, agora=time.time() if agora is None else agora
    )
    log.info(
        "manutencao_concluida",
        limpeza=res.limpeza,
        arquivos_expurgados=res.arquivos_expurgados,
        organizacoes_expurgadas=res.organizacoes_expurgadas,
        exportacoes_expiradas=res.exportacoes_expiradas,
        orfaos_encontrados=res.orfaos_encontrados,
        orfaos_removidos=res.orfaos_removidos,
        falhas=res.falhas,
    )
    return res
