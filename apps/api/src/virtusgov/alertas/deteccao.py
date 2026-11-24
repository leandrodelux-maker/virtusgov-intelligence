"""Detecção de eventos a partir de registros oficiais JÁ persistidos.

Regras (ESPECIFICACAO.md, prompt 13 — "nenhum alerta de dado não confirmado"):
- só registros de fontes com status `ativo` e contrato verificado geram eventos;
- cada evento aponta para a versão exata do registro bruto (id, versão, hash do payload);
- a chave do evento inclui o id da versão do registro: reprocessar não duplica, e uma
  republicação real da fonte gera exatamente um evento "alterado";
- prazos (fim de vigência) só com datas coerentes; dado incoerente não vira alerta.
Roda com o papel `virtus_ingestion` (leitura de public_data, escrita só em change_events).
"""

from datetime import date, datetime

from sqlalchemy import Connection, text

from virtusgov.alertas import LOCK_ALERTAS
from virtusgov.ingestion.cgu import LINK_PAGAMENTO

FONTE_CONFIRMADA = """
    JOIN public_data.source_records r ON r.id = {alias}.source_record_id
    JOIN public_data.sources src ON src.id = r.source_id
     AND src.status = 'ativo' AND src.contract_verified_at IS NOT NULL
"""
# P21: só registros buscados depois da marca do tipo (1 h de sobreposição; inserção idempotente)
# ou de fonte cujo contrato foi verificado depois da marca (passa a valer por inteiro).
INCREMENTAL = """
       AND (CAST(:desde AS timestamptz) IS NULL
            OR r.fetched_at > CAST(:desde AS timestamptz) - interval '1 hour'
            OR src.contract_verified_at > CAST(:desde AS timestamptz) - interval '1 hour')
"""
SEM_MARCA = {"convenio.vigencia"}  # prazo depende do dia, não de registro novo

