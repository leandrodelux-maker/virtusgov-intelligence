"use client";

import { BarChart } from "echarts/charts";
import { GridComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";

import { formatarMoeda, temValor } from "@/lib/formatacao";
import { useTema } from "@/lib/tema";

// Importação modular: só barras, grade e renderizador SVG entram no pacote.
echarts.use([BarChart, GridComponent, SVGRenderer]);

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

/**
 * Barras horizontais por fase. Decorativo para tecnologias assistivas (aria-hidden): a tabela
 * ao lado é a alternativa acessível com os mesmos valores. A conversão para número serve só
 * para posicionar as barras; os rótulos exibem a string decimal original formatada.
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

    // margem para o rótulo ao fim da barra e marcas do eixo proporcionais à largura disponível
    const leiaute = (largura: number) => ({
      grid: { right: Math.min(140, Math.round(largura * 0.32)) },
      xAxis: { splitNumber: largura < 480 ? 2 : 5 },
    });

    const grafico = echarts.init(alvo, null, { renderer: "svg" });
    grafico.setOption({
      animation: !semAnimacao,
      grid: { left: 8, top: 8, bottom: 8, containLabel: true, ...leiaute(alvo.clientWidth).grid },
      xAxis: {
        type: "value",
        ...leiaute(alvo.clientWidth).xAxis,
        axisLabel: {
          color: cor("--muted-foreground"),
          hideOverlap: true,
          formatter: (valor: number) => eixoCompacto.format(valor),
        },
        splitLine: { lineStyle: { color: cor("--border") } },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: dados.map((fase) => fase.rotulo),
        axisLabel: { color: cor("--foreground"), fontSize: 12 },
        axisLine: { lineStyle: { color: cor("--border") } },
        axisTick: { show: false },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 22,
          itemStyle: { color: cor("--primary"), borderRadius: [0, 2, 2, 0] },
          label: {
            show: true,
            position: "right",
            color: cor("--foreground"),
            formatter: (p: { dataIndex: number }) => formatarMoeda(dados[p.dataIndex]?.valor),
          },
          data: dados.map((fase) => (temValor(fase.valor) ? Number(fase.valor) : "-")),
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

  return <div ref={elemento} aria-hidden="true" className="h-44 w-full" />;
}
