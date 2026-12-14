import { useLocation } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { useMobileMiniVisible } from '@/shared/audio/use-mini-player-visible';
import { BottomNav } from '@/shared/components/app-shell/bottom-nav';
import { useFocusMode } from '@/shared/components/app-shell/focus-mode';
import { isCadastroPath } from '@/shared/components/app-shell/nav-items';
import { SidebarNav } from '@/shared/components/app-shell/sidebar-nav';
import { MAIN_CONTENT_ID } from '@/shared/components/mini-player';
import { setSidebar } from '@/shared/lib/sidebar';
import { cn } from '@/shared/lib/utils';
import { TooltipProvider } from '@/shared/ui/tooltip';

// Casco: menu lateral recolhível no desktop, barra inferior no celular (arquitetura §4: menu em cookie).
export function AppShell({ initialCollapsed, children }: { initialCollapsed: boolean; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const miniOn = useMobileMiniVisible();
  const focus = useFocusMode();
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
          focus ? 'desk:grid-cols-1' : collapsed ? 'desk:grid-cols-[68px_1fr]' : 'desk:grid-cols-[210px_1fr]',
        )}
      >
        {!focus && <SidebarNav collapsed={collapsed} onToggle={toggle} />}
        <main
          id={MAIN_CONTENT_ID}
          // O foco vai para cá quando o mini-player fecha (não é um ponto de tabulação).
          tabIndex={-1}
          className={cn(
            'min-w-0 outline-none',
            // Modo foco: a tela usa a janela toda, sem margens do app; ela cuida do próprio espaço.
            focus ? 'min-h-dvh' : 'px-4 pt-6 desk:px-8 desk:py-8',
            // O cadastro ocupa a janela toda: o rodapé fica no pé dela mesmo com pouco conteúdo.
            !focus && (cadastro ? 'flex min-h-dvh flex-col pb-0 desk:pb-0' : miniOn ? 'pb-48 desk:pb-8' : 'pb-28'),
          )}
        >
          {children}
        </main>
        {!cadastro && !focus && <BottomNav />}
      </div>
    </TooltipProvider>
  );
}
