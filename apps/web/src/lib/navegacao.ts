import {
  ArrowLeftRight,
  Bell,
  Cable,
  ClipboardList,
  FileChartColumn,
  FolderOpen,
  Handshake,
  Landmark,
  LayoutDashboard,
  MapPin,
  Radar,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Store,
  type LucideIcon,
} from "lucide-react";

/**
 * Navegação do produto (ESPECIFICACAO.md › Navegação). Itens sem `href` ainda não foram
 * implementados: aparecem desabilitados com o rótulo "Em breve" — nunca como páginas falsas.
 */
export interface ItemNavegacao {
  rotulo: string;
  icone: LucideIcon;
  /** Ausente = módulo ainda não disponível. */
  href?: string;
  /** Rótulo curto para a trilha (breadcrumb) e a paleta de comandos. */
  descricao?: string;
  /** Termos extras para a paleta de comandos. */
  termos?: string[];
  /** Exibido só para a administração da plataforma. */
  somenteAdminPlataforma?: boolean;
}

export interface GrupoNavegacao {
  titulo: string;
  itens: ItemNavegacao[];
}

export const NAVEGACAO: GrupoNavegacao[] = [
  {
    titulo: "Análise",
    itens: [
      {
        rotulo: "Visão geral",
        href: "/painel",
        icone: LayoutDashboard,
        descricao: "Resumo da organização e da base de dados",
        termos: ["painel", "início", "resumo"],
      },
      {
        rotulo: "Radar de emendas",
        href: "/emendas",
        icone: Radar,
        descricao: "Emendas parlamentares federais, filtros e exportação",
        termos: ["emendas", "cgu", "buscas salvas", "exportar"],
      },
      { rotulo: "Transferências", icone: ArrowLeftRight },
      {
        rotulo: "Convênios",
        href: "/convenios",
        icone: Handshake,
        descricao: "Convênios e instrumentos: vigência, valores e marcos",
        termos: ["instrumentos", "transferências voluntárias", "vigência", "contrapartida", "repasses"],
      },
      { rotulo: "Compras e preços", icone: ShoppingCart },
      { rotulo: "Fornecedores", icone: Store },
      { rotulo: "Inteligência fiscal", icone: Landmark },
      {
        rotulo: "Municípios",
        href: "/municipios",
        icone: MapPin,
        descricao: "Municípios brasileiros (IBGE)",
        termos: ["ibge", "cidades", "territórios"],
      },
    ],
  },
  {
    titulo: "Gestão",
    itens: [
      {
        rotulo: "Dossiês",
        href: "/dossies",
        icone: FolderOpen,
        descricao: "Documentos, plano de trabalho, elegibilidade, execução e relatório",
        termos: [
          "dossiê",
          "documentos",
          "plano de trabalho",
          "metas",
          "elegibilidade",
          "lançamentos",
          "conciliação",
          "ressalvas",
        ],
      },
      // Sem página própria: o plano é registrado dentro de cada dossiê e a API não lista planos
      // entre dossiês. Uma página aqui seria só um atalho duplicado para /dossies.
      { rotulo: "Planos de trabalho", icone: ClipboardList },
      { rotulo: "Alertas", icone: Bell },
      { rotulo: "Assistente IA", icone: Sparkles },
      { rotulo: "Relatórios", icone: FileChartColumn },
    ],
  },
  {
    titulo: "Plataforma",
    itens: [
      { rotulo: "Configurações", icone: Settings },
      {
        rotulo: "Central de integrações",
        href: "/integracoes",
        icone: Cable,
        descricao: "Fontes oficiais, status e execuções",
        termos: ["fontes", "sincronização", "ibge", "cgu"],
      },
      { rotulo: "Administração SaaS", icone: ShieldCheck, somenteAdminPlataforma: true },
    ],
  },
];

export const ROTULO_EM_BREVE = "Em breve";

/** Grupos visíveis para o usuário (oculta itens exclusivos da administração da plataforma). */
export function navegacaoVisivel(adminPlataforma: boolean): GrupoNavegacao[] {
  return NAVEGACAO.map((grupo) => ({
    ...grupo,
    itens: grupo.itens.filter((item) => !item.somenteAdminPlataforma || adminPlataforma),
  }));
}

/** Páginas disponíveis (com rota), na ordem da navegação. */
export const PAGINAS: (ItemNavegacao & { href: string })[] = NAVEGACAO.flatMap((g) =>
  g.itens.filter((i): i is ItemNavegacao & { href: string } => Boolean(i.href)),
);

/** O item está ativo para o caminho atual? (inclui sub-rotas, ex.: /emendas/{id}) */
export function itemAtivo(href: string, caminho: string): boolean {
  return caminho === href || caminho.startsWith(`${href}/`);
}

export interface PassoTrilha {
  rotulo: string;
  href?: string;
}

/** Trilha (breadcrumb) derivada do caminho. */
export function trilhaPara(caminho: string): PassoTrilha[] {
  const pagina = PAGINAS.find((p) => itemAtivo(p.href, caminho));
  if (!pagina) return [];
  if (caminho === pagina.href) return [{ rotulo: pagina.rotulo }];
  const detalhe: Record<string, string> = {
    "/emendas": "Detalhe da emenda",
    "/municipios": "Município",
    "/convenios": "Detalhe do convênio",
    "/dossies": "Dossiê",
  };
  return [
    { rotulo: pagina.rotulo, href: pagina.href },
    { rotulo: detalhe[pagina.href] ?? "Detalhe" },
  ];
}
