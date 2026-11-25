"use client";

import { ExternalLink, ImageUp, Save } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { CarregandoBloco, EstadoErro } from "@/components/dados/estados";
import { Secao } from "@/components/shell/cabecalho-pagina";
import { podeAdministrarOrganizacao, useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Campo, TextField } from "@/components/ui/text-field";
import { problemaDe } from "@/lib/api";
import { urlLogoOrganizacao, urlPortal, useEnviarLogo, useMarca, useSalvarMarca, type Marca } from "@/lib/conta";
import { formatarBytes, formatarInstante } from "@/lib/formatacao";
import { avaliarCor, COR_HEX, COR_PADRAO_MARCA, formatarRazao, validarLogo, validarMarca } from "@/lib/regras-saas";


function Dado({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{termo}</dt>
      <dd className="mt-1.5 break-words text-sm">{children}</dd>
    </div>
  );
}

export function AmostraCor({ cor }: { cor: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-4 shrink-0 rounded-sm border border-input align-middle"
      style={{ backgroundColor: cor }}
    />
  );
}

/**
 * Marca usada no portal público: nome de exibição, cor primária (com prévia e aviso de contraste
 * com texto branco) e logo PNG/JPEG até 256 KB (corpo binário, PUT). Alterar exige
 * `organizacao.administrar`; os demais membros consultam.
 */
export function AbaMarca() {
  const sessao = useSessaoAtiva();
  const admin = podeAdministrarOrganizacao(sessao);
  const marca = useMarca();
  const slug = sessao.organizacoes.find((o) => o.id === sessao.organizacao_ativa)?.slug ?? null;

  if (marca.isPending) return <CarregandoBloco rotulo="Carregando a marca…" />;
  if (marca.isError && !marca.data) {
    return <EstadoErro erro={marca.error} aoTentarNovamente={() => marca.refetch()} tentando={marca.isFetching} />;
  }
  const atual = marca.data;
  return (
    <div className="space-y-8">
      <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 xl:grid-cols-4">
        <Dado termo="Nome de exibição">
          {atual.nome_exibicao ?? <span className="text-muted-foreground">Não definido (o portal usa o nome cadastrado)</span>}
        </Dado>
        <Dado termo="Cor primária">
          {atual.cor_primaria ? (
            <span className="inline-flex items-center gap-2">
              <AmostraCor cor={atual.cor_primaria} />
              <code className="text-xs">{atual.cor_primaria}</code>
            </span>
          ) : (
            <span className="text-muted-foreground">Padrão do VirtusGov</span>
          )}
        </Dado>
        <Dado termo="Logo">
          {atual.tem_logo ? (
            <LogoAtual key={atual.atualizada_em ?? ""} versao={atual.atualizada_em} />
          ) : (
            <span className="text-muted-foreground">Não enviada</span>
          )}
        </Dado>
        <Dado termo="Atualizada em">
          {atual.atualizada_em ? (
            <time dateTime={atual.atualizada_em}>{formatarInstante(atual.atualizada_em)}</time>
          ) : (
            <span className="text-muted-foreground">Nunca alterada</span>
          )}
        </Dado>
      </dl>
      <EnderecoPortal slug={slug} />
      {admin ? (
        <>
          <Secao id="marca-editar" titulo="Nome e cor">
            <FormularioMarca marca={atual} />
          </Secao>
          <Secao id="marca-logo" titulo="Logo">
            <EnvioLogo />
          </Secao>
        </>
      ) : (
        <Alert variant="info" titulo="Somente o administrador da organização altera a marca" />
      )}
    </div>
  );
}

/**
 * Logo atual pela rota autenticada dos membros (GET /organizacao/marca/logo, mesma origem e
 * compatível com a CSP `img-src 'self'`): não depende do portal público estar no ar.
 */
function LogoAtual({ versao }: { versao: string | null }) {
  const [falhou, setFalhou] = useState(false);
  if (falhou) return <span className="text-muted-foreground">Enviada (não foi possível exibir a imagem)</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- imagem autenticada da API (mesma origem), sem otimização do Next
    <img
      src={urlLogoOrganizacao(versao)}
      alt="Logo atual da organização"
      className="max-h-16 max-w-[10rem] rounded-sm border bg-white object-contain p-1"
      onError={() => setFalhou(true)}
    />
  );
}

