import { Link } from '@tanstack/react-router';
import { PanelLeft } from 'lucide-react';
import { NAV_ITEMS } from '@/shared/components/app-shell/nav-items';
import { MiniPlayer } from '@/shared/components/mini-player';
import { cn } from '@/shared/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui/tooltip';

// Menu lateral do desktop (.side-nav do protótipo). Recolhido: só ícones, com dica de ferramenta.
export function SidebarNav({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const toggleLabel = collapsed ? 'Expandir menu' : 'Recolher menu';
  return (
    <nav
      aria-label="Menu lateral"
      data-collapsed={collapsed}
      className={cn(
        'sticky top-0 hidden h-dvh gap-1 overflow-y-auto border-r border-border bg-card desk:flex desk:flex-col',
        collapsed ? 'px-2.5 py-[22px]' : 'px-3.5 py-[22px]',
      )}
    >
      <div
        className={cn(
          'flex items-center font-read text-lg font-medium whitespace-nowrap',
          collapsed ? 'flex-col gap-2 pb-[18px]' : 'justify-between gap-1.5 pb-[18px] pl-2.5',
        )}
      >
        {collapsed ? (
          <span aria-hidden="true">
            T<em className="text-primary">Á</em>
          </span>
        ) : (
          <span>
            Texto em <em className="text-primary">Áudio</em>
          </span>
        )}
        <button
          type="button"
          aria-label={toggleLabel}
          aria-expanded={!collapsed}
          onClick={onToggle}
          className="grid size-7 cursor-pointer place-items-center rounded-[7px] text-muted-foreground opacity-55 transition-[opacity,background-color] hover:bg-muted hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <PanelLeft className={cn('size-4', collapsed && '-scale-x-100')} aria-hidden="true" />
        </button>
      </div>
      {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
        const link = (
          <Link
            to={to}
            className={cn(
              'flex items-center gap-2.5 rounded-[9px] text-sm font-semibold text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring [&.active]:bg-muted [&.active]:text-foreground [&.active_svg]:text-primary',
              collapsed ? 'justify-center py-2.5' : 'px-2.5 py-[9px]',
            )}
          >
            <Icon className="size-[18px] shrink-0" aria-hidden="true" />
            <span className={collapsed ? 'sr-only' : 'whitespace-nowrap'}>{label}</span>
          </Link>
        );
        if (!collapsed) return <div key={to}>{link}</div>;
        return (
          <Tooltip key={to}>
            <TooltipTrigger render={link} />
            <TooltipContent side="right">{label}</TooltipContent>
          </Tooltip>
        );
      })}
      {/* No pé do menu; sem áudio carregado não ocupa lugar. */}
      <div className="mt-auto empty:hidden">
        <MiniPlayer layout="side" collapsed={collapsed} />
      </div>
    </nav>
  );
}
