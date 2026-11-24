# Fixtures SICONFI — proveniência
Respostas **reais** da API do SICONFI (Tesouro Nacional), coletadas em 24/11/2026:
- `rreo-5213400-2024-p6-anexo01.json`: `GET .../siconfi/tt/rreo?an_exercicio=2024&nr_periodo=6&co_tipo_demonstrativo=RREO&no_anexo=RREO-Anexo 01&id_ente=5213400` (283 linhas)
- `extrato-5213400-2024.json`: `GET .../siconfi/tt/extrato_entregas?id_ente=5213400&an_referencia=2024` (39 entregas)

Única alteração: remoção do campo `links` do envelope e reformatação. Testes que alteram valores
(republicação, população ausente) fazem isso em cópia na memória.
