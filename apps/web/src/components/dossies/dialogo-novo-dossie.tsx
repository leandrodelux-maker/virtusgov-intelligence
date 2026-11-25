"use client";

import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { useAnoSelecionado } from "@/components/shell/seletor-exercicio";
import { Button } from "@/components/ui/button";
import { Dialogo, FOCO_INICIAL, RodapeDialogo } from "@/components/ui/dialogo";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Campo } from "@/components/ui/text-field";
import { errosPorCampo, problemaDe } from "@/lib/api";
import { MAX_CARACTERES_CNPJ, validarFormatoCnpj } from "@/lib/cnpj";
import {
  FONTE_CGU,
  rotuloStatusFonte,
  useIntegracoes,
  useVisaoGeral,
} from "@/lib/consultas";
import { useCriarDossie, useEmendasDoFavorecido } from "@/lib/dossies";
import { anoValido, opcoesDeExercicio } from "@/lib/exercicio";
import { formatarCnpj, formatarMoeda } from "@/lib/formatacao";

/** Novo dossiê (POST /api/v1/dossies), com vínculo opcional a uma emenda do favorecido. */
export function DialogoNovoDossie({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  return (
    <Dialogo
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Novo dossiê"
      descricao="O dossiê é privado da organização ativa. Título obrigatório; vínculos opcionais."
    >
      <Formulario aoFechar={aoFechar} />
    </Dialogo>
  );
}

type Campos = "titulo" | "cnpj_favorecido" | "ano" | "emenda_id";

function Formulario({ aoFechar }: { aoFechar: () => void }) {
  const router = useRouter();
  const criar = useCriarDossie();
  const visao = useVisaoGeral();
  const integracoes = useIntegracoes();
  const anoDaUrl = useAnoSelecionado();
  const formulario = useRef<HTMLFormElement>(null);

  const cnpjOrganizacao = visao.data?.organizacao?.cnpj ?? null;
  const [titulo, setTitulo] = useState("");
  // null = não editado: segue o CNPJ da organização ativa (GET /visao-geral) quando houver
  const [cnpjDigitado, setCnpjDigitado] = useState<string | null>(null);
  const [ano, setAno] = useState(anoDaUrl ? String(anoDaUrl) : "");
  const [emendaId, setEmendaId] = useState("");
  const [erros, setErros] = useState<Partial<Record<Campos, string>>>({});

  const cnpj = cnpjDigitado ?? (cnpjOrganizacao ? formatarCnpj(cnpjOrganizacao) : "");
  // numérico ou alfanumérico: formato do contrato (o DV fica a cargo da fonte e do servidor)
  const formatoCnpj = validarFormatoCnpj(cnpj);
  const cnpjNormalizado = formatoCnpj.ok ? formatoCnpj.cnpj : "";
  const cnpjCompleto = formatoCnpj.ok;
  const anoNumero = anoValido(ano);
  const emendas = useEmendasDoFavorecido(cnpjNormalizado, anoNumero, cnpjCompleto);
  const listaEmendas = emendas.data?.items ?? [];
  const cgu = integracoes.data?.find((f) => f.codigo === FONTE_CGU);

  const anos = opcoesDeExercicio();
  if (anoNumero !== null && !anos.includes(anoNumero)) anos.unshift(anoNumero);

  const apiErros = criar.isError ? errosPorCampo(problemaDe(criar.error)) : {};
  const erro = (campo: Campos) => erros[campo] ?? apiErros[campo];

  function limpar(campo: Campos) {
    if (erros[campo]) setErros((atuais) => ({ ...atuais, [campo]: undefined }));
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const novos: Partial<Record<Campos, string>> = {};
    const tituloLimpo = titulo.trim();
    if (tituloLimpo.length < 3) novos.titulo = "Informe um título com ao menos 3 caracteres.";
    else if (tituloLimpo.length > 200) novos.titulo = "Use no máximo 200 caracteres.";
    if (cnpj.trim() && !formatoCnpj.ok) novos.cnpj_favorecido = formatoCnpj.erro;
    if (ano && anoNumero === null) novos.ano = "Selecione um exercício válido.";
    setErros(novos);
    const primeiro = (["titulo", "cnpj_favorecido", "ano"] as const).find((c) => novos[c]);
    if (primeiro) {
      formulario.current?.querySelector<HTMLElement>(`[name="${primeiro}"]`)?.focus();
      return;
    }
    criar.mutate(
      {
        titulo: tituloLimpo,
        cnpj_favorecido: cnpjCompleto ? cnpjNormalizado : null,
        ano: anoNumero,
        emenda_id: emendaId || null,
      },
      {
        onSuccess: (dossie) => {
          aoFechar();
          router.push(`/dossies/${dossie.id}`);
        },
      },
    );
  }

  function escolherEmenda(id: string) {
    setEmendaId(id);
    const emenda = listaEmendas.find((e) => e.id === id);
    // o exercício da emenda preenche o campo quando ele ainda está vazio
    if (emenda && !ano) setAno(String(emenda.ano));
  }

  let ajudaEmenda: string;
  if (!cnpjCompleto) {
    ajudaEmenda = "Informe o CNPJ do favorecido para listar as emendas da base consolidada.";
  } else if (emendas.isFetching && !emendas.data) {
    ajudaEmenda = "Buscando emendas do favorecido…";
  } else if (emendas.isError) {
    ajudaEmenda = `Não foi possível listar as emendas: ${problemaDe(emendas.error).detalhe}`;
  } else if (listaEmendas.length === 0) {
    ajudaEmenda = `Nenhuma emenda na base consolidada para este CNPJ${anoNumero ? ` em ${anoNumero}` : ""}.${
      cgu && cgu.status !== "ativo"
        ? ` A integração ${cgu.nome}, origem das emendas, está “${rotuloStatusFonte(cgu.status)}”.`
        : ""
    } O dossiê pode ser criado sem vínculo.`;
  } else {
    ajudaEmenda = `${listaEmendas.length} ${listaEmendas.length === 1 ? "emenda encontrada" : "emendas encontradas"} para o favorecido (valores pagos segundo a CGU).`;
  }

  return (
    <form ref={formulario} noValidate onSubmit={enviar} className="space-y-4 p-5">
      <Campo id="novo-dossie-titulo" rotulo="Título" erro={erro("titulo")}>
        {(controle) => (
          <Input
            {...controle}
            {...FOCO_INICIAL}
            name="titulo"
            value={titulo}
            maxLength={200}
            autoComplete="off"
            required
            placeholder="Ex.: Custeio da atenção primária 2025"
            onChange={(e) => {
              setTitulo(e.target.value);
              limpar("titulo");
            }}
          />
        )}
      </Campo>

      <Campo
        id="novo-dossie-cnpj"
        rotulo="CNPJ do favorecido (opcional)"
        erro={erro("cnpj_favorecido")}
        descricao={
          cnpjOrganizacao
            ? `Preenchido com o CNPJ da organização ativa (${formatarCnpj(cnpjOrganizacao)}). Aceita numérico ou alfanumérico (ex.: 12.ABC.345/01DE-35).`
            : "A organização ativa não tem CNPJ cadastrado. Aceita numérico ou alfanumérico (ex.: 12.ABC.345/01DE-35)."
        }
      >
        {(controle) => (
          <Input
            {...controle}
            name="cnpj_favorecido"
            value={cnpj}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={MAX_CARACTERES_CNPJ}
            placeholder="00.000.000/0000-00"
            onChange={(e) => {
              setCnpjDigitado(e.target.value.toUpperCase());
              setEmendaId("");
              limpar("cnpj_favorecido");
            }}
          />
        )}
      </Campo>

      <Campo id="novo-dossie-ano" rotulo="Exercício (opcional)" erro={erro("ano")}>
        {(controle) => (
          <Select
            {...controle}
            name="ano"
            value={ano}
            onChange={(e) => {
              setAno(e.target.value);
              setEmendaId("");
              limpar("ano");
            }}
          >
            <option value="">Não informado</option>
            {anos.map((opcao) => (
              <option key={opcao} value={opcao}>
                {opcao}
              </option>
            ))}
          </Select>
        )}
      </Campo>

      <Campo
        id="novo-dossie-emenda"
        rotulo="Emenda vinculada (opcional)"
        erro={erro("emenda_id")}
        descricao={
          <span className="inline-flex items-start gap-1.5" aria-live="polite">
            {cnpjCompleto && emendas.isFetching ? (
              <LoaderCircle className="mt-0.5 size-3.5 shrink-0 animate-spin" aria-hidden="true" />
            ) : null}
            {ajudaEmenda}
          </span>
        }
      >
        {(controle) => (
          <Select
            {...controle}
            name="emenda_id"
            value={emendaId}
            disabled={!cnpjCompleto || listaEmendas.length === 0}
            onChange={(e) => escolherEmenda(e.target.value)}
          >
            <option value="">Sem vínculo com emenda</option>
            {listaEmendas.map((emenda) => (
              <option key={emenda.id} value={emenda.id}>
                {`${emenda.codigo} · ${emenda.ano}${emenda.autor ? ` · ${emenda.autor}` : ""} · pago (CGU): ${formatarMoeda(emenda.valores_cgu.pago)}`}
              </option>
            ))}
          </Select>
        )}
      </Campo>

      <AlertaProblema problema={criar.isError ? problemaDe(criar.error) : null} />
      <RodapeDialogo>
        <Button variant="secondary" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button type="submit" carregando={criar.isPending}>
          {criar.isPending ? "Criando…" : "Criar dossiê"}
        </Button>
      </RodapeDialogo>
    </form>
  );
}
