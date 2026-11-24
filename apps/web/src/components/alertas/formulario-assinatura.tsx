"use client";

import { BellPlus } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { GrupoRadio } from "@/components/ui/grupo-radio";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Campo } from "@/components/ui/text-field";
import { errosPorCampo, problemaDe, type ProblemaApi } from "@/lib/api";
import { useCriarAssinatura, type AssinaturaAlerta, type TipoEventoAlerta } from "@/lib/alertas";
import {
  DIAS_SEMANA,
  FREQUENCIAS,
  FUSO_PADRAO,
  FUSOS_BRASIL,
  ORDEM_CAMPOS_ASSINATURA,
  validarAssinatura,
  type BrutosAssinatura,
  type Canal,
  type CampoAssinatura,
  type ErrosAssinatura,
  type Escopo,
  type Frequencia,
} from "@/lib/assinaturas-alertas";
import { rotuloStatusFonte, type Integracao } from "@/lib/consultas";
import { cn } from "@/lib/utils";

export const CODIGO_CANAL_INDISPONIVEL = "canal_indisponivel";

const HORAS = Array.from({ length: 24 }, (_, h) => h);
const idCampo = (campo: CampoAssinatura) => `assinatura-${campo}`;

/** Grupo de caixas de seleção nativas (fieldset + legend). */
export function GrupoTipos({
  id,
  tipos,
  fontes,
  selecionados,
  aoAlternar,
  erro,
}: {
  id: string;
  tipos: TipoEventoAlerta[];
  fontes: Integracao[] | undefined;
  selecionados: string[];
  aoAlternar: (codigo: string, marcado: boolean) => void;
  erro?: string;
}) {
  const idErro = erro ? `${id}-erro` : undefined;
  return (
    <fieldset id={id} aria-describedby={idErro} className="min-w-0 space-y-2">
      <legend className="text-sm font-medium leading-none">Tipos de evento</legend>
      <div className="grid gap-2 pt-1 lg:grid-cols-2">
        {tipos.map((tipo) => {
          const fonte = fontes?.find((f) => f.codigo === tipo.fonte);
          const idOpcao = `${id}-${tipo.codigo.replace(/\W/g, "-")}`;
          const marcado = selecionados.includes(tipo.codigo);
          return (
            <div
              key={tipo.codigo}
              className={cn(
                "rounded-md border px-3 py-2.5",
                "has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring",
                marcado ? "border-primary bg-primary/5" : "border-input",
              )}
            >
              <label htmlFor={idOpcao} className="flex cursor-pointer items-start gap-3 text-sm font-medium leading-5">
                <input
                  id={idOpcao}
                  type="checkbox"
                  value={tipo.codigo}
                  checked={marcado}
                  onChange={(e) => aoAlternar(tipo.codigo, e.target.checked)}
                  aria-describedby={`${idOpcao}-fonte`}
                  className="mt-0.5 size-4 shrink-0 accent-[var(--primary)] focus-visible:outline-none"
                />
                <span className="min-w-0">{tipo.descricao}</span>
              </label>
              <p id={`${idOpcao}-fonte`} className="pl-7 pt-1 text-xs leading-5 text-muted-foreground">
                Fonte: {fonte?.nome ?? tipo.fonte}
                {fonte
                  ? ` — ${rotuloStatusFonte(fonte.status)}${fonte.status === "ativo" ? "" : " (nenhum evento é gerado enquanto a fonte não estiver ativa)"}`
                  : ""}
              </p>
            </div>
          );
        })}
      </div>
      <FieldError id={idErro}>{erro}</FieldError>
    </fieldset>
  );
}

