import {
  Book,
  CaseSensitive,
  ChartColumn,
  Headphones,
  House,
  Layers,
  type LucideIcon,
  SlidersHorizontal,
} from 'lucide-react';

export type NavItem = {
  to: '/' | '/textos' | '/cards' | '/palavras' | '/ouvir' | '/progresso' | '/ajustes';
  label: string;
  icon: LucideIcon;
  // Fora da barra de baixo: no celular se abre pelo ícone no topo da Hoje.
  desktopOnly?: true;
};

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Hoje', icon: House },
  { to: '/textos', label: 'Textos', icon: Book },
  { to: '/cards', label: 'Cards', icon: Layers },
  { to: '/palavras', label: 'Palavras', icon: CaseSensitive },
  { to: '/ouvir', label: 'Ouvir', icon: Headphones },
  { to: '/progresso', label: 'Progresso', icon: ChartColumn, desktopOnly: true },
  { to: '/ajustes', label: 'Ajustes', icon: SlidersHorizontal, desktopOnly: true },
];

// O cadastro de texto esconde a barra de baixo no celular (o rodapé dele tem o Salvar).
export const isCadastroPath = (pathname: string) => /^\/textos\/(novo|[^/]+\/editar)\/?$/.test(pathname);

// As telas com rodapé próprio no lugar da barra de baixo: o cadastro e o passo do vocabulário (que não é o editor).
export const hidesBottomNav = (pathname: string) =>
  isCadastroPath(pathname) || /^\/textos\/[^/]+\/vocabulario\/?$/.test(pathname);

// O ID do texto na URL de edição (`undefined` em "novo"). Vem do caminho, não dos matches do roteador: durante a
// carga o caminho já é o novo e os matches ainda são os da tela anterior.
export const editTextId = (pathname: string) => /^\/textos\/([^/]+)\/editar\/?$/.exec(pathname)?.[1];

// O caminho que o roteador já terminou de carregar (o da localização pendente só vale depois do loader).
export const resolvedPath = (state: {
  resolvedLocation?: { pathname: string } | undefined;
  location: { pathname: string };
}) => (state.resolvedLocation ?? state.location).pathname;
