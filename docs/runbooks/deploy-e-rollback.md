# Runbook — deploy e rollback

## Antes de qualquer deploy em produção
- [ ] Autorização explícita registrada (quem, quando e o quê).
- [ ] Mudança validada em staging, com o smoke test aprovado.
- [ ] Backup de produção com **menos de 24 h** e cópia externa confirmada.
- [ ] Migrações novas revisadas.
  - Destrutivas (DROP, troca de tipo) exigem plano expand/contract e janela de manutenção.
  - Antes de cada migração, anote `alembic current`.

## Deploy
1. Rode o workflow **Deploy** (ambiente `producao`). Ele publica as imagens `:<sha>`.
2. No Coolify, atualize `VIRTUS_API_IMAGE`, `VIRTUS_WEB_IMAGE` e `VIRTUS_BACKUP_IMAGE` para a nova tag.
3. Acione o deploy, pelo Coolify ou pela opção do workflow.
   - O `migrate` roda uma vez antes de `api` e `worker`.
   - Se a migração falhar, `api` e `worker` não sobem com a versão nova.
4. `scripts/smoke.sh https://<domínio>` deve terminar com **SMOKE TEST APROVADO**.
5. Acompanhe por 30 minutos: `GET /api/v1/admin/operacao` (fila, dead letters, fontes, alertas, p95) e os logs.

## Rollback da aplicação, sem mudança de esquema
- Volte as três variáveis de imagem para a tag anterior e refaça o deploy.
- Imagens imutáveis por SHA tornam o rollback exato.

## Rollback com migração aplicada
1. **Preferência:** a migração nova é compatível com a versão anterior (expand/contract). Faça apenas o rollback da aplicação.
2. **Se for incompatível**, escolha uma das opções:
   - `alembic downgrade <revisão anterior>`, só se a função `downgrade` daquela migração não descartar dados novos. Revise antes: várias fazem DROP.
   - **Restaurar o backup** anterior ao deploy, seguindo `backup-e-restauracao.md`. Isso **perde** os dados gravados depois do backup; exige decisão do responsável e comunicação aos usuários.
3. Registre o incidente (`incidentes.md`).

## Nunca fazer
- `docker compose down -v` ou apagar volumes em produção.
- `git push --force`, ou deploy sem backup recente.
- Usar a tag `latest`.
- Rodar a migração em cada réplica.