function Opcao({
  id,
  nome,
  valor,
  marcado,
  desabilitado,
  aoMarcar,
  rotulo,
  descricao,
}: {
  id: string;
  nome: string;
  valor: string;
  marcado: boolean;
  desabilitado?: boolean;
  aoMarcar: () => void;
  rotulo: ReactNode;
  descricao?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-md border px-3 py-2.5",
        "has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring",
        marcado ? "border-primary bg-primary/5" : "border-input",
        // indisponível: borda tracejada e fundo atenuado, sem reduzir o contraste do texto
        desabilitado && "border-dashed bg-surface-muted/60",
      )}
    >
      <label
        htmlFor={id}
        className={cn("flex items-start gap-3 text-sm font-medium leading-5", !desabilitado && "cursor-pointer")}
      >
        <input
          id={id}
          type="radio"
          name={nome}
          value={valor}
          checked={marcado}
          disabled={desabilitado}
          onChange={aoMarcar}
          aria-describedby={descricao ? `${id}-descricao` : undefined}
          className="mt-0.5 size-4 shrink-0 accent-[var(--primary)] focus-visible:outline-none"
        />
        <span className="min-w-0">{rotulo}</span>
      </label>
      {descricao ? (
        <p id={`${id}-descricao`} className="pl-7 pt-1 text-xs leading-5 text-muted-foreground">
          {descricao}
        </p>
      ) : null}
    </div>
  );
}

function inicial(municipio: string | null): BrutosAssinatura {
  return {
    nome: "",
    tipos: [],
    escopo: "cobertura",
    municipio_ibge: municipio ?? "",
    sujeito: "",
    canal: "email",
    telefone: "",
    consentimento: false,
    frequencia: "",
    hora_envio: "8",
    dia_semana: "1",
    fuso: FUSO_PADRAO,
  };
}

/**
 * Nova assinatura (POST /api/v1/alertas/assinaturas) — OPT-IN: só recebe quem assina. O canal
 * WhatsApp só é aceito se a instalação o habilitar (422 `canal_indisponivel` com o motivo) e
 * exige consentimento explícito; o número nunca volta da API (só os 4 últimos dígitos).
 */
