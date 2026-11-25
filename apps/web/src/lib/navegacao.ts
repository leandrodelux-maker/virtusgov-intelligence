import {
  ArrowLeftRight,
  Bell,
  Cable,
  FileInput,
  ClipboardList,
  FileChartColumn,
  FolderOpen,
  Globe,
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
      {
        rotulo: "Transferências especiais",
        href: "/transferencias-especiais",
        icone: ArrowLeftRight,
        descricao: "Planos de ação das emendas PIX (Transferegov): objeto, metas e valores",
        termos: ["emendas pix", "transferegov", "plano de ação", "metas", "transferências especiais"],
      },
      {
        rotulo: "Convênios",
        href: "/convenios",
        icone: Handshake,
        descricao: "Convênios e instrumentos: vigência, valores e marcos",
        termos: ["instrumentos", "transferências voluntárias", "vigência", "contrapartida", "repasses"],
      },
      {
        rotulo: "Compras e preços",
        href: "/compras",
        icone: ShoppingCart,
        descricao: "Pesquisa de preços (subsídio) e contratações do PNCP",
        termos: ["pncp", "preços", "licitações", "contratações", "banco de preços", "etp", "termo de referência"],
      },
      {
        rotulo: "Fornecedores",
        href: "/fornecedores",
        icone: Store,
        descricao: "Sanções por CNPJ (CEIS, CNEP, CEPIM) e comprovante de consulta",
        termos: ["sanções", "ceis", "cnep", "cepim", "cnpj", "compliance", "inidôneos"],
      },
      {
        rotulo: "Inteligência fiscal",
        href: "/fiscal",
        icone: Landmark,
        descricao: "RREO do SICONFI, per capita e entregas do ente",
        termos: ["siconfi", "rreo", "tesouro", "receitas", "despesas", "per capita", "fiscal"],
      },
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
      {
        rotulo: "Alertas",
        href: "/alertas",
        icone: Bell,
        descricao: "Eventos verificáveis, assinaturas (opt-in) e registro de entregas",
        termos: ["notificações", "assinaturas", "e-mail", "whatsapp", "eventos", "entregas"],
      },
      {
        rotulo: "Assistente IA",
        href: "/assistente",
        icone: Sparkles,
        descricao: "Perguntas com citações verificadas, histórico e revisão humana",
        termos: ["ia", "inteligência artificial", "perguntas", "citações", "política", "revisão"],
      },
      {
        rotulo: "Relatórios",
        href: "/relatorios",
        icone: FileChartColumn,
        descricao: "Relatório de alertas por período, com fontes, ressalvas e hash",
        termos: ["relatório", "período", "csv", "alertas"],
      },
    ],
  },
  {
    titulo: "Plataforma",
    itens: [
      {
        rotulo: "Configurações",
        href: "/configuracoes",
        icone: Settings,
        descricao: "Assinatura e uso, faturas, marca, implantação, exportação e encerramento",
        termos: ["plano", "assinatura", "faturas", "marca", "logo", "exportação", "encerramento", "conta"],
      },
      {
        rotulo: "Central de integrações",
        href: "/integracoes",
        icone: Cable,
        descricao: "Fontes oficiais, status e execuções",
        termos: ["fontes", "sincronização", "ibge", "cgu", "importações"],
      },
      {
        rotulo: "Administração SaaS",
        href: "/administracao",
        icone: ShieldCheck,
        descricao: "Planos, organizações, solicitações de acesso e operação",
        termos: ["plataforma", "planos", "organizações", "faturas", "solicitações", "onboarding", "métricas"],
        somenteAdminPlataforma: true,
      },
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

/**
 * Subpáginas de um item da navegação (não aparecem na barra lateral; entram na trilha e na
 * paleta de comandos). Importações ficam dentro da Central de integrações: são a via
 * "importação manual" das fontes do catálogo sem API verificada (SISLOG, FNS, InvestSUS).
 */
export interface Subpagina {
  rotulo: string;
  href: string;
  /** href do item da navegação ao qual pertence. */
  pai: string;
  icone: LucideIcon;
  descricao: string;
  termos?: string[];
  /** Rótulo do passo de detalhe (sub-rotas dinâmicas, ex.: /integracoes/importacoes/{id}). */
  detalhe?: string;
  somenteAdminPlataforma?: boolean;
}

export const SUBPAGINAS: Subpagina[] = [
  {
    rotulo: "Contratações (PNCP)",
    href: "/compras/contratacoes",
    pai: "/compras",
    icone: ShoppingCart,
    descricao: "Contratações publicadas no PNCP, com proveniência",
    termos: ["pncp", "licitações", "editais"],
  },
  {
    rotulo: "Importações oficiais",
    href: "/integracoes/importacoes",
    pai: "/integracoes",
    icone: FileInput,
    descricao: "Arquivos CSV oficiais: mapeamento, validação e revisão humana",
    termos: ["importar", "csv", "sislog", "fns", "investsus", "emendas estaduais", "revisão"],
    detalhe: "Lote de importação",
  },
  {
    // Sem item próprio na navegação (ESPECIFICACAO.md não o lista): o portal público faz parte
    // da configuração da organização (marca + publicações revisadas).
    rotulo: "Publicações do portal",
    href: "/configuracoes/publicacoes",
    pai: "/configuracoes",
    icone: Globe,
    descricao: "Resumos de dossiês para o portal público, com revisão por outra pessoa",
    termos: ["portal público", "publicar", "transparência", "quatro olhos", "aprovação"],
  },
];

export interface PaginaBusca {
  rotulo: string;
  href: string;
  icone: LucideIcon;
  descricao?: string;
  termos?: string[];
  somenteAdminPlataforma?: boolean;
}

/** Páginas para a busca global: itens da navegação e subpáginas. */
export const PAGINAS_BUSCA: PaginaBusca[] = [...PAGINAS, ...SUBPAGINAS];

/** Páginas da busca global visíveis para o usuário (sem as exclusivas da plataforma). */
export function paginasBuscaVisiveis(adminPlataforma: boolean): PaginaBusca[] {
  return PAGINAS_BUSCA.filter((pagina) => !pagina.somenteAdminPlataforma || adminPlataforma);
}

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
  const sub = SUBPAGINAS.find((s) => s.pai === pagina.href && itemAtivo(s.href, caminho));
  if (sub) {
    const base = [{ rotulo: pagina.rotulo, href: pagina.href }];
    if (caminho === sub.href) return [...base, { rotulo: sub.rotulo }];
    return [...base, { rotulo: sub.rotulo, href: sub.href }, { rotulo: sub.detalhe ?? "Detalhe" }];
  }
  const detalhe: Record<string, string> = {
    "/emendas": "Detalhe da emenda",
    "/municipios": "Município",
    "/convenios": "Detalhe do convênio",
    "/dossies": "Dossiê",
    "/transferencias-especiais": "Plano de ação",
  };
  return [
    { rotulo: pagina.rotulo, href: pagina.href },
    { rotulo: detalhe[pagina.href] ?? "Detalhe" },
  ];
}
