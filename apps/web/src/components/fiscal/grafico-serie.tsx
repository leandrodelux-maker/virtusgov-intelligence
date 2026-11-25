"use client";

import { BarChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";

import { formatarValorFiscal, UNIDADE_BRL } from "@/lib/filtros-fiscal";
import { temValor } from "@/lib/formatacao";
import { useTema } from "@/lib/tema";

echarts.use([BarChart, GridComponent, TooltipComponent, SVGRenderer]);

export interface PontoSerie {
  rotulo: string;
  /** String decimal da API, ou null quando ausente (sem barra). */
  valor: string | null;
  unidade: string;
}

const eixoMoeda = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});
const eixoNumero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/**
 * Série de uma conta fiscal por exercício/bimestre com tooltip formatado.
 * Decorativa para tecnologias assistivas (aria-hidden): a tabela da série é a alternativa acessível.
 */
export default function GraficoSerie({ pontos }: { pontos: PontoSerie[] }) {
  const elemento = useRef<HTMLDivElement>(null);
  const { escuro } = useTema();
  const chave = JSON.stringify(pontos);

  useEffect(() => {
    const alvo = elemento.current;
    if (!alvo) return;
    const dados: PontoSerie[] = JSON.parse(chave);
    const moeda = dados.every((p) => p.unidade === UNIDADE_BRL);
    const estilo = getComputedStyle(document.documentElement);
    const cor = (nome: string) => estilo.getPropertyValue(nome).trim();
    const semAnimacao = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const grafico = echarts.init(alvo, null, { renderer: "svg" });
    grafico.setOption({
      animation: !semAnimacao,
      animationDuration: 320,
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow", shadowStyle: { color: "rgba(148,163,184,0.10)" } },
        backgroundColor: cor("--surface-elevated"),
        borderColor: cor("--border"),
        borderWidth: 1,
        textStyle: { color: cor("--foreground"), fontSize: 12 },
        formatter: (params: unknown) => {
          const item = Array.isArray(params) ? params[0] : params;
          const idx = typeof item?.dataIndex === "number" ? item.dataIndex : 0;
          const ponto = dados[idx];
          if (!ponto) return "";
          return `<div style="font-weight:600;margin-bottom:2px">${ponto.rotulo}</div><div style="font-variant-numeric:tabular-nums">${formatarValorFiscal(ponto.valor, ponto.unidade)}</div>`;
        },
      },
      grid: { left: 8, right: 16, top: 30, bottom: 8, containLabel: true },
      xAxis: {
        type: "category",
        data: dados.map((p) => p.rotulo),
        axisLabel: { color: cor("--foreground"), fontSize: 12, hideOverlap: true },
        axisLine: { lineStyle: { color: cor("--border") } },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        splitNumber: 4,
        axisLabel: {
          color: cor("--muted-foreground"),
          fontSize: 11,
          formatter: (valor: number) =>
            moeda ? eixoMoeda.format(valor) : `${eixoNumero.format(valor)}%`,
        },
        splitLine: { lineStyle: { color: cor("--border"), type: "dashed" } },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 38,
          itemStyle: { color: cor("--chart-1"), borderRadius: [6, 6, 0, 0] },
          label: {
            show: dados.length <= 8,
            position: "top",
            distance: 6,
            color: cor("--foreground"),
            fontSize: 11,
            fontWeight: 600,
            formatter: (p: { dataIndex: number }) => {
              const ponto = dados[p.dataIndex];
              return ponto ? formatarValorFiscal(ponto.valor, ponto.unidade) : "";
            },
          },
          data: dados.map((p) => (temValor(p.valor) ? Number(p.valor) : "-")),
        },
      ],
    });

    const observador = new ResizeObserver(() => grafico.resize());
    observador.observe(alvo);
    return () => {
      observador.disconnect();
      grafico.dispose();
    };
  }, [chave, escuro]);

  return <div ref={elemento} aria-hidden="true" className="h-60 w-full" />;
}
