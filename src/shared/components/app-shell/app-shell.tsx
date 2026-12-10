import { useLocation } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { BottomNav } from '@/shared/components/app-shell/bottom-nav';
import { isCadastroPath } from '@/shared/components/app-shell/nav-items';
import { SidebarNav } from '@/shared/components/app-shell/sidebar-nav';
import { setSidebar } from '@/shared/lib/sidebar';
import { cn } from '@/shared/lib/utils';
import { TooltipProvider } from '@/shared/ui/tooltip';

// Casco: menu lateral recolhível no desktop, barra inferior no celular (arquitetura §4: menu em cookie).
export function AppShell({ initialCollapsed, children }: { initialCollapsed: boolean; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const cadastro = useLocation({ select: (location) => isCadastroPath(location.pathname) });

  function toggle() {
    const next = !collapsed;
    setSidebar(next ? 'collapsed' : 'expanded');
    setCollapsed(next);
  }

  return (
    <TooltipProvider>
      <div
        className={cn(
          'min-h-dvh desk:grid desk:transition-[grid-template-columns] desk:duration-200',
          collapsed ? 'desk:grid-cols-[68px_1fr]' : 'desk:grid-cols-[210px_1fr]',
        )}
      >
        <SidebarNav collapsed={collapsed} onToggle={toggle} />
        <main
          className={cn(
            'min-w-0 px-4 pt-6 desk:px-8 desk:py-8',
            // O cadastro ocupa a janela toda: o rodapé fica no pé dela mesmo com pouco conteúdo.
            cadastro ? 'flex min-h-dvh flex-col pb-0 desk:pb-0' : 'pb-28',
          )}
        >
          {children}
        </main>
        {!cadastro && <BottomNav />}
      </div>
    </TooltipProvider>
  );
}
