"use client";

import { Send } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Select } from "@/components/ui/select";
import { Campo, TextField } from "@/components/ui/text-field";
import { Textarea } from "@/components/ui/textarea";
import { errosPorCampo, problemaDe } from "@/lib/api";
import { ROTAS } from "@/lib/auth";
import { MAX_CARACTERES_CNPJ } from "@/lib/cnpj";
import { useSolicitarAcesso } from "@/lib/conta";
import { TIPOS_ORGANIZACAO, validarSolicitacao, type BrutosSolicitacao } from "@/lib/regras-saas";

const VAZIO: BrutosSolicitacao = {
  instituicao: "",
  tipo: "",
  cnpj: "",
  municipio_ibge: "",
  contato_nome: "",
  contato_email: "",
  mensagem: "",
  consentimento: false,
};

const ORDEM: (keyof BrutosSolicitacao)[] = [
  "instituicao",
  "tipo",
  "cnpj",
  "municipio_ibge",
  "contato_nome",
  "contato_email",
  "mensagem",
  "consentimento",
];

/**
 * Solicitação de acesso institucional (POST /api/v1/onboarding/solicitacoes, sem login):
 * CNPJ validado no cliente com a mesma regra do servidor, consentimento obrigatório para o uso
 * dos dados de contato, 202 com a mensagem do servidor e 429 (limite por IP) explicado.
 * Os dados digitados ficam só na memória desta página.
 */
export function FormularioSolicitacao() {
  const solicitar = useSolicitarAcesso();
  const [dados, setDados] = useState<BrutosSolicitacao>(VAZIO);
  const [erros, setErros] = useState<Partial<Record<keyof BrutosSolicitacao, string>>>({});
  const problema = solicitar.isError ? problemaDe(solicitar.error) : null;
  const errosServidor = problema ? errosPorCampo(problema) : {};
  const erro = (campo: keyof BrutosSolicitacao) => erros[campo] ?? errosServidor[campo];

  function alterar<K extends keyof BrutosSolicitacao>(campo: K, valor: BrutosSolicitacao[K]) {
    setDados((atual) => ({ ...atual, [campo]: valor }));
    if (erros[campo]) setErros((atual) => ({ ...atual, [campo]: undefined }));
    if (solicitar.isError && errosServidor[campo]) solicitar.reset();
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarSolicitacao(dados);
    setErros(resultado.erros);
    if (!resultado.dados) {
      const primeiro = ORDEM.find((c) => resultado.erros[c]);
      if (primeiro) document.getElementById(`solicitacao-${primeiro}`)?.focus();
      return;
    }
    solicitar.mutate(resultado.dados, { onSuccess: () => setDados(VAZIO) });
  }

  if (solicitar.isSuccess) {
    return (
      <div className="space-y-6">
        <Alert variant="sucesso" titulo="Solicitação recebida">
          {solicitar.data.mensagem ?? "Solicitação recebida."}
        </Alert>
        <Link href={ROTAS.entrar} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
          Voltar para a página de entrada
        </Link>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={enviar} className="space-y-5">
      <TextField
        id="solicitacao-instituicao"
        rotulo="Nome da instituição"
        autoComplete="organization"
        maxLength={200}
        value={dados.instituicao}
        erro={erro("instituicao")}
        onChange={(e) => alterar("instituicao", e.target.value)}
      />
      <Campo id="solicitacao-tipo" rotulo="Tipo de instituição" erro={erro("tipo")}>
        {(controle) => (
          <Select {...controle} value={dados.tipo} onChange={(e) => alterar("tipo", e.target.value)}>
            <option value="">Escolha o tipo</option>
            {TIPOS_ORGANIZACAO.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.rotulo}
              </option>
            ))}
          </Select>
        )}
      </Campo>
      <TextField
        id="solicitacao-cnpj"
        rotulo="CNPJ da instituição"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={MAX_CARACTERES_CNPJ}
        placeholder="00.000.000/0000-00"
        value={dados.cnpj}
        erro={erro("cnpj")}
        descricao="Numérico ou alfanumérico (ex.: 12.ABC.345/01DE-35), com ou sem pontuação; os dígitos verificadores são conferidos."
        onChange={(e) => alterar("cnpj", e.target.value.toUpperCase())}
      />
      <TextField
        id="solicitacao-municipio_ibge"
        rotulo="Código IBGE do município (opcional)"
        inputMode="numeric"
        maxLength={7}
        value={dados.municipio_ibge}
        erro={erro("municipio_ibge")}
        descricao="7 dígitos (ex.: 5213400 para Moiporá-GO)."
        onChange={(e) => alterar("municipio_ibge", e.target.value)}
      />
      <TextField
        id="solicitacao-contato_nome"
        rotulo="Nome de quem solicita"
        autoComplete="name"
        maxLength={120}
        value={dados.contato_nome}
        erro={erro("contato_nome")}
        onChange={(e) => alterar("contato_nome", e.target.value)}
      />
      <TextField
        id="solicitacao-contato_email"
        rotulo="E-mail institucional para retorno"
        type="email"
        autoComplete="email"
        maxLength={254}
        value={dados.contato_email}
        erro={erro("contato_email")}
        onChange={(e) => alterar("contato_email", e.target.value)}
      />
      <Campo
        id="solicitacao-mensagem"
        rotulo="Mensagem (opcional)"
        erro={erro("mensagem")}
        descricao={`Até 2000 caracteres. Não inclua dados pessoais de terceiros. ${dados.mensagem.trim().length}/2000`}
      >
        {(controle) => (
          <Textarea
            {...controle}
            rows={3}
            maxLength={2000}
            value={dados.mensagem}
            onChange={(e) => alterar("mensagem", e.target.value)}
          />
        )}
      </Campo>
      <div className="space-y-1">
        <label className="flex items-start gap-3 text-sm leading-6">
          <input
            id="solicitacao-consentimento"
            type="checkbox"
            className="mt-1 size-4 shrink-0 accent-[var(--primary)]"
            checked={dados.consentimento}
            aria-invalid={erro("consentimento") ? true : undefined}
            aria-describedby={erro("consentimento") ? "solicitacao-consentimento-erro" : undefined}
            onChange={(e) => alterar("consentimento", e.target.checked)}
          />
          <span>
            Autorizo o uso do nome e do e-mail informados somente para o retorno sobre esta solicitação.
          </span>
        </label>
        <FieldError id="solicitacao-consentimento-erro">{erro("consentimento")}</FieldError>
      </div>
      <AlertaProblema problema={problema && Object.keys(errosServidor).length === 0 ? problema : null} />
      <Button type="submit" size="lg" className="w-full" carregando={solicitar.isPending}>
        {solicitar.isPending ? null : <Send aria-hidden="true" />}
        {solicitar.isPending ? "Enviando…" : "Enviar solicitação"}
      </Button>
      <p className="text-sm leading-6 text-muted-foreground">
        Já tem acesso?{" "}
        <Link href={ROTAS.entrar} className="font-medium text-primary underline-offset-4 hover:underline">
          Entrar
        </Link>
      </p>
    </form>
  );
}
