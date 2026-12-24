import { Link } from '@tanstack/react-router';
import { NAV_ITEMS } from '@/shared/components/app-shell/nav-items';
import { MiniPlayer } from '@/shared/components/mini-player';

// Barra inferior do celular (.bnav do protótipo).
export function BottomNav() {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 desk:hidden">
      {/* Acima da barra: os dois formam uma pilha só, então um não cobre o outro. */}
      <MiniPlayer layout="bar" />
      <nav aria-label="Barra inferior" className="flex justify-around border-t border-border bg-card px-1.5 pt-2 pb-4">
        {NAV_ITEMS.filter((item) => !item.desktopOnly).map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className="grid min-w-0 flex-1 justify-items-center gap-[3px] rounded-[10px] px-1 py-1 whitespace-nowrap text-[10.5px] font-semibold text-muted-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring [&.active]:text-foreground [&.active_svg]:text-primary"
          >
            <Icon className="size-[21px]" aria-hidden="true" />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
