"use client";

import { BarChart } from "echarts/charts";
import { GridComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";

import { formatarValorFiscal, UNIDADE_BRL } from "@/lib/filtros-fiscal";
import { temValor } from "@/lib/formatacao";
import { useTema } from "@/lib/tema";

// Importação modular: só barras, grade e renderizador SVG entram no pacote.
echarts.use([BarChart, GridComponent, SVGRenderer]);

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
 * Série de uma conta por exercício/bimestre. Decorativa para tecnologias assistivas
 * (aria-hidden): a tabela da série é a alternativa acessível com os mesmos valores. A conversão
 * para número só posiciona as barras; os rótulos exibem a string decimal original formatada.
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
      grid: { left: 8, right: 16, top: 28, bottom: 8, containLabel: true },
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
          formatter: (valor: number) => (moeda ? eixoMoeda.format(valor) : `${eixoNumero.format(valor)}%`),
        },
        splitLine: { lineStyle: { color: cor("--border") } },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 36,
          itemStyle: { color: cor("--primary"), borderRadius: [2, 2, 0, 0] },
          label: {
            show: dados.length <= 8,
            position: "top",
            color: cor("--foreground"),
            fontSize: 11,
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

  return <div ref={elemento} aria-hidden="true" className="h-56 w-full" />;
}
