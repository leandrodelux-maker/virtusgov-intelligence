"use client";

import { BellOff, Funnel } from "lucide-react";
import { useState, type FormEvent } from "react";

import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { StatusFonte } from "@/components/integracoes/rotulos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Campo } from "@/components/ui/text-field";
import {
  LIMITE_PADRAO_EVENTOS,
  useEventosAlerta,
  type FiltrosEventos,
  type TipoEventoAlerta,
} from "@/lib/alertas";
import { tipoEventoValido } from "@/lib/assinaturas-alertas";
import type { Integracao } from "@/lib/consultas";
import { formatarInteiro } from "@/lib/formatacao";

import { CartaoEvento } from "./cartao-evento";

const LIMITES = [20, 50, 100] as const;

/**
 * Eventos recentes verificáveis (GET /api/v1/alertas/eventos). Sem município, a API mostra a
 * cobertura da organização ativa (municípios vinculados e o de referência).
 */
export function AbaEventos({
  filtros,
  tipos,
  fontes,
  aoFiltrar,
}: {
  filtros: FiltrosEventos;
  tipos: TipoEventoAlerta[] | undefined;
  fontes: Integracao[] | undefined;
  aoFiltrar: (filtros: FiltrosEventos) => void;
}) {
  const consulta = useEventosAlerta(filtros);
  const eventos = consulta.data ?? [];
  const rotuloTipo = (codigo: string) => tipos?.find((t) => t.codigo === codigo)?.descricao ?? codigo;
  const fontesDosTipos = [...new Set((tipos ?? []).map((t) => t.fonte))]
    .map((codigo) => fontes?.find((f) => f.codigo === codigo))
    .filter((f): f is Integracao => Boolean(f));

  return (
    <div className="space-y-4">
      <FiltrosEventosForm key={JSON.stringify(filtros)} filtros={filtros} tipos={tipos} aoFiltrar={aoFiltrar} />

      {fontesDosTipos.length > 0 ? (
        <div className="space-y-2 rounded-md border bg-surface px-4 py-3">
          <p className="text-sm font-medium">Fontes dos eventos</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {fontesDosTipos.map((fonte) => (
              <li key={fonte.codigo} className="flex flex-wrap items-center gap-2">
                <span>{fonte.nome}</span>
                <StatusFonte status={fonte.status} />
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Só fontes ativas com contrato verificado geram eventos: ausência de eventos não
            significa ausência de fatos.
          </p>
        </div>
      ) : null}

      {consulta.isPending ? (
        <div role="status" className="space-y-3">
          <span className="sr-only">Carregando eventos…</span>
          <CarregandoBloco />
          <CarregandoBloco />
        </div>
      ) : consulta.isError && !consulta.data ? (
        <EstadoErro erro={consulta.error} aoTentarNovamente={() => consulta.refetch()} tentando={consulta.isFetching} />
      ) : eventos.length === 0 ? (
        <EstadoVazio icone={BellOff} titulo="Nenhum evento recente no escopo">
          <p>
            {filtros.municipio_ibge
              ? `Nenhum evento detectado para o município ${filtros.municipio_ibge}${filtros.tipo ? " com o tipo escolhido" : ""}.`
              : "Nenhum evento detectado nos municípios da organização (cobertura e município de referência)."}
          </p>
          <p>Os eventos surgem quando uma fonte ativa traz registros novos ou alterados.</p>
        </EstadoVazio>
      ) : (
        <ol aria-label="Eventos recentes" className="space-y-3">
          {eventos.map((evento) => (
            <li key={evento.id}>
              <CartaoEvento evento={evento} rotuloTipo={rotuloTipo(evento.tipo)} />
            </li>
          ))}
        </ol>
      )}
      {consulta.data ? (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {formatarInteiro(eventos.length)} {eventos.length === 1 ? "evento exibido" : "eventos exibidos"}, do mais
          recente para o mais antigo
          {eventos.length >= (filtros.limite ?? LIMITE_PADRAO_EVENTOS) ? "; pode haver mais — aumente o limite" : ""}.
        </p>
      ) : null}
      <NotaFonte
        fonte="eventos derivados de registros oficiais versionados (fonte indicada em cada evento)"
        atualizadoEm={consulta.data ? (eventos[0]?.detectado_em ?? null) : undefined}
        rotuloAtualizacao="Evento mais recente detectado em"
        cobertura={
          filtros.municipio_ibge
            ? `município IBGE ${filtros.municipio_ibge}`
            : "municípios vinculados à organização e município de referência"
        }
      />
    </div>
  );
}

function FiltrosEventosForm({
  filtros,
  tipos,
  aoFiltrar,
}: {
  filtros: FiltrosEventos;
  tipos: TipoEventoAlerta[] | undefined;
  aoFiltrar: (filtros: FiltrosEventos) => void;
}) {
  const [tipo, setTipo] = useState<string>(filtros.tipo ?? "");
  const [municipio, setMunicipio] = useState(filtros.municipio_ibge ?? "");
  const [limite, setLimite] = useState(String(filtros.limite ?? LIMITE_PADRAO_EVENTOS));
  const [erro, setErro] = useState<string | undefined>();

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const codigo = municipio.trim();
    if (codigo && !/^\d{7}$/.test(codigo)) {
      setErro("O código IBGE tem 7 dígitos.");
      document.getElementById("eventos-municipio")?.focus();
      return;
    }
    setErro(undefined);
    const numero = Number.parseInt(limite, 10);
    aoFiltrar({
      tipo: tipoEventoValido(tipo) ? tipo : undefined,
      municipio_ibge: codigo || undefined,
      limite: numero !== LIMITE_PADRAO_EVENTOS ? numero : undefined,
    });
  }

  return (
    <form
      role="search"
      aria-label="Filtros de eventos"
      noValidate
      onSubmit={enviar}
      className="grid gap-4 rounded-md border bg-surface p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] xl:items-start"
    >
      <Campo id="eventos-tipo" rotulo="Tipo de evento">
        {(controle) => (
          <Select {...controle} name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Todos os tipos</option>
            {(tipos ?? []).map((t) => (
              <option key={t.codigo} value={t.codigo}>
                {t.descricao}
              </option>
            ))}
          </Select>
        )}
      </Campo>
      <Campo
        id="eventos-municipio"
        rotulo="Município (código IBGE)"
        erro={erro}
        descricao="Vazio = cobertura da organização."
      >
        {(controle) => (
          <Input
            {...controle}
            name="municipio_ibge"
            value={municipio}
            inputMode="numeric"
            autoComplete="off"
            maxLength={7}
            placeholder="7 dígitos"
            onChange={(e) => {
              setMunicipio(e.target.value);
              if (erro) setErro(undefined);
            }}
          />
        )}
      </Campo>
      <Campo id="eventos-limite" rotulo="Exibir até">
        {(controle) => (
          <Select {...controle} name="limite" value={limite} onChange={(e) => setLimite(e.target.value)}>
            {LIMITES.map((l) => (
              <option key={l} value={l}>
                {l} eventos
              </option>
            ))}
          </Select>
        )}
      </Campo>
      <Button type="submit" className="xl:mt-6">
        <Funnel aria-hidden="true" />
        Filtrar
      </Button>
    </form>
  );
}
