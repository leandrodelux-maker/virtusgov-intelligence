"use client";

import { Download, KeyRound, RefreshCw } from "lucide-react";
import { useId, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogoConfirmacao } from "@/components/ui/dialogo-confirmacao";
import { FieldError } from "@/components/ui/field-error";
import { PasswordField } from "@/components/ui/password-field";
import { problemaDe, type ProblemaApi } from "@/lib/api";
import { formatarInstante } from "@/lib/formatacao";
import {
  LIMITE_ALERTA_CODIGOS,
  QUANTIDADE_CODIGOS,
  situacaoCodigos,
  textoArquivoCodigos,
} from "@/lib/recuperacao-mfa";
import {
  useGerarCodigosRecuperacao,
  useStatusCodigosRecuperacao,
  type CodigosRecuperacao as Gerados,
} from "@/lib/seguranca-conta";

import { BotaoCopiar } from "./botao-copiar";
import { AlertaProblema } from "./estados";

const ID_SENHA = "codigos-senha-atual";
const ARQUIVO = "virtusgov-codigos-de-recuperacao.txt";

/**
 * Códigos de recuperação do MFA na tela de segurança da conta: quantos restam (alerta com
 * ≤ 2), geração de 10 novos (pede a senha atual e invalida os anteriores) e exibição ÚNICA dos
 * códigos gerados, com copiar e baixar .txt. `destaque` orienta a gerar logo após ativar o MFA.
 */
export function CodigosRecuperacao({ email, destaque = false }: { email: string; destaque?: boolean }) {
  const status = useStatusCodigosRecuperacao(true);
  const gerar = useGerarCodigosRecuperacao();
  const [aberto, setAberto] = useState(false);

  function abrir() {
    gerar.reset();
    setAberto(true);
  }

  let conteudo;
  if (gerar.data) {
    conteudo = <CodigosGerados gerados={gerar.data} email={email} aoConcluir={() => gerar.reset()} />;
  } else if (status.isPending) {
    conteudo = (
      <p role="status" className="text-sm text-muted-foreground">
        Carregando os códigos de recuperação…
      </p>
    );
  } else if (status.isError && !status.data) {
    conteudo = (
      <div className="space-y-3">
        <AlertaProblema problema={problemaDe(status.error)} />
        <Button variant="secondary" size="sm" carregando={status.isFetching} onClick={() => status.refetch()}>
          Tentar novamente
        </Button>
      </div>
    );
  } else {
    const { restantes, gerados_em: geradosEm } = status.data;
    const situacao = situacaoCodigos(restantes);
    conteudo = (
      <div className="space-y-4">
        {geradosEm ? (
          <p className="text-sm leading-6">
            <span className="font-semibold tabular-nums">
              {restantes} de {QUANTIDADE_CODIGOS}
            </span>{" "}
            {restantes === 1 ? "código disponível" : "códigos disponíveis"} · gerados em{" "}
            <time dateTime={geradosEm}>{formatarInstante(geradosEm)}</time> (horário de Brasília)
          </p>
        ) : null}
        {!geradosEm ? (
          <Alert variant={destaque ? "aviso" : "info"} titulo="Nenhum código de recuperação gerado">
            Gere agora os códigos e guarde-os em local seguro: eles permitem entrar se você perder o acesso ao
            aplicativo autenticador.
          </Alert>
        ) : situacao === "nenhum" ? (
          <Alert variant="aviso" titulo="Você está sem códigos de recuperação">
            Todos os códigos já foram usados. Gere novos para não depender só do aplicativo autenticador.
          </Alert>
        ) : situacao === "poucos" ? (
          <Alert variant="aviso" titulo="Restam poucos códigos de recuperação">
            Com {LIMITE_ALERTA_CODIGOS} ou menos códigos, gere uma nova lista (os códigos anteriores deixam de valer).
          </Alert>
        ) : null}
        <Button variant={geradosEm && situacao === "suficientes" ? "secondary" : "primary"} onClick={abrir}>
          {geradosEm ? <RefreshCw aria-hidden="true" /> : <KeyRound aria-hidden="true" />}
          {geradosEm ? "Gerar novos códigos…" : "Gerar códigos de recuperação…"}
        </Button>
      </div>
    );
  }

  return (
    <section aria-labelledby="codigos-recuperacao-titulo" className="space-y-4 border-t pt-6">
      <div className="space-y-1">
        <h2 id="codigos-recuperacao-titulo" className="text-base font-semibold">
          Códigos de recuperação
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          Cada código funciona uma única vez, no lugar do código do aplicativo, se você perder o celular.
        </p>
      </div>
      {conteudo}
      {aberto ? (
        <DialogoGerar
          temAnteriores={Boolean(status.data?.gerados_em)}
          gerar={gerar}
          aoFechar={() => setAberto(false)}
        />
      ) : null}
    </section>
  );
}

