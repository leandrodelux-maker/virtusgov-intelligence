"use client";

import { KeyRound, Lock, LockOpen, Search, ShieldCheck, ShieldOff, Users, X } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";

import { CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { SeloSituacao } from "@/components/configuracoes/rotulos";
import { useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogoConfirmacao } from "@/components/ui/dialogo-confirmacao";
import { Input } from "@/components/ui/input";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { Campo } from "@/components/ui/text-field";
import { problemaDe } from "@/lib/api";
import { formatarInstante, formatarInteiro } from "@/lib/formatacao";
import {
  PAGINA_USUARIOS,
  useRedefinirMfaUsuario,
  useStatusUsuario,
  useUsuariosPlataforma,
  type UsuarioPlataforma,
} from "@/lib/plataforma";
import { descreverStatusUsuario, validarBuscaUsuarios } from "@/lib/regras-saas";

type Acao = { tipo: "bloquear" | "reativar" | "mfa"; usuario: UsuarioPlataforma };

const coluna = criarColunas<UsuarioPlataforma>();

function colunas(idProprio: string, aoAgir: (acao: Acao) => void): ColunasTabela<UsuarioPlataforma> {
  return [
    coluna.accessor("email", {
      header: "Usuário",
      meta: { cabecalhoDaLinha: true, classe: "min-w-56" },
      cell: (info) => {
        const u = info.row.original;
        return (
          <span className="block">
            <span className="block break-all font-medium">{u.email}</span>
            <span className="block text-xs text-muted-foreground">
              {u.nome}
              {u.id === idProprio ? " · você" : ""}
            </span>
          </span>
        );
      },
    }),
    coluna.accessor("status", {
      header: "Situação",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => {
        const u = info.row.original;
        return (
          <span className="flex flex-wrap gap-1.5">
            <SeloSituacao descricao={descreverStatusUsuario(u.status)} />
            {u.admin_plataforma ? <Badge variant="info">Admin. da plataforma</Badge> : null}
          </span>
        );
      },
    }),
    coluna.accessor("mfa_ativo", {
      header: "Verificação em duas etapas",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) =>
        info.getValue() ? (
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-4 text-success" aria-hidden="true" />
            Ativa
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <ShieldOff className="size-4" aria-hidden="true" />
            Não configurada
          </span>
        ),
    }),
    coluna.accessor("organizacoes_ativas", {
      header: "Organizações ativas",
      meta: { numerico: true, classe: "whitespace-nowrap" },
      cell: (info) => formatarInteiro(info.getValue()),
    }),
    coluna.accessor("ultimo_acesso", {
      header: "Último acesso",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => {
        const valor = info.getValue();
        return valor ? (
          <time dateTime={valor}>{formatarInstante(valor)}</time>
        ) : (
          <span className="text-muted-foreground">Nunca entrou</span>
        );
      },
    }),
    coluna.display({
      id: "acoes",
      header: "Ações",
      meta: { classe: "min-w-56" },
      cell: (info) => {
        const u = info.row.original;
        if (u.id === idProprio) {
          return <span className="text-xs text-muted-foreground">Ações indisponíveis na própria conta</span>;
        }
        const bloqueado = u.status === "bloqueado";
        return (
          <span className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={bloqueado ? "secondary" : "ghost"}
              aria-label={`${bloqueado ? "Reativar" : "Bloquear"} ${u.email}`}
              onClick={() => aoAgir({ tipo: bloqueado ? "reativar" : "bloquear", usuario: u })}
            >
              {bloqueado ? <LockOpen aria-hidden="true" /> : <Lock aria-hidden="true" />}
              {bloqueado ? "Reativar…" : "Bloquear…"}
            </Button>
            {u.mfa_ativo ? (
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Redefinir MFA de ${u.email} (verificação em duas etapas)`}
                onClick={() => aoAgir({ tipo: "mfa", usuario: u })}
              >
                <KeyRound aria-hidden="true" />
                Redefinir MFA…
              </Button>
            ) : null}
          </span>
        );
      },
    }),
  ];
}

const TEXTOS: Record<Acao["tipo"], { titulo: string; confirmar: string; perigo: boolean; corpo: string }> = {
  bloquear: {
    titulo: "Bloquear usuário",
    confirmar: "Bloquear",
    perigo: true,
    corpo:
      "A pessoa deixa de conseguir entrar e as sessões abertas deixam de valer. Nenhum dado é apagado; a ação fica na auditoria e pode ser revertida.",
  },
  reativar: {
    titulo: "Reativar usuário",
    confirmar: "Reativar",
    perigo: false,
    corpo: "A pessoa volta a conseguir entrar, com os mesmos vínculos de organização. A ação fica na auditoria.",
  },
  mfa: {
    titulo: "Redefinir a verificação em duas etapas",
    confirmar: "Redefinir",
    perigo: true,
    corpo:
      "O aplicativo autenticador e os códigos de recuperação da pessoa deixam de valer; ela precisará configurar a verificação de novo ao entrar. Confirme a identidade da pessoa por outro canal antes de prosseguir.",
  },
};

const SUCESSO: Record<Acao["tipo"], (email: string) => string> = {
  bloquear: (email) => `Usuário ${email} bloqueado.`,
  reativar: (email) => `Usuário ${email} reativado.`,
  mfa: (email) => `Verificação em duas etapas de ${email} redefinida.`,
};

/**
 * Usuários da plataforma (GET /admin/usuarios): busca por e-mail ou nome, paginação por cursor
 * ("Carregar mais" pede a página após o último e-mail), bloquear/reativar e redefinir o MFA —
 * sempre com confirmação e nunca na própria conta (o servidor também recusa o próprio status).
 */
export function AbaUsuarios() {
  const sessao = useSessaoAtiva();
  const idProprio = sessao.usuario.id;
  const [termo, setTermo] = useState("");
  const [busca, setBusca] = useState("");
  const [erroBusca, setErroBusca] = useState<string | undefined>();
  const [acao, setAcao] = useState<Acao | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const usuarios = useUsuariosPlataforma(busca);
  const alterarStatus = useStatusUsuario();
  const redefinirMfa = useRedefinirMfaUsuario();
  const lista = useMemo(() => usuarios.data?.pages.flat() ?? [], [usuarios.data]);
  const limparStatus = alterarStatus.reset;
  const limparMfa = redefinirMfa.reset;
  const cols = useMemo(
    () =>
      colunas(idProprio, (nova) => {
        limparStatus();
        limparMfa();
        setAviso(null);
        setAcao(nova);
      }),
    [idProprio, limparStatus, limparMfa],
  );

  function buscar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarBuscaUsuarios(termo);
    setErroBusca(resultado.erro);
    if (resultado.erro) {
      document.getElementById("admin-busca-usuario")?.focus();
      return;
    }
    setBusca(resultado.busca);
  }

  function confirmar() {
    if (!acao) return;
    const { tipo, usuario } = acao;
    const aoConcluir = {
      onSuccess: () => {
        setAcao(null);
        setAviso(SUCESSO[tipo](usuario.email));
      },
    };
    if (tipo === "mfa") redefinirMfa.mutate(usuario.id, aoConcluir);
    else alterarStatus.mutate({ usuarioId: usuario.id, status: tipo === "bloquear" ? "bloqueado" : "ativo" }, aoConcluir);
  }

  const mutacao = acao?.tipo === "mfa" ? redefinirMfa : alterarStatus;
  const texto = acao ? TEXTOS[acao.tipo] : null;

  let conteudo;
  if (usuarios.isPending) {
    conteudo = <CarregandoTabela rotulo="Carregando os usuários…" colunas={6} linhas={4} />;
  } else if (usuarios.isError && !usuarios.data) {
    conteudo = <EstadoErro erro={usuarios.error} aoTentarNovamente={() => usuarios.refetch()} tentando={usuarios.isFetching} />;
  } else if (lista.length === 0) {
    conteudo = (
      <EstadoVazio icone={Users} titulo={busca ? "Nenhum usuário encontrado" : "Nenhum usuário cadastrado"}>
        <p>{busca ? `Nenhum e-mail ou nome contém “${busca}”.` : "Ainda não há usuários na plataforma."}</p>
      </EstadoVazio>
    );
  } else {
    conteudo = (
      <TabelaDados
        colunas={cols}
        dados={lista}
        idDaLinha={(u) => u.id}
        legenda={`Usuários da plataforma${busca ? ` com “${busca}” no e-mail ou no nome` : ""}, por e-mail (${formatarInteiro(lista.length)} exibidos)`}
        rotuloRegiao="Tabela de usuários da plataforma"
        rodape={
          usuarios.hasNextPage ? (
            <div className="flex justify-center border-t p-3">
              <Button variant="secondary" size="sm" carregando={usuarios.isFetchingNextPage} onClick={() => usuarios.fetchNextPage()}>
                {usuarios.isFetchingNextPage ? "Carregando…" : `Carregar mais (${PAGINA_USUARIOS} por vez)`}
              </Button>
            </div>
          ) : (
            <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">Fim da lista.</p>
          )
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <form role="search" aria-label="Buscar usuários" noValidate onSubmit={buscar} className="flex flex-wrap items-end gap-3">
        <Campo
          id="admin-busca-usuario"
          rotulo="Buscar por e-mail ou nome"
          erro={erroBusca}
          className="w-full max-w-sm"
        >
          {(controle) => (
            <Input
              {...controle}
              type="search"
              autoComplete="off"
              spellCheck={false}
              maxLength={120}
              value={termo}
              onChange={(e) => {
                setTermo(e.target.value);
                if (erroBusca) setErroBusca(undefined);
              }}
            />
          )}
        </Campo>
        <div className="flex gap-2 pb-px">
          <Button type="submit" variant="secondary">
            <Search aria-hidden="true" />
            Buscar
          </Button>
          {busca ? (
            <Button
              variant="ghost"
              onClick={() => {
                setTermo("");
                setBusca("");
                setErroBusca(undefined);
              }}
            >
              <X aria-hidden="true" />
              Limpar
            </Button>
          ) : null}
        </div>
      </form>
      {aviso ? <Alert variant="sucesso" titulo={aviso} /> : null}
      {usuarios.isError && usuarios.data ? (
        <Alert variant="erro" titulo="Não foi possível carregar mais usuários">
          {problemaDe(usuarios.error).detalhe}
        </Alert>
      ) : null}
      {conteudo}
      <NotaFonte
        fonte="cadastro de usuários da plataforma VirtusGov"
        atualizadoEm={usuarios.dataUpdatedAt ? new Date(usuarios.dataUpdatedAt).toISOString() : null}
        rotuloAtualizacao="Consultado em"
        cobertura="todas as organizações; ordenado por e-mail"
      />

      {acao && texto ? (
        <DialogoConfirmacao
          aberto
          aoFechar={() => setAcao(null)}
          titulo={texto.titulo}
          descricao={`${acao.usuario.nome} (${acao.usuario.email})`}
          rotuloConfirmar={texto.confirmar}
          rotuloCarregando="Enviando…"
          perigo={texto.perigo}
          carregando={mutacao.isPending}
          problema={mutacao.isError ? problemaDe(mutacao.error) : null}
          aoConfirmar={confirmar}
        >
          <p className="text-sm leading-6">{texto.corpo}</p>
        </DialogoConfirmacao>
      ) : null}
    </div>
  );
}
