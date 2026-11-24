"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId } from "react";

import { Select } from "@/components/ui/select";
import { anoValido, opcoesDeExercicio, PARAMETRO_ANO } from "@/lib/exercicio";
import { cn } from "@/lib/utils";

/** Exercício selecionado na URL (`?ano=`), ou null para todos. */
export function useAnoSelecionado(): number | null {
  return anoValido(useSearchParams().get(PARAMETRO_ANO));
}

/**
 * Telas em que o exercício não tem efeito algum: o seletor fica oculto para não sugerir um filtro
 * de ano sobre os dados delas (o `?ano=` da URL é preservado pelos links da navegação).
 */
const ROTAS_SEM_EXERCICIO = ["/configuracoes", "/administracao", "/integracoes", "/assistente"];

/**
 * Seletor de exercício financeiro. Grava `?ano=` na URL atual (sem recarregar) — a URL é a fonte
 * da verdade, compartilhável — e os links da navegação levam o parâmetro adiante. O radar de
 * emendas aplica esse ano como filtro; as telas fiscal e de novo dossiê o usam como padrão.
 */
export function SeletorExercicio({
  className,
  rotuloVisivel = false,
  variante = "cabecalho",
}: {
  className?: string;
  rotuloVisivel?: boolean;
  /** "gaveta": cores da barra lateral escura (gaveta de navegação no celular). */
  variante?: "cabecalho" | "gaveta";
}) {
  const id = useId();
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const semEfeito = ROTAS_SEM_EXERCICIO.some((rota) => caminho === rota || caminho.startsWith(`${rota}/`));
  const ano = anoValido(params.get(PARAMETRO_ANO));
  const opcoes = opcoesDeExercicio();
  // um ano válido fora da lista (ex.: link antigo) continua selecionável
  if (ano !== null && !opcoes.includes(ano)) opcoes.unshift(ano);

  function alterar(valor: string) {
    const novos = new URLSearchParams(params.toString());
    if (valor) novos.set(PARAMETRO_ANO, valor);
    else novos.delete(PARAMETRO_ANO);
    // a paginação do radar recomeça com o novo filtro
    novos.delete("cursor");
    const consulta = novos.toString();
    router.replace(consulta ? `${caminho}?${consulta}` : caminho, { scroll: false });
  }

  if (semEfeito) return null;

  return (
    <div className={cn("min-w-0", rotuloVisivel && "space-y-1.5", className)}>
      <label
        htmlFor={id}
        className={rotuloVisivel ? "block text-xs font-medium" : "sr-only"}
      >
        Exercício financeiro
      </label>
      <Select
        id={id}
        value={ano === null ? "" : String(ano)}
        onChange={(evento) => alterar(evento.target.value)}
        title="Filtra o radar de emendas e é o exercício padrão das telas fiscal e de novo dossiê"
        className={variante === "cabecalho" ? "w-full md:w-36 lg:w-48" : "w-full"}
        classeCampo={
          variante === "gaveta"
            ? "border-sidebar-foreground/25 bg-sidebar text-sidebar-foreground [color-scheme:dark]"
            : undefined
        }
        classeIcone={variante === "gaveta" ? "text-sidebar-foreground/75" : undefined}
      >
        <option value="">Todos os exercícios</option>
        {opcoes.map((opcao) => (
          <option key={opcao} value={opcao}>
            Exercício {opcao}
          </option>
        ))}
      </Select>
    </div>
  );
}