function DialogoGerar({
  temAnteriores,
  gerar,
  aoFechar,
}: {
  temAnteriores: boolean;
  gerar: ReturnType<typeof useGerarCodigosRecuperacao>;
  aoFechar: () => void;
}) {
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  const [problema, setProblema] = useState<ProblemaApi | null>(null);

  function confirmar() {
    setProblema(null);
    if (!senha) {
      setErro("Informe a sua senha atual.");
      document.getElementById(ID_SENHA)?.focus();
      return;
    }
    setErro(undefined);
    gerar.mutate(senha, {
      onSuccess: () => {
        setSenha("");
        aoFechar();
      },
      onError: (e) => {
        const p = problemaDe(e);
        if (p.codigo === "senha_atual_incorreta") {
          setErro(p.detalhe);
          setSenha("");
          document.getElementById(ID_SENHA)?.focus();
          return;
        }
        setProblema(p);
      },
    });
  }

  return (
    <DialogoConfirmacao
      aberto
      aoFechar={aoFechar}
      titulo={temAnteriores ? "Gerar novos códigos de recuperação" : "Gerar códigos de recuperação"}
      descricao="Por segurança, confirme a sua senha atual."
      rotuloConfirmar="Gerar códigos"
      rotuloCarregando="Gerando…"
      carregando={gerar.isPending}
      problema={problema}
      aoConfirmar={confirmar}
    >
      {temAnteriores ? (
        <Alert variant="aviso" titulo="Os códigos anteriores deixarão de valer">
          Todos os códigos gerados antes, usados ou não, são invalidados imediatamente.
        </Alert>
      ) : null}
      <PasswordField
        id={ID_SENHA}
        name="senha_atual"
        rotulo="Senha atual"
        autoComplete="current-password"
        value={senha}
        erro={erro}
        data-foco-inicial
        onChange={(e) => {
          setSenha(e.target.value);
          if (erro) setErro(undefined);
        }}
      />
    </DialogoConfirmacao>
  );
}

function CodigosGerados({ gerados, email, aoConcluir }: { gerados: Gerados; email: string; aoConcluir: () => void }) {
  // os códigos somem ao concluir e não podem ser vistos de novo: exige confirmação explícita
  const idGuardados = useId();
  const [guardados, setGuardados] = useState(false);
  const [erroGuardados, setErroGuardados] = useState<string | undefined>();

  function concluir() {
    if (!guardados) {
      setErroGuardados("Confirme que copiou ou baixou os códigos antes de concluir.");
      document.getElementById(idGuardados)?.focus();
      return;
    }
    aoConcluir();
  }

  const geradosEm = formatarInstante(gerados.gerados_em);

  function baixar() {
    const arquivo = new Blob([textoArquivoCodigos(gerados.codigos, email, geradosEm)], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(arquivo);
    const link = document.createElement("a");
    link.href = url;
    link.download = ARQUIVO;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  return (
    <div className="space-y-4">
      <Alert variant="aviso" titulo="Guarde estes códigos agora">
        Eles são exibidos uma única vez. Copie ou baixe o arquivo e guarde em local seguro, fora deste computador
        se possível. Os códigos anteriores já não valem.
      </Alert>
      <ol
        aria-label="Novos códigos de recuperação"
        className="grid grid-cols-1 gap-2 rounded-md border bg-surface-muted p-3 min-[360px]:grid-cols-2"
      >
        {gerados.codigos.map((codigo) => (
          <li key={codigo} className="select-all text-center font-mono text-sm tracking-wider tabular-nums">
            {codigo}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        Gerados em <time dateTime={gerados.gerados_em}>{geradosEm}</time> (horário de Brasília).
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <BotaoCopiar valor={gerados.codigos.join("\n")} rotulo="Copiar códigos" />
        <Button variant="secondary" size="sm" onClick={baixar}>
          <Download aria-hidden="true" />
          Baixar .txt
        </Button>
      </div>
      <div className="space-y-1">
        <label className="flex items-start gap-3 text-sm leading-6">
          <input
            id={idGuardados}
            type="checkbox"
            checked={guardados}
            aria-invalid={erroGuardados ? true : undefined}
            aria-describedby={erroGuardados ? `${idGuardados}-erro` : undefined}
            onChange={(e) => {
              setGuardados(e.target.checked);
              setErroGuardados(undefined);
            }}
            className="mt-1 size-4 shrink-0 accent-[var(--primary)]"
          />
          Copiei ou baixei os códigos e guardei em local seguro. Sei que eles não serão exibidos de novo.
        </label>
        <FieldError id={`${idGuardados}-erro`}>{erroGuardados}</FieldError>
      </div>
      <Button variant="secondary" size="sm" onClick={concluir}>
        Já guardei os códigos
      </Button>
    </div>
  );
}
