"use client";

import {
  Building2,
  CircleCheck,
  CircleDashed,
  CircleX,
  FileSearch,
  LoaderCircle,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { BaixarArquivo } from "@/components/dados/baixar-arquivo";
import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { ValorMonetario } from "@/components/dados/valor";
import { StatusFonte } from "@/components/integracoes/rotulos";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LinkExterno } from "@/components/ui/link-externo";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { Campo } from "@/components/ui/text-field";
import { problemaDe } from "@/lib/api";
import { MAX_CARACTERES_CNPJ, validarCnpj } from "@/lib/cnpj";
import {
  FONTE_CGU,
  rotuloAutenticacao,
  rotuloStatusExecucao,
  useIntegracoes,
  useVisaoGeral,
  type Integracao,
} from "@/lib/consultas";
import { PARAMETRO_ANO } from "@/lib/exercicio";
import { formatarCnpj, formatarData, formatarInstante, NAO_INFORMADO } from "@/lib/formatacao";
import {
  descreverSituacaoSancao,
  urlComprovanteCsv,
  useComprovanteSancoes,
  useSolicitarConsultaSancoes,
  type ComprovanteSancoes,
  type ConsultaSancoes,
  type Sancao,
} from "@/lib/sancoes";

const coluna = criarColunas<Sancao>();

function Texto({ valor }: { valor: string | null }) {
  return valor ? <>{valor}</> : <span className="text-muted-foreground">{NAO_INFORMADO}</span>;
}

const COLUNAS: ColunasTabela<Sancao> = [
  coluna.accessor("cadastro", {
    header: "Cadastro",
    meta: { cabecalhoDaLinha: true, classe: "min-w-28" },
    cell: (info) => {
      const s = info.row.original;
      return (
        <span className="block">
          <span className="font-medium">{s.cadastro}</span>
          <span className="block text-xs text-muted-foreground">{s.tipo ?? "Tipo não informado"}</span>
        </span>
      );
    },
  }),
  coluna.accessor("situacao", {
    header: "Situação",
    meta: { classe: "min-w-36" },
    cell: (info) => {
      const { rotulo, variante } = descreverSituacaoSancao(info.getValue());
      const Icone = variante === "erro" ? ShieldAlert : variante === "aviso" ? TriangleAlert : CircleDashed;
      return (
        <Badge variant={variante}>
          <Icone aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    },
  }),
  coluna.accessor("inicio", {
    header: "Vigência",
    meta: { classe: "min-w-36" },
    cell: (info) => {
      const s = info.row.original;
      return (
        <span className="text-sm">
          {formatarData(s.inicio)} a {s.fim ? formatarData(s.fim) : "sem término informado"}
        </span>
      );
    },
  }),
  coluna.accessor("orgao_sancionador", {
    header: "Órgão sancionador",
    meta: { classe: "min-w-48" },
    cell: (info) => {
      const s = info.row.original;
      return (
        <span className="block">
          <Texto valor={s.orgao_sancionador} />
          <span className="block text-xs text-muted-foreground">{s.uf_orgao ?? "UF não informada"}</span>
        </span>
      );
    },
  }),
  coluna.accessor("fundamentacao", {
    header: "Fundamentação e processo",
    meta: { classe: "min-w-56" },
    cell: (info) => {
      const s = info.row.original;
      return (
        <span className="block text-sm">
          <Texto valor={s.fundamentacao} />
          <span className="block text-xs text-muted-foreground">
            Processo: {s.processo ?? NAO_INFORMADO}
          </span>
          {s.motivo ? <span className="block text-xs text-muted-foreground">Motivo: {s.motivo}</span> : null}
        </span>
      );
    },
  }),
  coluna.accessor("valor_multa", {
    header: "Multa",
    meta: { numerico: true },
    cell: (info) => <ValorMonetario valor={info.getValue()} />,
  }),
  coluna.accessor("link_publicacao", {
    header: "Publicação",
    meta: { classe: "min-w-32" },
    cell: (info) => {
      const link = info.getValue();
      return link && /^https:\/\//.test(link) ? (
        <LinkExterno href={link} className="text-xs">
          Publicação oficial
        </LinkExterno>
      ) : (
        <span className="text-xs text-muted-foreground">Link não informado</span>
      );
    },
  }),
];

/**
 * Sanções de fornecedores por CNPJ (GET /api/v1/fornecedores/{cnpj}/sancoes): comprovante de
 * consulta aos cadastros CEIS, CNEP e CEPIM com a última consulta, o status da fonte CGU e as
 * ressalvas. O CNPJ fica na URL (`?cnpj=`) e é validado no cliente com a regra do backend.
 */