/** Endereço do portal público (`/portal/{slug}`, de OrganizacaoResumo.slug na sessão). */
function EnderecoPortal({ slug }: { slug: string | null }) {
  if (!slug) {
    return (
      <p className="text-sm leading-6 text-muted-foreground">
        A marca aparece no portal público da organização, junto das publicações aprovadas.
      </p>
    );
  }
  const caminho = urlPortal(slug);
  return (
    <div className="space-y-1.5 rounded-md border bg-surface px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Endereço do portal público</p>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <code className="break-all text-sm">{caminho}</code>
        <Link
          href={caminho}
          target="_blank"
          rel="noopener"
          className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
        >
          Abrir o portal público
          <ExternalLink className="size-3.5" aria-hidden="true" />
          <span className="sr-only">(abre em nova aba)</span>
        </Link>
      </p>
      <p className="text-xs leading-5 text-muted-foreground">
        A marca aparece no portal junto das publicações aprovadas. O portal pode ser encontrado por buscadores
        (Google) quando houver publicações no ar.
      </p>
    </div>
  );
}

function FormularioMarca({ marca }: { marca: Marca }) {
  const salvar = useSalvarMarca();
  const [nome, setNome] = useState(marca.nome_exibicao ?? "");
  const [cor, setCor] = useState(marca.cor_primaria ?? "");
  const [erros, setErros] = useState<{ nome?: string; cor?: string }>({});
  const corValida = COR_HEX.test(cor.trim()) ? cor.trim().toLowerCase() : null;
  const corPrevia = corValida ?? COR_PADRAO_MARCA;
  const avaliacao = avaliarCor(corPrevia);

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarMarca({ nome, cor });
    setErros(resultado.erros);
    if (!resultado.dados) {
      document.getElementById(resultado.erros.nome ? "marca-nome" : "marca-cor-texto")?.focus();
      return;
    }
    salvar.mutate(resultado.dados);
  }

  return (
    <form noValidate onSubmit={enviar} className="space-y-5 rounded-md border bg-surface p-4 sm:p-5">
      <TextField
        id="marca-nome"
        rotulo="Nome de exibição (opcional)"
        descricao="3 a 120 caracteres. Vazio: o portal usa o nome cadastrado da organização."
        maxLength={120}
        value={nome}
        erro={erros.nome}
        onChange={(e) => {
          setNome(e.target.value);
          if (erros.nome) setErros((a) => ({ ...a, nome: undefined }));
        }}
      />
      <div className="space-y-2">
        <Label htmlFor="marca-cor-texto">Cor primária (opcional)</Label>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="color"
            aria-label="Seletor visual da cor primária"
            value={corPrevia}
            onChange={(e) => {
              setCor(e.target.value);
              if (erros.cor) setErros((a) => ({ ...a, cor: undefined }));
            }}
            className="h-10 w-14 cursor-pointer rounded-md border border-input bg-surface p-1"
          />
          <Input
            id="marca-cor-texto"
            className="max-w-[10rem] font-mono"
            placeholder="#087E8B"
            maxLength={7}
            value={cor}
            aria-invalid={erros.cor ? true : undefined}
            aria-describedby={erros.cor ? "marca-cor-descricao marca-cor-erro" : "marca-cor-descricao"}
            onChange={(e) => {
              setCor(e.target.value);
              if (erros.cor) setErros((a) => ({ ...a, cor: undefined }));
            }}
          />
          {cor ? (
            <Button variant="ghost" size="sm" onClick={() => setCor("")}>
              Usar a cor padrão
            </Button>
          ) : null}
        </div>
        <p id="marca-cor-descricao" className="text-xs leading-5 text-muted-foreground">
          Formato #RRGGBB. Vazio: cor padrão do VirtusGov.
        </p>
        <FieldError id="marca-cor-erro">{erros.cor}</FieldError>
      </div>

      {avaliacao ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">Prévia do cabeçalho do portal</p>
          <div
            className="rounded-md px-4 py-5"
            style={{ backgroundColor: corPrevia, color: avaliacao.textoLegivel }}
          >
            <p className="text-xs font-semibold uppercase tracking-[0.12em]">Portal público</p>
            <p className="text-lg font-semibold">{nome.trim() || "Nome da organização"}</p>
          </div>
          {avaliacao.brancoAA ? (
            <p className="text-sm text-muted-foreground" role="status">
              Contraste com texto branco: {formatarRazao(avaliacao.contrasteBranco)} — atende o nível AA para texto
              normal (mínimo 4,5:1).
            </p>
          ) : (
            <Alert variant="aviso" titulo="Esta cor não tem contraste suficiente com texto branco">
              Contraste com texto branco: {formatarRazao(avaliacao.contrasteBranco)} (mínimo 4,5:1 para texto normal
              {avaliacao.brancoAAGrande ? "; atende só texto grande" : ""}). Para continuar legível, o portal mostra o
              texto em preto sobre esta cor; prefira uma cor mais escura se quiser texto branco.
            </Alert>
          )}
        </div>
      ) : null}

      <AlertaProblema problema={salvar.isError ? problemaDe(salvar.error) : null} />
      {salvar.isSuccess ? <Alert variant="sucesso" titulo="Marca salva" /> : null}
      <Button type="submit" carregando={salvar.isPending}>
        {salvar.isPending ? null : <Save aria-hidden="true" />}
        {salvar.isPending ? "Salvando…" : "Salvar nome e cor"}
      </Button>
    </form>
  );
}

