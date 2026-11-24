"""Alertas: eventos verificáveis de dados oficiais, assinaturas opt-in e outbox de entregas."""

TIPOS_EVENTO = (
    "emenda.documento",
    "sancao.registro",
    "convenio.registro",
    "convenio.vigencia",
    "pncp.contratacao",
)

ROTULOS_EVENTO = {
    "emenda.documento": "Documento financeiro de emenda (empenho, liquidação ou pagamento)",
    "sancao.registro": "Registro em cadastro de sanções (CEIS, CNEP, CEPIM) por CNPJ",
    "convenio.registro": "Convênio novo ou alterado",
    "convenio.vigencia": "Fim de vigência de convênio em até 60 dias",
    "pncp.contratacao": "Contratação publicada no PNCP",
}

# Mesma chave do advisory lock usado em workspace.alertas_gerar (migração 0012).
LOCK_ALERTAS = 7_311_002_013