export function ConsultaSancoes() {
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const chaveUrl = params.toString();
  const { cnpj, cnpjInvalido } = useMemo(() => {
    const bruto = new URLSearchParams(chaveUrl).get("cnpj");
    if (!bruto) return { cnpj: null, cnpjInvalido: false };
    const resultado = validarCnpj(bruto);
    return resultado.ok
      ? { cnpj: resultado.cnpj, cnpjInvalido: false }
      : { cnpj: null, cnpjInvalido: true };
  }, [chaveUrl]);
  const consulta = useComprovanteSancoes(cnpj);
  const integracoes = useIntegracoes();
  const visao = useVisaoGeral();
  const cgu = integracoes.data?.find((f) => f.codigo === FONTE_CGU);

  function aplicar(novo: string | null) {
    const consultaUrl = new URLSearchParams();
    if (novo) consultaUrl.set("cnpj", novo);
    const ano = new URLSearchParams(chaveUrl).get(PARAMETRO_ANO);
    if (ano) consultaUrl.set(PARAMETRO_ANO, ano);
    const texto = consultaUrl.toString();
    router.replace(texto ? `${caminho}?${texto}` : caminho, { scroll: false });
  }

  const comprovante = cnpj ? consulta.data : undefined;

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Fornecedores"
        titulo="Sanções de fornecedores por CNPJ"
        descricao={
          <>
            Comprovante de consulta aos cadastros CEIS, CNEP e CEPIM publicados pela CGU. A
            identificação é feita exclusivamente pelo CNPJ — nunca pelo nome.
          </>
        }
        acoes={
          comprovante ? (
            <BaixarArquivo
              href={urlComprovanteCsv(comprovante.cnpj)}
              nome="comprovante-sancoes.csv"
              aceitar="text/csv"
              rotulo="Baixar comprovante (CSV)"
            />
          ) : null
        }
      />

      <Alert variant="info" titulo="Como ler este comprovante">
        <ul className="list-disc space-y-1 pl-5">
          <li>Registros de empresas com nome parecido (homônimos) nunca são considerados: só o CNPJ consultado.</li>
          <li>
            “Nada a declarar” ou “nenhum registro encontrado” <strong>não é certidão negativa</strong> nem
            declaração de idoneidade.
          </li>
          <li>Confira na fonte oficial antes de qualquer decisão administrativa.</li>
        </ul>
      </Alert>

      {cnpjInvalido ? (
        <Alert variant="aviso" titulo="O CNPJ da URL foi ignorado">
          O valor informado não é um CNPJ válido (formato ou dígito verificador).
        </Alert>
      ) : null}

      <FormularioCnpj
        key={cnpj ?? ""}
        cnpj={cnpj}
        cnpjOrganizacao={visao.data?.organizacao?.cnpj ?? null}
        aoAplicar={aplicar}
      />

      {!cnpj ? (
        <EstadoVazio icone={FileSearch} titulo="Informe um CNPJ para ver o comprovante">
          <p>
            O comprovante mostra a última consulta registrada para o CNPJ, os cadastros
            consultados, eventuais sanções e as ressalvas de cobertura.
          </p>
        </EstadoVazio>
      ) : consulta.isPending ? (
        <div role="status" className="space-y-3">
          <span className="sr-only">Carregando o comprovante…</span>
          <CarregandoBloco />
          <CarregandoBloco />
        </div>
      ) : consulta.isError && !comprovante ? (
        <EstadoErro
          erro={consulta.error}
          aoTentarNovamente={() => consulta.refetch()}
          tentando={consulta.isFetching}
        />
      ) : comprovante ? (
        <Comprovante
          key={comprovante.cnpj}
          comprovante={comprovante}
          cgu={cgu}
          statusFonteIndisponivel={integracoes.isError}
          atualizando={consulta.isFetching}
          aoAtualizar={() => consulta.refetch()}
        />
      ) : null}
    </div>
  );
}

