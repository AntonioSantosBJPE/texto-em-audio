import { Palette } from 'lucide-react';
import { useState } from 'react';
import type { VocabularyCount, WordStatus } from '@/domain/words/count';
import { cn } from '@/shared/lib/utils';
import { setWordColorsCookie, WORD_MARK } from '@/shared/lib/word-colors';
import { readWordColors } from '@/shared/lib/word-colors-state';
import { Button } from '@/shared/ui/button';
import { Switch } from '@/shared/ui/switch';

export function useWordColors(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState<boolean>(() => readWordColors());
  return [
    on,
    (next) => {
      setWordColorsCookie(next);
      setOn(next);
    },
  ];
}

const LABEL = 'Cores das palavras';

// No computador, interruptor com o nome; no celular, um botão de ícone.
// `pending`: as palavras ainda não chegaram; o controle guarda o lugar, para nada se mover quando chegarem.
export function WordColorsToggle({
  on,
  onChange,
  pending = false,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  pending?: boolean;
}) {
  return (
    <span className={cn('contents', pending && 'invisible')}>
      <span className="flex items-center gap-2.5 text-[13px] font-semibold whitespace-nowrap max-desk:hidden">
        <Switch checked={on} onCheckedChange={onChange} aria-label={LABEL} />
        <span aria-hidden>{LABEL}</span>
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={LABEL}
        aria-pressed={on}
        onClick={() => onChange(!on)}
        className="size-11 aria-pressed:bg-muted desk:hidden"
      >
        <Palette aria-hidden />
      </Button>
    </span>
  );
}

const LEGEND: readonly { status: WordStatus; name: string }[] = [
  { status: 'new', name: 'nova' },
  { status: 'learning', name: 'aprendendo' },
  { status: 'ignored', name: 'ignorada' },
  { status: 'known', name: 'conhecida' },
];

// "Neste texto": o que cada traço quer dizer e quantas palavras há de cada (grupos contam uma).
export function WordLegend({ count, className }: { count: VocabularyCount; className?: string }) {
  return (
    <section aria-label="Neste texto" className={cn('font-sans', className)}>
      <h2 className="mb-2.5 font-mono text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        Neste texto
      </h2>
      <ul className="m-0 grid list-none grid-cols-2 gap-x-[18px] gap-y-2 p-0 text-sm leading-normal desk:grid-cols-1 desk:gap-3">
        {LEGEND.map(({ status, name }) => (
          <li key={status} className="flex items-center gap-2.5">
            <span aria-hidden className={cn('w-[30px] text-center font-read text-[17px]', WORD_MARK[status])}>
              Aa
            </span>
            {name}
            <b className="ml-auto font-mono text-xs font-semibold">{count[status]}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}
