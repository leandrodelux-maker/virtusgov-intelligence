"use client";

import { Bookmark, BookmarkPlus, ChevronDown, RefreshCw, Trash2 } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { podeGerenciarBuscas, useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialogo, FOCO_INICIAL } from "@/components/ui/dialogo";
import { TextField } from "@/components/ui/text-field";
import { problemaDe } from "@/lib/api";
import {
  MODULO_EMENDAS,
  useAtualizarBusca,
  useBuscasSalvas,
  useRemoverBusca,
  useSalvarBusca,
  type BuscaSalva,
} from "@/lib/consultas";
import {
  descreverFiltros,
  filtrosDeObjeto,
  filtrosIguais,
  filtrosParaParams,
  temFiltros,
  type FiltrosEmendas,
} from "@/lib/filtros-emendas";
import { formatarInstante } from "@/lib/formatacao";
import { cn } from "@/lib/utils";

function paraObjeto(filtros: FiltrosEmendas): Record<string, string> {
  return Object.fromEntries(filtrosParaParams(filtros));
}

/**
 * Buscas salvas do radar (GET/POST/PATCH/DELETE /api/v1/buscas-salvas, módulo "emendas"),
 * compartilhadas na organização ativa. Criar, atualizar e remover exigem a permissão
 * `buscas.gerenciar`; os filtros salvos são revalidados antes de aplicar.
 */
export function BuscasSalvas({
  filtros,
  aoAplicar,
}: {
  filtros: FiltrosEmendas;
  aoAplicar: (filtros: FiltrosEmendas) => void;
}) {
  const sessao = useSessaoAtiva();
  const temOrganizacao = Boolean(sessao.organizacao_ativa);
  const gerenciar = podeGerenciarBuscas(sessao);
  const buscas = useBuscasSalvas(MODULO_EMENDAS, temOrganizacao);
  const [aberta, setAberta] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const idPainel = useId();

  if (!temOrganizacao) return null;

  const lista = buscas.data ?? [];
  const contagem = buscas.isSuccess ? ` (${lista.length})` : "";

  return (
    <section aria-labelledby={`${idPainel}-titulo`} className="rounded-md border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <h2 id={`${idPainel}-titulo`} className="text-sm font-semibold">
          <button
            type="button"
            aria-expanded={aberta}
            aria-controls={idPainel}
            onClick={() => setAberta((v) => !v)}
            className="-mx-1 inline-flex items-center gap-2 rounded-sm px-1 py-1 hover:text-primary"
          >
            <Bookmark className="size-4 text-muted-foreground" aria-hidden="true" />
            Buscas salvas{contagem}
            <ChevronDown
              className={cn("size-4 text-muted-foreground transition-transform", aberta && "rotate-180")}
              aria-hidden="true"
            />
          </button>
        </h2>
        {gerenciar ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setSalvando(true)}
            aria-disabled={!temFiltros(filtros) || undefined}
            title={temFiltros(filtros) ? undefined : "Aplique ao menos um filtro para salvar a busca."}
          >
            <BookmarkPlus aria-hidden="true" />
            Salvar busca atual
          </Button>
        ) : null}
      </div>

      <div id={idPainel} hidden={!aberta} className="border-t px-4 py-3 sm:px-5">
        {buscas.isPending ? (
          <p role="status" className="text-sm text-muted-foreground">
            Carregando buscas salvas…
          </p>
        ) : buscas.isError ? (
          <AlertaProblema problema={problemaDe(buscas.error)} />
        ) : lista.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma busca salva nesta organização.
            {gerenciar ? " Aplique filtros e use “Salvar busca atual”." : ""}
          </p>
        ) : (
          <ul className="divide-y">
            {lista.map((busca) => (
              <ItemBusca
                key={busca.id}
                busca={busca}
                filtrosAtuais={filtros}
                gerenciar={gerenciar}
                aoAplicar={aoAplicar}
              />
            ))}
          </ul>
        )}
      </div>

      <DialogoSalvarBusca
        aberto={salvando}
        aoFechar={() => setSalvando(false)}
        filtros={filtros}
        aoSalvar={() => setAberta(true)}
      />
    </section>
  );
}