function FormularioCnpj({
  cnpj,
  cnpjOrganizacao,
  aoAplicar,
}: {
  cnpj: string | null;
  cnpjOrganizacao: string | null;
  aoAplicar: (cnpj: string | null) => void;
}) {
  const [valor, setValor] = useState(cnpj ? formatarCnpj(cnpj) : "");
  const [erro, setErro] = useState<string | undefined>();
  const campo = useRef<HTMLInputElement>(null);

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarCnpj(valor);
    if (!resultado.ok) {
      setErro(resultado.erro);
      campo.current?.focus();
      return;
    }
    setErro(undefined);
    aoAplicar(resultado.cnpj);
  }

  return (
    <form
      role="search"
      aria-label="Consultar sanções por CNPJ"
      noValidate
      onSubmit={enviar}
      className="space-y-4 rounded-md border bg-surface p-4 sm:p-5"
    >
      <Campo
        id="fornecedor-cnpj"
        rotulo="CNPJ do fornecedor"
        erro={erro}
        descricao="Numérico ou alfanumérico (ex.: 12.ABC.345/01DE-35): 12 letras ou números e 2 dígitos verificadores; pontos, barra e hífen são opcionais. O dígito verificador é conferido antes da consulta."
        className="max-w-md"
      >
        {(controle) => (
          <Input
            {...controle}
            ref={campo}
            name="cnpj"
            value={valor}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={MAX_CARACTERES_CNPJ}
            placeholder="00.000.000/0000-00"
            onChange={(e) => {
              setValor(e.target.value.toUpperCase());
              if (erro) setErro(undefined);
            }}
          />
        )}
      </Campo>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit">
          <Search aria-hidden="true" />
          Ver comprovante
        </Button>
        {cnpjOrganizacao ? (
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={cnpj === cnpjOrganizacao}
            onClick={() => aoAplicar(cnpjOrganizacao)}
          >
            <Building2 aria-hidden="true" />
            CNPJ da organização: {formatarCnpj(cnpjOrganizacao)}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function Item({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{termo}</dt>
      <dd className="mt-1.5 break-words text-sm">{children}</dd>
    </div>
  );
}

function StatusConsulta({ consulta }: { consulta: ConsultaSancoes | null }) {
  if (!consulta) {
    return (
      <Badge variant="neutro">
        <CircleDashed aria-hidden="true" />
        Nenhuma consulta realizada
      </Badge>
    );
  }
  const rotulo = rotuloStatusExecucao(consulta.status);
  if (consulta.status === "sucesso") {
    return (
      <Badge variant="sucesso">
        <CircleCheck aria-hidden="true" />
        {rotulo}
      </Badge>
    );
  }
  if (consulta.status === "em_execucao") {
    return (
      <Badge variant="info">
        <LoaderCircle aria-hidden="true" />
        {rotulo}
      </Badge>
    );
  }
  return (
    <Badge variant="erro">
      <CircleX aria-hidden="true" />
      {rotulo}
    </Badge>
  );
}

function Comprovante({
  comprovante,
  cgu,
  statusFonteIndisponivel,
  atualizando,
  aoAtualizar,
}: {
  comprovante: ComprovanteSancoes;
  cgu: Integracao | undefined;
  statusFonteIndisponivel: boolean;
  atualizando: boolean;
  aoAtualizar: () => void;
}) {
  const solicitar = useSolicitarConsultaSancoes();
  const { consulta } = comprovante;
  const problema = solicitar.isError ? problemaDe(solicitar.error) : null;

  return (
    <div className="space-y-6">
      <section aria-labelledby="comprovante-titulo" className="space-y-4 rounded-md border bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <h2 id="comprovante-titulo" className="text-base font-semibold leading-6">
              Comprovante de consulta — CNPJ{" "}
              <span className="tabular-nums">{formatarCnpj(comprovante.cnpj)}</span>
            </h2>
            <p className="text-sm text-muted-foreground">
              {comprovante.nome_registrado
                ? `Nome registrado na base: ${comprovante.nome_registrado} (apenas referência — o vínculo é pelo CNPJ).`
                : "Nenhum nome registrado na base para este CNPJ (o vínculo é sempre pelo CNPJ)."}
            </p>
          </div>
          <StatusConsulta consulta={consulta} />
        </div>

        <p className="rounded-md border border-l-[3px] border-l-primary bg-surface-muted/50 px-4 py-3 text-sm font-medium leading-6">
          <span className="sr-only">Resultado: </span>
          {comprovante.resultado}
        </p>

        <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 xl:grid-cols-4">
          <Item termo="Última consulta">
            {consulta ? (
              <>
                Iniciada em <time dateTime={consulta.iniciada_em}>{formatarInstante(consulta.iniciada_em)}</time>
              </>
            ) : (
              "Nenhuma consulta realizada"
            )}
          </Item>
          <Item termo="Concluída em">
            {consulta?.concluida_em ? (
              <time dateTime={consulta.concluida_em}>{formatarInstante(consulta.concluida_em)}</time>
            ) : (
              <span className="text-muted-foreground">{consulta ? "Não concluída" : NAO_INFORMADO}</span>
            )}
          </Item>
          <Item termo="Cadastros consultados">
            {comprovante.cadastros_consultados.length > 0
              ? comprovante.cadastros_consultados.join(", ")
              : "Nenhum (sem consulta realizada)"}
          </Item>
          <Item termo="Registros encontrados">
            {consulta?.status === "sucesso" ? comprovante.sancoes.length : "Indisponível sem consulta concluída"}
          </Item>
        </dl>
        {consulta?.erro ? (
          <Alert variant="erro" titulo="Erro na última consulta">
            {consulta.erro}
          </Alert>
        ) : null}

        <div className="space-y-3 border-t pt-4">
          <h3 className="text-sm font-semibold">Status da fonte</h3>
          {cgu ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="font-medium">{cgu.nome}</span>
              <StatusFonte status={cgu.status} />
              <span className="text-muted-foreground">Autenticação: {rotuloAutenticacao(cgu.autenticacao)}</span>
              <span className="text-muted-foreground">
                {cgu.ultima_sincronizacao_sucesso
                  ? `Última sincronização com sucesso: ${formatarInstante(cgu.ultima_sincronizacao_sucesso)}`
                  : "Nenhuma sincronização com sucesso"}
              </span>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {statusFonteIndisponivel
                ? "Não foi possível consultar agora o status da integração com a CGU."
                : "A fonte CGU não consta do catálogo de integrações."}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              carregando={solicitar.isPending}
              onClick={() => solicitar.mutate(comprovante.cnpj)}
            >
              {solicitar.isPending ? null : <Send aria-hidden="true" />}
              {solicitar.isPending ? "Solicitando…" : "Solicitar nova consulta"}
            </Button>
            <Button variant="ghost" size="sm" carregando={atualizando} onClick={aoAtualizar}>
              {atualizando ? null : <RefreshCw aria-hidden="true" />}
              Atualizar comprovante
            </Button>
          </div>
          {solicitar.isSuccess ? (
            <Alert variant={solicitar.data.enfileirado ? "sucesso" : "info"} titulo="Solicitação registrada">
              {solicitar.data.mensagem} O resultado aparece aqui depois que a consulta for processada.
            </Alert>
          ) : null}
          {problema && problema.codigo === "fonte_inativa" ? (
            <Alert variant="aviso" role="alert" titulo="Consulta indisponível no momento">
              {problema.detalhe} Enquanto a integração não for ativada, nenhuma sanção é consultada
              e o comprovante não afirma ausência de registros.
            </Alert>
          ) : (
            <AlertaProblema problema={problema} />
          )}
        </div>
      </section>

      {comprovante.sancoes.length > 0 ? (
        <section aria-labelledby="sancoes-titulo" className="space-y-3">
          <h2 id="sancoes-titulo" className="text-base font-semibold leading-6">
            Registros encontrados para o CNPJ
          </h2>
          <TabelaDados
            colunas={COLUNAS}
            dados={comprovante.sancoes}
            idDaLinha={(s) => `${s.cadastro}|${s.processo ?? ""}|${s.inicio ?? ""}|${s.tipo ?? ""}`}
            legenda={`Registros nos cadastros CEIS, CNEP e CEPIM vinculados ao CNPJ ${formatarCnpj(comprovante.cnpj)}. Situação calculada pela API no fuso de Brasília a partir da data de término informada pela fonte.`}
            rotuloRegiao="Tabela de sanções (role horizontalmente para ver todas as colunas)"
          />
        </section>
      ) : null}

      <section aria-labelledby="sancoes-ressalvas" className="space-y-2">
        <h2 id="sancoes-ressalvas" className="text-base font-semibold leading-6">
          Ressalvas
        </h2>
        <ul aria-label="Ressalvas do comprovante" className="list-disc space-y-1 pl-5 text-sm leading-6">
          {comprovante.ressalvas.map((ressalva) => (
            <li key={ressalva}>{ressalva}</li>
          ))}
        </ul>
      </section>

      <NotaFonte
        fonte={comprovante.fonte}
        atualizadoEm={consulta?.concluida_em ?? null}
        rotuloAtualizacao="Consulta concluída em"
        cobertura="cadastros CEIS, CNEP e CEPIM na data da consulta, somente pelo CNPJ"
        documentacao={cgu?.documentacao}
      />
    </div>
  );
}