CONSULTAS: dict[str, str] = {
    "emenda.documento": f"""
        INSERT INTO public_data.change_events (id, event_type, event_key, change, source_id,
            source_record_id, record_version, payload_hash, municipality_code, subject_code,
            title, details, official_url, reference_date)
        SELECT gen_random_uuid(), 'emenda.documento', 'emenda.documento:' || r.id,
               CASE WHEN r.version = 1 THEN 'novo' ELSE 'alterado' END,
               r.source_id, r.id, r.version, r.payload_hash, b.municipality_code, a.code,
               CASE ad.phase WHEN 'empenho' THEN 'Empenho' WHEN 'liquidacao' THEN 'Liquidação'
                             WHEN 'pagamento' THEN 'Pagamento' ELSE 'Documento' END
                 || ' registrado na emenda ' || a.code || ' (' || a.year || ')',
               jsonb_strip_nulls(jsonb_build_object(
                   'emenda', a.code, 'ano', a.year, 'fase', ad.phase,
                   'documento', ad.document_code, 'data', ad.issue_date,
                   'valor', d.amount::text, 'favorecido', d.favored_name,
                   'favorecido_cnpj', d.favored_code)),
               CASE WHEN ad.phase = 'pagamento'
                    THEN replace(:link_pagamento, '{{codigo}}', ad.document_code) END,
               ad.issue_date
          FROM public_data.amendment_documents ad
          JOIN public_data.amendments a ON a.id = ad.amendment_id
          {FONTE_CONFIRMADA.format(alias="ad")}{INCREMENTAL}
          LEFT JOIN public_data.financial_documents d ON d.document_code = ad.document_code
          LEFT JOIN public_data.beneficiaries b ON b.cnpj = d.favored_code
        ON CONFLICT (event_key) DO NOTHING
    """,
    "sancao.registro": f"""
        INSERT INTO public_data.change_events (id, event_type, event_key, change, source_id,
            source_record_id, record_version, payload_hash, municipality_code, subject_code,
            title, details, official_url, reference_date)
        SELECT gen_random_uuid(), 'sancao.registro', 'sancao.registro:' || r.id,
               CASE WHEN r.version = 1 THEN 'novo' ELSE 'alterado' END,
               r.source_id, r.id, r.version, r.payload_hash, b.municipality_code,
               s.subject_document,
               'Registro no ' || s.registry || ' para o CNPJ ' || s.subject_document,
               jsonb_strip_nulls(jsonb_build_object(
                   'cadastro', s.registry, 'tipo', s.sanction_type, 'orgao', s.sanctioning_body,
                   'inicio', s.start_date, 'fim', s.end_date, 'publicacao', s.publication_date,
                   'fundamentacao', left(s.legal_basis, 300), 'processo', s.process_number)),
               CASE WHEN s.publication_link ~ '^https://' THEN s.publication_link END,
               coalesce(s.publication_date, s.start_date)
          FROM public_data.sanctions s
          {FONTE_CONFIRMADA.format(alias="s")}{INCREMENTAL}
          LEFT JOIN public_data.beneficiaries b ON b.cnpj = s.subject_document
        ON CONFLICT (event_key) DO NOTHING
    """,
    "convenio.registro": f"""
        INSERT INTO public_data.change_events (id, event_type, event_key, change, source_id,
            source_record_id, record_version, payload_hash, municipality_code, subject_code,
            title, details, official_url, reference_date)
        SELECT gen_random_uuid(), 'convenio.registro', 'convenio.registro:' || r.id,
               CASE WHEN r.version = 1 THEN 'novo' ELSE 'alterado' END,
               r.source_id, r.id, r.version, r.payload_hash, g.municipality_code,
               left(coalesce(g.number, g.external_id), 40),
               'Convênio ' || coalesce(g.number, g.external_id)
                 || coalesce(' — ' || g.situation, ''),
               jsonb_strip_nulls(jsonb_build_object(
                   'objeto', left(g.object, 300), 'situacao', g.situation,
                   'concedente', g.organ_name, 'valor_total', g.total_amount::text,
                   'valor_liberado', g.released_amount::text,
                   'vigencia_inicio', g.validity_start, 'vigencia_fim', g.validity_end,
                   'datas_inconsistentes',
                   CASE WHEN g.validity_start > g.validity_end THEN true END)),
               NULL,
               coalesce(g.last_release_date, g.publication_date, g.reference_date)
          FROM public_data.agreements g
          {FONTE_CONFIRMADA.format(alias="g")}{INCREMENTAL}
        ON CONFLICT (event_key) DO NOTHING
    """,
    # Prazo: um evento por limiar (60 e 30 dias) para a MESMA data de fim publicada.
    "convenio.vigencia": f"""
        INSERT INTO public_data.change_events (id, event_type, event_key, change, source_id,
            source_record_id, record_version, payload_hash, municipality_code, subject_code,
            title, details, official_url, reference_date)
        SELECT gen_random_uuid(), 'convenio.vigencia',
               'convenio.vigencia:' || g.id || ':' || g.validity_end || ':' || x.limiar,
               'prazo', r.source_id, r.id, r.version, r.payload_hash, g.municipality_code,
               left(coalesce(g.number, g.external_id), 40),
               'Vigência do convênio ' || coalesce(g.number, g.external_id)
                 || ' termina em até ' || x.limiar || ' dias',
               jsonb_strip_nulls(jsonb_build_object(
                   'vigencia_fim', g.validity_end, 'dias_restantes', g.validity_end - :hoje,
                   'limiar_dias', x.limiar, 'situacao', g.situation,
                   'objeto', left(g.object, 300))),
               NULL, g.validity_end
          FROM public_data.agreements g
          {FONTE_CONFIRMADA.format(alias="g")}
          CROSS JOIN LATERAL (SELECT CASE WHEN g.validity_end - :hoje <= 30 THEN 30
                                          ELSE 60 END AS limiar) x
         WHERE g.validity_end IS NOT NULL AND g.conclusion_date IS NULL
           AND (g.validity_start IS NULL OR g.validity_start <= g.validity_end)
           AND g.validity_end >= :hoje AND g.validity_end - :hoje <= 60
        ON CONFLICT (event_key) DO NOTHING
    """,
    "pncp.contratacao": f"""
        INSERT INTO public_data.change_events (id, event_type, event_key, change, source_id,
            source_record_id, record_version, payload_hash, municipality_code, subject_code,
            title, details, official_url, reference_date)
        SELECT gen_random_uuid(), 'pncp.contratacao', 'pncp.contratacao:' || r.id,
               CASE WHEN r.version = 1 THEN 'novo' ELSE 'alterado' END,
               r.source_id, r.id, r.version, r.payload_hash, n.municipality_code,
               left(n.control_number, 40),
               'Contratação no PNCP: ' || left(coalesce(n.object, n.control_number), 200),
               jsonb_strip_nulls(jsonb_build_object(
                   'numero_controle', n.control_number, 'orgao', n.organ_name,
                   'modalidade', m.name, 'situacao', n.situation,
                   'valor_estimado', n.estimated_total::text, 'publicado_em', n.published_at)),
               NULL, (n.published_at AT TIME ZONE 'America/Sao_Paulo')::date
          FROM public_data.procurement_notices n
          {FONTE_CONFIRMADA.format(alias="n")}{INCREMENTAL}
          LEFT JOIN public_data.procurement_modalities m ON m.id = n.modality_id
        ON CONFLICT (event_key) DO NOTHING
    """,
}


def detectar(conn: Connection, *, hoje: date) -> dict[str, int]:
    """Insere os eventos novos (idempotente). `hoje` é a data local (America/Sao_Paulo)."""
    conn.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": LOCK_ALERTAS})
    agora = conn.execute(text("SELECT now()")).scalar_one()
    marcas: dict[str, datetime] = {
        r.event_type: r.processed_until
        for r in conn.execute(
            text("SELECT event_type, processed_until FROM public_data.change_watermarks")
        )
    }
    contagem: dict[str, int] = {}
    for tipo, sql in CONSULTAS.items():
        desde = None if tipo in SEM_MARCA else marcas.get(tipo)
        res = conn.execute(
            text(sql), {"link_pagamento": LINK_PAGAMENTO, "hoje": hoje, "desde": desde}
        )
        contagem[tipo] = res.rowcount
        if tipo not in SEM_MARCA:
            conn.execute(
                text(
                    "INSERT INTO public_data.change_watermarks (event_type, processed_until) "
                    "VALUES (:t, :a) ON CONFLICT (event_type) DO UPDATE "
                    "SET processed_until = EXCLUDED.processed_until, updated_at = now()"
                ),
                {"t": tipo, "a": agora},
            )
    return contagem
