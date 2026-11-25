"use client";

import {
  Building2,
  CheckCircle2,
  Database,
  FileSearch,
  Landmark,
  Layers,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";

import { Marca } from "@/components/marca";
import { CabecalhoPagina, Secao } from "@/components/shell/cabecalho-pagina";
import { useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CartaoAnalitico } from "@/components/ui/cartao-analitico";
import { IndicadorFinanceiro } from "@/components/ui/indicador-financeiro";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { criarColunas, TabelaDados } from "@/components/ui/tabela-dados";
import { Textarea } from "@/components/ui/textarea";

interface ExemploLinha {
  id: string;
  codigo: string;
  orgao: string;
  situacao: "ativo" | "aviso" | "erro";
  valor: string;
}

const EXEMPLOS: ExemploLinha[] = [
  {
    id: "1",
    codigo: "202571100002",
    orgao: "Fundo Municipal de Saúde (Exemplo DS)",
    situacao: "ativo",
    valor: "R$ 450.000,00",
  },
  {
    id: "2",
    codigo: "202571100009",
    orgao: "Secretaria de Infraestrutura (Exemplo DS)",
    situacao: "aviso",
    valor: "R$ 180.500,00",
  },
  {
    id: "3",
    codigo: "202571100014",
    orgao: "Consórcio Intermunicipal (Exemplo DS)",
    situacao: "erro",
    valor: "Não informado",
  },
];

const col = criarColunas<ExemploLinha>();
const COLUNAS = [
  col.accessor("codigo", {
    header: "Código",
    meta: { cabecalhoDaLinha: true },
    cell: (i) => <span className="font-mono text-xs font-medium">{i.getValue()}</span>,
  }),
  col.accessor("orgao", { header: "Órgão / favorecido" }),
  col.accessor("situacao", {
    header: "Situação",
    cell: (i) => {
      const v = i.getValue();
      if (v === "ativo") return <Badge variant="sucesso">Conferido</Badge>;
      if (v === "aviso") return <Badge variant="aviso">Em revisão</Badge>;
      return <Badge variant="erro">Pendência</Badge>;
    },
  }),
  col.accessor("valor", {
    header: "Valor de exemplo",
    meta: { numerico: true },
    cell: (i) => {
      const v = i.getValue();
      return v === "Não informado" ? (
        <span className="text-muted-foreground">{v}</span>
      ) : (
        <span className="font-medium tabular-nums">{v}</span>
      );
    },
  }),
];

const TOKENS_COR = [
  { nome: "--background", rotulo: "Fundo base", classe: "bg-background" },
  { nome: "--surface", rotulo: "Superfície", classe: "bg-surface" },
  { nome: "--surface-subtle", rotulo: "Superfície sutil", classe: "bg-surface-subtle" },
  { nome: "--surface-muted", rotulo: "Neutro suave", classe: "bg-surface-muted" },
  { nome: "--sidebar", rotulo: "Midnight Navy", classe: "bg-sidebar" },
  { nome: "--primary", rotulo: "Primária (Petrol / Teal)", classe: "bg-primary" },
  { nome: "--success", rotulo: "Sucesso", classe: "bg-success" },
  { nome: "--warning", rotulo: "Atenção", classe: "bg-warning" },
  { nome: "--danger", rotulo: "Alerta crítico", classe: "bg-danger" },
];

export function VitrineDesignSystem({
  ambienteDesenvolvimento,
}: {
  ambienteDesenvolvimento: boolean;
}) {
  const sessao = useSessaoAtiva();
  const permitido = ambienteDesenvolvimento || sessao.usuario.admin_plataforma;

  if (!permitido) {
    return (
      <div className="space-y-6">
        <CabecalhoPagina
          secao="Plataforma"
          titulo="Design System VirtusGov"
          descricao="Referência interna de identidade visual, tokens e componentes."
        />
        <Alert variant="aviso" titulo="Acesso restrito">
          Esta vitrine técnica está disponível apenas em ambiente de desenvolvimento ou para
          administradores da plataforma.
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <CabecalhoPagina
        secao="Design System · v2.0"
        titulo="Sistema visual VirtusGov Intelligence"
        descricao="Tokens semânticos, identidade Prisma Meridiano, escala tipográfica e componentes executivos utilizados em toda a plataforma. Valores exibidos nesta vitrine são ilustrativos de layout."
        acoes={<Badge variant="info">WCAG 2.2 AA · Claro e Escuro</Badge>}
      />

      <Secao
        id="ds-marca"
        titulo="Identidade visual — Prisma Meridiano"
        descricao="Variações oficiais para cabeçalhos, barra lateral escura, relatórios e ícones de aplicativo."
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="cartao-superficie flex flex-wrap items-center justify-between gap-6 p-6">
            <Marca variante="horizontal" />
            <Marca variante="simbolo" />
            <Marca variante="monocromatica" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-6 rounded-xl border border-sidebar-border bg-sidebar p-6 text-sidebar-foreground">
            <Marca variante="sidebar" />
            <Marca variante="vertical" fundo="escuro" />
          </div>
          <div className="cartao-superficie p-6 lg:col-span-2">
            <Marca variante="documento" />
          </div>
        </div>
      </Secao>

      <Secao
        id="ds-cores"
        titulo="Paleta semântica"
        descricao="Todos os componentes consomem exclusivamente tokens CSS, adaptando contraste automaticamente entre os temas claro e escuro."
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {TOKENS_COR.map((token) => (
            <div key={token.nome} className="cartao-superficie overflow-hidden p-3">
              <div className={`h-14 rounded-lg border ${token.classe}`} />
              <p className="mt-2.5 text-xs font-semibold text-foreground">{token.rotulo}</p>
              <p className="font-mono text-[0.6875rem] text-muted-foreground">{token.nome}</p>
            </div>
          ))}
        </div>
      </Secao>

      <Secao
        id="ds-tipografia"
        titulo="Tipografia e precisão numérica"
        descricao="Plus Jakarta Sans (display e títulos), Inter (interface analítica densa) e JetBrains Mono (identificadores, CNPJs e hashes)."
      >
        <CartaoAnalitico
          titulo="Escala tipográfica"
          descricao="Fontes auto-hospedadas via next/font em conformidade com CSP font-src 'self'."
        >
          <div className="space-y-4">
            <div className="border-b pb-3">
              <span className="font-mono text-xs text-muted-foreground">Display / H1</span>
              <p className="font-display text-3xl font-bold tracking-tight">
                Inteligência governamental com precisão verificável
              </p>
            </div>
            <div className="border-b pb-3">
              <span className="font-mono text-xs text-muted-foreground">Cifra financeira tabular</span>
              <p className="font-display text-3xl font-bold tabular-nums tracking-tight text-foreground">
                R$ 12.345.678,90
              </p>
            </div>
            <div>
              <span className="font-mono text-xs text-muted-foreground">Identificador técnico (JetBrains Mono)</span>
              <p className="font-mono text-sm text-foreground">
                CNPJ 11.804.208/0001-80 · IBGE 5213400 · OB 2025OB070620
              </p>
            </div>
          </div>
        </CartaoAnalitico>
      </Secao>

      <Secao
        id="ds-indicadores"
        titulo="Indicadores financeiros executivos"
        descricao="Separação clara entre fases financeiras e distinção visual obrigatória para ausência de dado."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <IndicadorFinanceiro
            rotulo="Valor empenhado"
            valor="R$ 450.000,00"
            detalhe="Fase de reserva orçamentária (exemplo)"
            icone={Landmark}
            tom="primario"
          />
          <IndicadorFinanceiro
            rotulo="Valor pago"
            valor="R$ 227.282,00"
            detalhe="Pagamento federal não equivale a saldo municipal"
            icone={TrendingUp}
            tom="sucesso"
          />
          <IndicadorFinanceiro
            rotulo="Saldo municipal conciliado"
            valor="Não informado"
            ausente
            detalhe="Depende de extrato bancário no dossiê"
            icone={Database}
            tom="neutro"
          />
          <IndicadorFinanceiro
            rotulo="Pendências de revisão"
            valor="3 itens"
            detalhe="Aguardando aprovação humana"
            icone={ShieldCheck}
            tom="aviso"
          />
        </div>
      </Secao>

      <Secao
        id="ds-controles"
        titulo="Botões, selos, alertas e campos"
        descricao="Primitivos interativos com foco visível, estados ocupados acessíveis e contraste AA."
      >
        <div className="grid gap-5 lg:grid-cols-2">
          <CartaoAnalitico titulo="Ações e selos">
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <Button variant="primary">Ação principal</Button>
                <Button variant="secondary">Secundária</Button>
                <Button variant="ghost">Discreta</Button>
                <Button variant="perigo">Ação crítica</Button>
                <Button variant="primary" carregando>
                  Processando
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="sucesso">
                  <CheckCircle2 aria-hidden="true" /> Ativa
                </Badge>
                <Badge variant="info">
                  <Layers aria-hidden="true" /> Consolidada
                </Badge>
                <Badge variant="aviso">Em revisão</Badge>
                <Badge variant="erro">Indisponível</Badge>
                <Badge variant="neutro">
                  <Building2 aria-hidden="true" /> Sem dado
                </Badge>
              </div>
            </div>
          </CartaoAnalitico>

          <CartaoAnalitico titulo="Campos de formulário">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="ds-input" className="block text-xs font-medium">
                  Busca por código ou autor
                </label>
                <Input id="ds-input" placeholder="Ex.: 202571100002" />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="ds-select" className="block text-xs font-medium">
                  Exercício
                </label>
                <Select id="ds-select" defaultValue="2025">
                  <option value="2025">Exercício 2025</option>
                  <option value="2024">Exercício 2024</option>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="ds-textarea" className="block text-xs font-medium">
                  Nota técnica
                </label>
                <Textarea id="ds-textarea" rows={2} placeholder="Observações de revisão humana…" />
              </div>
            </div>
          </CartaoAnalitico>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <Alert variant="info" titulo="Nota de transparência">
            Fonte oficial, cobertura e horário de Brasília são exibidos em todos os painéis.
          </Alert>
          <Alert variant="aviso" titulo="Governança financeira">
            Pagamento federal não equivale a saldo municipal e fases não devem ser somadas.
          </Alert>
        </div>
      </Secao>

      <Secao
        id="ds-tabela"
        titulo="Tabela analítica densa"
        descricao="Padrão TanStack Table com legenda visível fora da rolagem horizontal e alinhamento numérico."
      >
        <TabelaDados
          colunas={COLUNAS}
          dados={EXEMPLOS}
          idDaLinha={(l) => l.id}
          legenda="Amostra ilustrativa do componente TabelaDados — Design System v2.0."
          rotuloRegiao="Tabela de exemplo do design system"
          rodape={
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <FileSearch className="size-3.5" aria-hidden="true" /> 3 registros ilustrativos
              </span>
              <span>Alinhamento tabular-nums</span>
            </div>
          }
        />
      </Secao>
    </div>
  );
}
