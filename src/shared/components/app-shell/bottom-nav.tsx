import { Link } from '@tanstack/react-router';
import { NAV_ITEMS } from '@/shared/components/app-shell/nav-items';

// Barra inferior do celular (.bnav do protótipo).
export function BottomNav() {
  return (
    <nav
      aria-label="Barra inferior"
      className="fixed inset-x-0 bottom-0 z-40 flex justify-around border-t border-border bg-card px-1.5 pt-2 pb-4 desk:hidden"
    >
      {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          activeOptions={{ exact: true }}
          className="grid justify-items-center gap-[3px] rounded-[10px] px-2.5 py-1 text-[10.5px] font-semibold text-muted-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring [&.active]:text-foreground [&.active_svg]:text-primary"
        >
          <Icon className="size-[21px]" aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
