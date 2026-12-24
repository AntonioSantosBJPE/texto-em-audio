import type { WordStatus } from '@/domain/words/count';
import { cn } from '@/shared/lib/utils';
import { WORD_STATUS_NAMES } from '@/shared/lib/word-colors';

export const statusName = (status: WordStatus) => WORD_STATUS_NAMES[status].toLocaleLowerCase('pt-BR');

export function WordList({ items }: { items: readonly { term: string; label: string; current?: boolean }[] }) {
  return (
    <ul className="grid grid-cols-2 gap-x-3.5">
      {items.map((item) => (
        <li
          key={item.term}
          aria-current={item.current === true ? 'true' : undefined}
          className={cn(
            'flex min-h-[30px] min-w-0 items-center justify-between gap-1.5 border-b border-border font-read text-[15px] font-medium',
            item.current === true && 'font-semibold shadow-[inset_0_-2px_0_var(--primary)]',
          )}
        >
          <span className="min-w-0 truncate">{item.term}</span>
          <small className="flex-none font-sans text-[11px] text-muted-foreground">{item.label}</small>
        </li>
      ))}
    </ul>
  );
}
