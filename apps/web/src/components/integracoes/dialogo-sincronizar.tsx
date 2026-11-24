"use client";

import { useState, type FormEvent } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { Button } from "@/components/ui/button";
import { Dialogo, FOCO_INICIAL } from "@/components/ui/dialogo";
import { TextField } from "@/components/ui/text-field";
import { problemaDe } from "@/lib/api";
import {
  FONTE_CGU,
  useSincronizar,
  type Integracao,
  type Sincronizacao,
} from "@/lib/consultas";
import { anoAtual, anoValido, ANO_MAXIMO_API, ANO_MINIMO_API } from "@/lib/exercicio";

/**
 * Confirmação antes de solicitar a sincronização (POST .../sincronizar, admin da plataforma,
 * com CSRF). A fonte CGU exige o ano das emendas; o IBGE é enviado com corpo vazio.
 */
export function DialogoSincronizar({
  integracao,
  aoFechar,
  aoConcluir,
}: {
  integracao: Integracao | null;
  aoFechar: () => void;
  aoConcluir: (resultado: Sincronizacao, integracao: Integracao) => void;
}) {
  return (
    <Dialogo
      aberto={integracao !== null}
      aoFechar={aoFechar}
      titulo="Confirmar sincronização"
      descricao={integracao ? `${integracao.nome} — ${integracao.orgao}` : undefined}
    >
      {integracao ? (
        <Formulario integracao={integracao} aoFechar={aoFechar} aoConcluir={aoConcluir} />
      ) : null}
    </Dialogo>
  );
}

function Formulario({
  integracao,
  aoFechar,
  aoConcluir,
}: {
  integracao: Integracao;
  aoFechar: () => void;
  aoConcluir: (resultado: Sincronizacao, integracao: Integracao) => void;
}) {
  const sincronizar = useSincronizar();
  const exigeAno = integracao.codigo === FONTE_CGU;
  const [ano, setAno] = useState(() => String(anoAtual()));
  const [erroAno, setErroAno] = useState<string | undefined>();

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    let anoEnviado: number | undefined;
    if (exigeAno) {
      const valido = anoValido(ano.trim());
      if (valido === null) {
        setErroAno(`Informe um ano entre ${ANO_MINIMO_API} e ${ANO_MAXIMO_API}.`);
        return;
      }
      anoEnviado = valido;
    }
    sincronizar.mutate(
      { codigo: integracao.codigo, ano: anoEnviado },
      { onSuccess: (resultado) => aoConcluir(resultado, integracao) },
    );
  }

  return (
    <form noValidate onSubmit={enviar} className="space-y-4 p-5">
      <p className="text-sm leading-6 text-muted-foreground">
        Será solicitada uma sincronização desta fonte. A coleta roda em segundo plano, respeita os
        limites da fonte oficial e aparece no histórico de execuções. Pedidos repetidos enquanto
        houver uma sincronização em andamento não geram nova execução.
      </p>
      {exigeAno ? (
        <TextField
          id="sincronizar-ano"
          rotulo="Ano das emendas"
          inputMode="numeric"
          maxLength={4}
          value={ano}
          {...FOCO_INICIAL}
          erro={erroAno}
          descricao="A sincronização de emendas da CGU é feita por exercício."
          onChange={(e) => {
            setAno(e.target.value);
            setErroAno(undefined);
          }}
        />
      ) : null}
      <AlertaProblema problema={sincronizar.isError ? problemaDe(sincronizar.error) : null} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button
          type="submit"
          carregando={sincronizar.isPending}
          {...(exigeAno ? {} : FOCO_INICIAL)}
        >
          {sincronizar.isPending ? "Solicitando…" : "Confirmar sincronização"}
        </Button>
      </div>
    </form>
  );
}