function EnvioLogo() {
  const enviar = useEnviarLogo();
  const idArquivo = useId();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<string | null>(null);
  const [erro, setErro] = useState<string | undefined>();
  const [progresso, setProgresso] = useState(0);
  const previaAtual = useRef<string | null>(null);

  // a URL blob: da prévia é liberada ao trocar de arquivo e ao sair da página
  function trocarPrevia(url: string | null) {
    if (previaAtual.current) URL.revokeObjectURL(previaAtual.current);
    previaAtual.current = url;
    setPrevia(url);
  }
  useEffect(
    () => () => {
      if (previaAtual.current) URL.revokeObjectURL(previaAtual.current);
    },
    [],
  );

  async function escolher(evento: ChangeEvent<HTMLInputElement>) {
    const escolhido = evento.target.files?.[0] ?? null;
    enviar.reset();
    setProgresso(0);
    if (!escolhido) {
      setArquivo(null);
      trocarPrevia(null);
      return;
    }
    const inicio = new Uint8Array(await escolhido.slice(0, 8).arrayBuffer());
    const problema = validarLogo(escolhido, inicio);
    setErro(problema);
    setArquivo(problema ? null : escolhido);
    trocarPrevia(problema ? null : URL.createObjectURL(escolhido));
  }

  function confirmar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const problema = validarLogo(arquivo);
    if (problema || !arquivo) {
      setErro(problema ?? "Escolha o arquivo da logo.");
      return;
    }
    enviar.mutate({ arquivo, aoProgresso: setProgresso });
  }

  return (
    <form noValidate onSubmit={confirmar} className="space-y-4 rounded-md border bg-surface p-4 sm:p-5">
      <Campo
        id={idArquivo}
        rotulo="Arquivo da logo"
        erro={erro}
        descricao="PNG ou JPEG, até 256 KB. O tipo é conferido pelo conteúdo do arquivo (não só pela extensão)."
      >
        {(controle) => (
          <input
            {...controle}
            type="file"
            accept="image/png,image/jpeg"
            disabled={enviar.isPending}
            onChange={escolher}
            className="block w-full min-w-0 max-w-xl text-sm text-foreground file:mr-3 file:h-9 file:cursor-pointer file:rounded-md file:border file:border-input file:bg-surface file:px-3 file:text-sm file:font-medium file:text-foreground hover:file:bg-surface-muted disabled:opacity-60"
          />
        )}
      </Campo>
      {arquivo && previa ? (
        <div className="flex flex-wrap items-center gap-4">
          {/* prévia local (blob:, permitido pela CSP img-src) antes do envio */}
          {/* eslint-disable-next-line @next/next/no-img-element -- prévia de arquivo local, sem otimização */}
          <img
            src={previa}
            alt={`Prévia da logo escolhida (${arquivo.name})`}
            className="max-h-20 max-w-[12rem] rounded-sm border bg-white object-contain p-1"
          />
          <p className="text-sm text-muted-foreground">
            {arquivo.name} · {formatarBytes(arquivo.size)}
          </p>
        </div>
      ) : null}
      {enviar.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          Enviando… {Math.round(progresso * 100)}%
        </p>
      ) : null}
      <AlertaProblema problema={enviar.isError ? problemaDe(enviar.error) : null} />
      {enviar.isSuccess ? (
        <Alert variant="sucesso" titulo="Logo enviada">
          A nova logo já é usada no portal público.
        </Alert>
      ) : null}
      <Button type="submit" variant="secondary" carregando={enviar.isPending}>
        {enviar.isPending ? null : <ImageUp aria-hidden="true" />}
        {enviar.isPending ? "Enviando…" : "Enviar logo"}
      </Button>
    </form>
  );
}