export function FormularioAssinatura({
  tipos,
  fontes,
  email,
  municipioOrganizacao,
  whatsappIndisponivel,
  aoCanalIndisponivel,
  aoCriar,
}: {
  tipos: TipoEventoAlerta[];
  fontes: Integracao[] | undefined;
  email: string;
  municipioOrganizacao: { codigo_ibge: string; nome: string; uf: string } | null;
  whatsappIndisponivel: string | null;
  aoCanalIndisponivel: (motivo: string) => void;
  aoCriar: (assinatura: AssinaturaAlerta) => void;
}) {
  const criar = useCriarAssinatura();
  const [valores, setValores] = useState<BrutosAssinatura>(() =>
    inicial(municipioOrganizacao?.codigo_ibge ?? null),
  );
  const [erros, setErros] = useState<ErrosAssinatura>({});
  const [problema, setProblema] = useState<ProblemaApi | null>(null);

  function alterar<K extends keyof BrutosAssinatura>(campo: K, valor: BrutosAssinatura[K]) {
    setValores((atuais) => ({ ...atuais, [campo]: valor }));
    if (campo in erros) setErros((atuais) => ({ ...atuais, [campo]: undefined }));
  }

  function focar(campo: CampoAssinatura) {
    const alvo =
      document.getElementById(idCampo(campo)) ??
      document.querySelector<HTMLElement>(`#${idCampo(campo)} input`);
    if (alvo instanceof HTMLFieldSetElement) alvo.querySelector<HTMLElement>("input:not([disabled])")?.focus();
    else alvo?.focus();
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setProblema(null);
    const resultado = validarAssinatura(valores);
    setErros(resultado.erros);
    const primeiro = ORDEM_CAMPOS_ASSINATURA.find((campo) => resultado.erros[campo]);
    if (primeiro || !resultado.dados) {
      if (primeiro) focar(primeiro);
      return;
    }
    criar.mutate(resultado.dados, {
      onSuccess: (assinatura) => aoCriar(assinatura),
      onError: (erro) => {
        const p = problemaDe(erro);
        if (p.codigo === CODIGO_CANAL_INDISPONIVEL) {
          aoCanalIndisponivel(p.detalhe);
          setValores((atuais) => ({ ...atuais, canal: "email", telefone: "", consentimento: false }));
          setProblema(p);
          return;
        }
        const deCampo = errosPorCampo(p);
        const mapeados: ErrosAssinatura = {};
        for (const campo of ORDEM_CAMPOS_ASSINATURA) {
          const mensagem = deCampo[campo === "consentimento" ? "consentimento_whatsapp" : campo];
          if (mensagem) mapeados[campo] = mensagem;
        }
        if (p.codigo === "municipio_invalido") mapeados.municipio_ibge = p.detalhe;
        setErros(mapeados);
        setProblema(p);
      },
    });
  }

  const semanal = valores.frequencia === "semanal";
  const resumo = valores.frequencia === "diaria" || semanal;

  return (
    <form noValidate onSubmit={enviar} className="space-y-5">
      <Campo id={idCampo("nome")} rotulo="Nome da assinatura" erro={erros.nome}>
        {(controle) => (
          <Input
            {...controle}
            name="nome"
            value={valores.nome}
            maxLength={120}
            autoComplete="off"
            placeholder="Ex.: Contratações do município"
            onChange={(e) => alterar("nome", e.target.value)}
          />
        )}
      </Campo>

      <GrupoTipos
        id={idCampo("tipos")}
        tipos={tipos}
        fontes={fontes}
        selecionados={valores.tipos}
        aoAlternar={(codigo, marcado) =>
          alterar(
            "tipos",
            marcado ? [...valores.tipos, codigo] : valores.tipos.filter((t) => t !== codigo),
          )
        }
        erro={erros.tipos}
      />

      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-medium leading-none">Escopo</legend>
        <div className="grid gap-2 pt-1 lg:grid-cols-3">
          {(
            [
              {
                valor: "cobertura",
                rotulo: "Cobertura da organização",
                descricao: "Municípios vinculados à organização e o município de referência.",
              },
              { valor: "municipio", rotulo: "Um município", descricao: "Eventos de um município (código IBGE)." },
              {
                valor: "sujeito",
                rotulo: "Um sujeito específico",
                descricao: "CNPJ (sanções), código da emenda, número do convênio ou controle PNCP.",
              },
            ] as { valor: Escopo; rotulo: string; descricao: string }[]
          ).map((opcao) => (
            <Opcao
              key={opcao.valor}
              id={`assinatura-escopo-${opcao.valor}`}
              nome="escopo"
              valor={opcao.valor}
              marcado={valores.escopo === opcao.valor}
              aoMarcar={() => alterar("escopo", opcao.valor)}
              rotulo={opcao.rotulo}
              descricao={opcao.descricao}
            />
          ))}
        </div>
      </fieldset>
      {valores.escopo === "municipio" ? (
        <Campo
          id={idCampo("municipio_ibge")}
          rotulo="Município (código IBGE)"
          erro={erros.municipio_ibge}
          descricao={
            municipioOrganizacao
              ? `Município da organização: ${municipioOrganizacao.nome} — ${municipioOrganizacao.uf} (${municipioOrganizacao.codigo_ibge}).`
              : undefined
          }
          className="max-w-xs"
        >
          {(controle) => (
            <Input
              {...controle}
              name="municipio_ibge"
              value={valores.municipio_ibge}
              inputMode="numeric"
              autoComplete="off"
              maxLength={7}
              onChange={(e) => alterar("municipio_ibge", e.target.value)}
            />
          )}
        </Campo>
      ) : null}
      {valores.escopo === "sujeito" ? (
        <Campo
          id={idCampo("sujeito")}
          rotulo="Código do sujeito"
          erro={erros.sujeito}
          descricao="Código exato como registrado na fonte. CNPJ (numérico ou alfanumérico) com máscara é convertido para 14 caracteres sem pontuação, em maiúsculas."
          className="max-w-md"
        >
          {(controle) => (
            <Input
              {...controle}
              name="sujeito"
              value={valores.sujeito}
              autoComplete="off"
              maxLength={40}
              onChange={(e) => alterar("sujeito", e.target.value)}
            />
          )}
        </Campo>
      ) : null}

      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-medium leading-none">Canal de entrega</legend>
        <div className="grid gap-2 pt-1 sm:grid-cols-2">
          <Opcao
            id="assinatura-canal-email"
            nome="canal"
            valor="email"
            marcado={valores.canal === "email"}
            aoMarcar={() => alterar("canal", "email" as Canal)}
            rotulo="E-mail"
            descricao={<>Para o e-mail da sua conta ({email}). Cada mensagem traz um link de descadastro.</>}
          />
          <Opcao
            id="assinatura-canal-whatsapp"
            nome="canal"
            valor="whatsapp"
            marcado={valores.canal === "whatsapp"}
            desabilitado={Boolean(whatsappIndisponivel)}
            aoMarcar={() => alterar("canal", "whatsapp" as Canal)}
            rotulo="WhatsApp"
            descricao={
              whatsappIndisponivel
                ? `Indisponível: ${whatsappIndisponivel}`
                : "Exige número e consentimento explícito. A disponibilidade é confirmada pelo servidor ao salvar."
            }
          />
        </div>
      </fieldset>
      {valores.canal === "whatsapp" ? (
        <div className="space-y-4 rounded-md border bg-surface-muted/40 p-4">
          <Campo
            id={idCampo("telefone")}
            rotulo="Número do WhatsApp"
            erro={erros.telefone}
            descricao="Com código do país e DDD (12 ou 13 dígitos). Depois de salvo, só os 4 últimos dígitos são exibidos."
            className="max-w-sm"
          >
            {(controle) => (
              <Input
                {...controle}
                name="telefone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={valores.telefone}
                maxLength={20}
                onChange={(e) => alterar("telefone", e.target.value)}
              />
            )}
          </Campo>
          <div className="space-y-1">
            <div className="flex items-start gap-3">
              <input
                id={idCampo("consentimento")}
                type="checkbox"
                name="consentimento"
                checked={valores.consentimento}
                onChange={(e) => alterar("consentimento", e.target.checked)}
                aria-invalid={erros.consentimento ? true : undefined}
                aria-describedby={erros.consentimento ? `${idCampo("consentimento")}-erro` : undefined}
                className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
              />
              <label htmlFor={idCampo("consentimento")} className="text-sm leading-5">
                Autorizo o envio de alertas por WhatsApp para este número e sei que posso cancelar a
                qualquer momento.
              </label>
            </div>
            <FieldError id={erros.consentimento ? `${idCampo("consentimento")}-erro` : undefined}>
              {erros.consentimento}
            </FieldError>
          </div>
        </div>
      ) : null}

      <GrupoRadio
        id={idCampo("frequencia")}
        nome="frequencia"
        legenda="Frequência"
        opcoes={FREQUENCIAS}
        valor={valores.frequencia}
        aoAlterar={(valor: Frequencia) => alterar("frequencia", valor)}
        erro={erros.frequencia}
        colunas={2}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        {resumo ? (
          <Campo id={idCampo("hora_envio")} rotulo="Hora local do envio" erro={erros.hora_envio}>
            {(controle) => (
              <Select
                {...controle}
                name="hora_envio"
                value={valores.hora_envio}
                onChange={(e) => alterar("hora_envio", e.target.value)}
              >
                {HORAS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, "0")}h
                  </option>
                ))}
              </Select>
            )}
          </Campo>
        ) : null}
        {semanal ? (
          <Campo id={idCampo("dia_semana")} rotulo="Dia da semana" erro={erros.dia_semana}>
            {(controle) => (
              <Select
                {...controle}
                name="dia_semana"
                value={valores.dia_semana}
                onChange={(e) => alterar("dia_semana", e.target.value)}
              >
                {DIAS_SEMANA.map((d) => (
                  <option key={d.valor} value={d.valor}>
                    {d.rotulo}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
        ) : null}
        <Campo
          id={idCampo("fuso")}
          rotulo="Fuso horário"
          erro={erros.fuso}
          className={resumo ? undefined : "sm:col-span-2"}
        >
          {(controle) => (
            <Select {...controle} name="fuso" value={valores.fuso} onChange={(e) => alterar("fuso", e.target.value)}>
              {FUSOS_BRASIL.map((f) => (
                <option key={f.valor} value={f.valor}>
                  {f.rotulo}
                </option>
              ))}
            </Select>
          )}
        </Campo>
      </div>

      {problema && problema.codigo === CODIGO_CANAL_INDISPONIVEL ? (
        <Alert variant="aviso" role="alert" titulo="Canal WhatsApp indisponível">
          {problema.detalhe} A assinatura não foi criada: escolha o e-mail e salve de novo.
        </Alert>
      ) : (
        <AlertaProblema problema={problema} />
      )}

      <Button type="submit" carregando={criar.isPending}>
        {criar.isPending ? null : <BellPlus aria-hidden="true" />}
        {criar.isPending ? "Salvando…" : "Assinar alertas"}
      </Button>
    </form>
  );
}
