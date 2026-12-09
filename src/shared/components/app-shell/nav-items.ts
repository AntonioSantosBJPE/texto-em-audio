import { Book, Headphones, House, type LucideIcon, SlidersHorizontal } from 'lucide-react';

export type NavItem = { to: '/' | '/textos' | '/ouvir' | '/ajustes'; label: string; icon: LucideIcon };

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Hoje', icon: House },
  { to: '/textos', label: 'Textos', icon: Book },
  { to: '/ouvir', label: 'Ouvir', icon: Headphones },
  { to: '/ajustes', label: 'Ajustes', icon: SlidersHorizontal },
];
