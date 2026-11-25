"use client";

import { BarChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";

import { formatarMoeda, temValor } from "@/lib/formatacao";
import { useTema } from "@/lib/tema";

echarts.use([BarChart, GridComponent, TooltipComponent, SVGRenderer]);

export interface BarraFase {
  rotulo: string;
  /** String decimal da API, ou null quando ausente (sem barra). */
  valor: string | null;
}

const eixoCompacto = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});

const CORES_FASE = ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--chart-6"];

/**
 * Barras horizontais por fase financeira com tooltip interativo em BRL.
 * Decorativo para tecnologias assistivas (aria-hidden): a tabela ao lado/abaixo é a
 * alternativa acessível com os mesmos valores exatos.
 */
export default function GraficoFases({ fases }: { fases: BarraFase[] }) {
  const elemento = useRef<HTMLDivElement>(null);
  const { escuro } = useTema();
  const chave = JSON.stringify(fases);

  useEffect(() => {
    const alvo = elemento.current;
    if (!alvo) return;
    const dados: BarraFase[] = JSON.parse(chave);
    const estilo = getComputedStyle(document.documentElement);
    const cor = (nome: string) => estilo.getPropertyValue(nome).trim();
    const semAnimacao = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const leiaute = (largura: number) => ({
      grid: { right: Math.min(148, Math.round(largura * 0.34)) },
      xAxis: { splitNumber: largura < 480 ? 2 : 4 },
    });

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
          const fase = dados[idx];
          if (!fase) return "";
          return `<div style="font-weight:600;margin-bottom:2px">${fase.rotulo}</div><div style="font-variant-numeric:tabular-nums">${formatarMoeda(fase.valor)}</div>`;
        },
      },
      grid: { left: 8, top: 10, bottom: 10, containLabel: true, ...leiaute(alvo.clientWidth).grid },
      xAxis: {
        type: "value",
        ...leiaute(alvo.clientWidth).xAxis,
        axisLabel: {
          color: cor("--muted-foreground"),
          fontSize: 11,
          hideOverlap: true,
          formatter: (valor: number) => eixoCompacto.format(valor),
        },
        splitLine: { lineStyle: { color: cor("--border"), type: "dashed" } },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: dados.map((fase) => fase.rotulo),
        axisLabel: { color: cor("--foreground"), fontSize: 12, fontWeight: 500 },
        axisLine: { lineStyle: { color: cor("--border") } },
        axisTick: { show: false },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 24,
          label: {
            show: true,
            position: "right",
            distance: 8,
            color: cor("--foreground"),
            fontSize: 12,
            fontWeight: 600,
            formatter: (p: { dataIndex: number }) => formatarMoeda(dados[p.dataIndex]?.valor),
          },
          data: dados.map((fase, idx) => ({
            value: temValor(fase.valor) ? Number(fase.valor) : "-",
            itemStyle: {
              color: cor(CORES_FASE[idx % CORES_FASE.length] ?? "--primary"),
              borderRadius: [0, 6, 6, 0],
            },
          })),
        },
      ],
    });

    const observador = new ResizeObserver(() => {
      grafico.setOption(leiaute(alvo.clientWidth));
      grafico.resize();
    });
    observador.observe(alvo);
    return () => {
      observador.disconnect();
      grafico.dispose();
    };
  }, [chave, escuro]);

  return <div ref={elemento} aria-hidden="true" className="h-48 w-full" />;
}
