import { Link } from '@tanstack/react-router';
import { plural } from '@/shared/lib/labels';
import { cn } from '@/shared/lib/utils';
import { statusName, WORD_MARK } from '@/shared/lib/word-colors';
import { reach } from './labels';
import { type WordFilters, wordSearchParams } from './search';

import type { WordRow } from './word-list';

export const rowId = (term: string) => `word-row-${term}`;

export function WordRows({
  rows,
  current,
  open,
  filters,
  onOpen,
  resetScroll,
}: {
  rows: readonly WordRow[];
  // A linha marcada: a da palavra aberta, ou a da base dela.
  current: string | null;
  open: string | null;
  filters: WordFilters;
  onOpen: () => void;
  resetScroll: boolean;
}) {
  const search = wordSearchParams(filters);
  return (
    <ul>
      {rows.map((row) => (
        <li key={row.term}>
          <Link
            id={rowId(row.term)}
            to="/palavras/$term"
            params={{ term: row.term }}
            // Da URL na hora do clique: o que acabou de ser digitado já está nela.
            search={(previous) => ({ ...search, ...previous })}
            state={(previous) => ({ ...previous, fromWords: true })}
            onClick={onOpen}
            resetScroll={resetScroll}
            aria-current={current !== row.term ? undefined : open === row.term ? 'page' : 'true'}
            className={cn(
              'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 border-b border-border p-2.5 focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ring',
              current === row.term && 'rounded-[10px] border-transparent bg-card ring-2 ring-foreground ring-inset',
            )}
          >
            <span className="min-w-0 truncate font-read text-[19px] leading-[1.6] font-medium">
              <span className={cn('px-px', WORD_MARK[row.status])}>{row.term}</span>
              {row.forms > 0 && (
                <small className="ml-2 font-mono text-[11px] text-muted-foreground">
                  +{plural(row.forms, 'forma', 'formas')}
                </small>
              )}
            </span>
            <span className="justify-self-end text-xs font-semibold text-muted-foreground">
              {statusName(row.status)}
            </span>
            <span className="truncate text-[13.5px] text-muted-foreground">{row.meaning}</span>
            <span className="justify-self-end font-mono text-[11px] text-muted-foreground">{reach(row)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