function ItemBusca({
  busca,
  filtrosAtuais,
  gerenciar,
  aoAplicar,
}: {
  busca: BuscaSalva;
  filtrosAtuais: FiltrosEmendas;
  gerenciar: boolean;
  aoAplicar: (filtros: FiltrosEmendas) => void;
}) {
  const remover = useRemoverBusca(MODULO_EMENDAS);
  const atualizar = useAtualizarBusca(MODULO_EMENDAS);
  const [confirmando, setConfirmando] = useState(false);
  const filtros = filtrosDeObjeto(busca.filtros);
  const descricao = descreverFiltros(filtros);
  const aplicada = filtrosIguais(filtros, filtrosAtuais);
  const erro = remover.error ?? atualizar.error;

  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-0.5">
        <p className="break-words text-sm font-medium">
          {busca.nome}
          {aplicada ? (
            <span className="ml-2 text-xs font-normal text-muted-foreground">(em uso)</span>
          ) : null}
        </p>
        <p className="text-xs leading-5 text-muted-foreground">
          {descricao.length > 0 ? descricao.join(" · ") : "Sem filtros"} · salva em{" "}
          {formatarInstante(busca.criada_em)}
        </p>
        {erro ? <AlertaProblema problema={problemaDe(erro)} className="mt-2" /> : null}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {confirmando ? (
          <>
            <Button
              size="sm"
              variant="secondary"
              className="border-danger text-danger"
              carregando={remover.isPending}
              onClick={() => remover.mutate(busca.id, { onSettled: () => setConfirmando(false) })}
            >
              Confirmar remoção
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmando(false)}>
              Cancelar
            </Button>
          </>
        ) : (
          <>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => aoAplicar(filtros)}
              aria-label={`Aplicar a busca ${busca.nome}`}
            >
              Aplicar
            </Button>
            {gerenciar ? (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  carregando={atualizar.isPending}
                  aria-disabled={aplicada || !temFiltros(filtrosAtuais) || undefined}
                  onClick={() => {
                    if (aplicada || !temFiltros(filtrosAtuais)) return;
                    atualizar.mutate({ id: busca.id, filtros: paraObjeto(filtrosAtuais) });
                  }}
                  aria-label={`Atualizar a busca ${busca.nome} com os filtros atuais`}
                  title="Substitui os filtros salvos pelos filtros aplicados agora"
                >
                  <RefreshCw aria-hidden="true" />
                  Atualizar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmando(true)}
                  aria-label={`Remover a busca ${busca.nome}`}
                >
                  <Trash2 aria-hidden="true" />
                  Remover
                </Button>
              </>
            ) : null}
          </>
        )}
      </div>
    </li>
  );
}

function DialogoSalvarBusca({
  aberto,
  aoFechar,
  filtros,
  aoSalvar,
}: {
  aberto: boolean;
  aoFechar: () => void;
  filtros: FiltrosEmendas;
  aoSalvar: () => void;
}) {
  return (
    <Dialogo
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Salvar busca atual"
      descricao="A busca fica disponível para os membros da organização."
    >
      <FormularioSalvar filtros={filtros} aoFechar={aoFechar} aoSalvar={aoSalvar} />
    </Dialogo>
  );
}

function FormularioSalvar({
  filtros,
  aoFechar,
  aoSalvar,
}: {
  filtros: FiltrosEmendas;
  aoFechar: () => void;
  aoSalvar: () => void;
}) {
  const salvar = useSalvarBusca(MODULO_EMENDAS);
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  const descricao = descreverFiltros(filtros);

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const limpo = nome.trim();
    if (!limpo) {
      setErro("Informe um nome para a busca.");
      return;
    }
    if (limpo.length > 120) {
      setErro("Use no máximo 120 caracteres.");
      return;
    }
    salvar.mutate(
      { nome: limpo, filtros: paraObjeto(filtros) },
      {
        onSuccess: () => {
          aoSalvar();
          aoFechar();
        },
      },
    );
  }

  if (!temFiltros(filtros)) {
    return (
      <div className="space-y-4 p-5">
        <Alert variant="info">Aplique ao menos um filtro antes de salvar a busca.</Alert>
        <Button variant="secondary" onClick={aoFechar}>
          Fechar
        </Button>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={enviar} className="space-y-4 p-5">
      <div className="rounded-md bg-surface-muted px-3 py-2 text-xs leading-5 text-muted-foreground">
        <p className="font-medium text-foreground">Filtros que serão salvos</p>
        <p>{descricao.join(" · ")}</p>
      </div>
      <TextField
        id="busca-nome"
        rotulo="Nome da busca"
        value={nome}
        maxLength={120}
        autoComplete="off"
        {...FOCO_INICIAL}
        erro={erro}
        onChange={(e) => {
          setNome(e.target.value);
          setErro(undefined);
        }}
      />
      <AlertaProblema problema={salvar.isError ? problemaDe(salvar.error) : null} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button type="submit" carregando={salvar.isPending}>
          {salvar.isPending ? "Salvando…" : "Salvar busca"}
        </Button>
      </div>
    </form>
  );
}
