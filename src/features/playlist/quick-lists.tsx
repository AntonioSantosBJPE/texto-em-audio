import type { QuickList } from '@/domain/playlist';
import { textsLabel, totalLabel } from '@/shared/lib/labels';
import { cn } from '@/shared/lib/utils';

// Cor do desenho de cada atalho: as duas fases fixas e, depois, uma por tag (como no protótipo). Classes literais.
const QUICK_COLORS: Record<string, string> = {
  'phase:done': '[--c:var(--phase-concluido)]',
  oldest: '[--c:var(--phase-concluido)]',
  'phase:mastering': '[--c:var(--phase-dominar)]',
};
const TAG_COLORS = ['[--c:var(--primary)]', '[--c:var(--phase-desvendar)]'];

// Os atalhos: clicar muda o critério na URL e mostra a fila; não toca (D4).
export function QuickLists({ quicks, onPick }: { quicks: readonly QuickList[]; onPick: (quick: QuickList) => void }) {
  let tagIndex = 0;
  return (
    <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 max-[23.5rem]:grid-cols-1 desk:flex desk:flex-wrap">
      {quicks.map((quick) => {
        const color = QUICK_COLORS[quick.key] ?? TAG_COLORS[tagIndex++ % TAG_COLORS.length];
        return (
          <li key={quick.key} className="contents">
            <button
              type="button"
              onClick={() => onPick(quick)}
              className={cn(
                'flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-card p-2 pr-3 text-left text-foreground hover:border-[color-mix(in_oklab,var(--foreground)_30%,var(--border))] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring',
                color,
              )}
            >
              <span
                aria-hidden
                className="size-9 shrink-0 rounded-[9px] border border-border bg-[repeating-linear-gradient(90deg,color-mix(in_oklab,var(--c)_75%,transparent)_0_3px,transparent_3px_6px)]"
              />
              <span className="min-w-0">
                <b className="line-clamp-3 font-read text-[15px]/[1.2] font-medium [overflow-wrap:anywhere] desk:line-clamp-1">
                  {quick.key.startsWith('tag:') ? `#${quick.label}` : quick.label}
                </b>
                <small className="block font-mono text-[11px] font-medium text-muted-foreground">
                  {textsLabel(quick.count)} · {totalLabel(quick.durationMs)}
                </small>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
