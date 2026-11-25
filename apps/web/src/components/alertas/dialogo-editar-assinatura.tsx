"use client";

import { Save } from "lucide-react";
import { useState, type FormEvent } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { Button } from "@/components/ui/button";
import { Dialogo, FOCO_INICIAL, RodapeDialogo } from "@/components/ui/dialogo";
import { GrupoRadio } from "@/components/ui/grupo-radio";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Campo } from "@/components/ui/text-field";
import { problemaDe } from "@/lib/api";
import { useAlterarAssinatura, type AssinaturaAlerta, type TipoEventoAlerta } from "@/lib/alertas";
import {
  DIAS_SEMANA,
  FREQUENCIAS,
  FUSOS_BRASIL,
  tipoEventoValido,
  validarHora,
  type Frequencia,
} from "@/lib/assinaturas-alertas";
import type { Integracao } from "@/lib/consultas";

import { GrupoTipos } from "./formulario-assinatura";

const HORAS = Array.from({ length: 24 }, (_, h) => h);

/**
 * Alteração de assinatura (PATCH): nome, tipos, frequência, hora, dia e fuso. Canal, telefone e
 * escopo não são alteráveis pelo contrato — para mudá-los, exclua e crie outra assinatura.
 */
export function DialogoEditarAssinatura({
  assinatura,
  tipos,
  fontes,
  aoFechar,
  aoSalvar,
}: {
  assinatura: AssinaturaAlerta | null;
  tipos: TipoEventoAlerta[];
  fontes: Integracao[] | undefined;
  aoFechar: () => void;
  aoSalvar: (assinatura: AssinaturaAlerta) => void;
}) {
  return (
    <Dialogo
      aberto={Boolean(assinatura)}
      aoFechar={aoFechar}
      titulo="Alterar assinatura"
      descricao="Canal, telefone e escopo não podem ser alterados: para isso, crie uma nova assinatura."
      posicao="direita"
    >
      {assinatura ? (
        <Conteudo
          key={assinatura.id}
          assinatura={assinatura}
          tipos={tipos}
          fontes={fontes}
          aoCancelar={aoFechar}
          aoSalvar={aoSalvar}
        />
      ) : null}
    </Dialogo>
  );
}

function Conteudo({
  assinatura,
  tipos,
  fontes,
  aoCancelar,
  aoSalvar,
}: {
  assinatura: AssinaturaAlerta;
  tipos: TipoEventoAlerta[];
  fontes: Integracao[] | undefined;
  aoCancelar: () => void;
  aoSalvar: (assinatura: AssinaturaAlerta) => void;
}) {
  const alterar = useAlterarAssinatura();
  const [nome, setNome] = useState(assinatura.nome);
  const [selecionados, setSelecionados] = useState<string[]>(assinatura.tipos);
  const [frequencia, setFrequencia] = useState<Frequencia | "">(
    FREQUENCIAS.some((f) => f.valor === assinatura.frequencia) ? (assinatura.frequencia as Frequencia) : "",
  );
  const [hora, setHora] = useState(String(assinatura.hora_envio));
  const [dia, setDia] = useState(String(assinatura.dia_semana));
  const [fuso, setFuso] = useState(assinatura.fuso);
  const [erros, setErros] = useState<{ nome?: string; tipos?: string; frequencia?: string }>({});
  const fusos = FUSOS_BRASIL.some((f) => f.valor === assinatura.fuso)
    ? FUSOS_BRASIL
    : [{ valor: assinatura.fuso, rotulo: assinatura.fuso }, ...FUSOS_BRASIL];

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const novos: typeof erros = {};
    const texto = nome.trim().replace(/\s+/g, " ");
    if (texto.length < 3 || texto.length > 120) novos.nome = "Use de 3 a 120 caracteres.";
    const validos = selecionados.filter(tipoEventoValido);
    if (validos.length === 0) novos.tipos = "Escolha ao menos um tipo de evento.";
    if (!frequencia) novos.frequencia = "Escolha a frequência.";
    setErros(novos);
    if (novos.nome) return document.getElementById("editar-nome")?.focus();
    if (novos.tipos) return document.querySelector<HTMLElement>("#editar-tipos input")?.focus();
    if (!frequencia) return document.querySelector<HTMLElement>("#editar-frequencia input")?.focus();
    alterar.mutate(
      {
        id: assinatura.id,
        dados: {
          nome: texto,
          tipos: validos,
          frequencia,
          hora_envio: validarHora(hora) ?? assinatura.hora_envio,
          dia_semana: Number.parseInt(dia, 10) || assinatura.dia_semana,
          fuso,
        },
      },
      { onSuccess: aoSalvar },
    );
  }

  return (
    <form noValidate onSubmit={enviar} className="space-y-5 p-5">
      <Campo id="editar-nome" rotulo="Nome da assinatura" erro={erros.nome}>
        {(controle) => (
          <Input
            {...controle}
            {...FOCO_INICIAL}
            value={nome}
            maxLength={120}
            autoComplete="off"
            onChange={(e) => setNome(e.target.value)}
          />
        )}
      </Campo>
      <GrupoTipos
        id="editar-tipos"
        tipos={tipos}
        fontes={fontes}
        selecionados={selecionados}
        aoAlternar={(codigo, marcado) =>
          setSelecionados((atuais) => (marcado ? [...atuais, codigo] : atuais.filter((t) => t !== codigo)))
        }
        erro={erros.tipos}
      />
      <GrupoRadio
        id="editar-frequencia"
        nome="editar-frequencia"
        legenda="Frequência"
        opcoes={FREQUENCIAS}
        valor={frequencia}
        aoAlterar={setFrequencia}
        erro={erros.frequencia}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        {frequencia !== "imediata" ? (
          <Campo id="editar-hora" rotulo="Hora local do envio">
            {(controle) => (
              <Select {...controle} value={hora} onChange={(e) => setHora(e.target.value)}>
                {HORAS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, "0")}h
                  </option>
                ))}
              </Select>
            )}
          </Campo>
        ) : null}
        {frequencia === "semanal" ? (
          <Campo id="editar-dia" rotulo="Dia da semana">
            {(controle) => (
              <Select {...controle} value={dia} onChange={(e) => setDia(e.target.value)}>
                {DIAS_SEMANA.map((d) => (
                  <option key={d.valor} value={d.valor}>
                    {d.rotulo}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
        ) : null}
        <Campo id="editar-fuso" rotulo="Fuso horário" className="sm:col-span-2">
          {(controle) => (
            <Select {...controle} value={fuso} onChange={(e) => setFuso(e.target.value)}>
              {fusos.map((f) => (
                <option key={f.valor} value={f.valor}>
                  {f.rotulo}
                </option>
              ))}
            </Select>
          )}
        </Campo>
      </div>
      <AlertaProblema problema={alterar.isError ? problemaDe(alterar.error) : null} />
      <RodapeDialogo>
        <Button variant="secondary" onClick={aoCancelar}>
          Cancelar
        </Button>
        <Button type="submit" carregando={alterar.isPending}>
          {alterar.isPending ? null : <Save aria-hidden="true" />}
          {alterar.isPending ? "Salvando…" : "Salvar alterações"}
        </Button>
      </RodapeDialogo>
    </form>
  );
}
