import { Link } from '@tanstack/react-router';
import { Play } from 'lucide-react';
import type { ReactNode } from 'react';
import { modeOf, type TodayOther } from '@/domain/today';
import { ModeLink } from '@/shared/components/mode-link';
import { NO_ORIGIN } from '@/shared/lib/history-state';
import { numberLabel } from '@/shared/lib/labels';
import { MODE_LABEL } from '@/shared/lib/phases';

type RowText = Pick<TodayOther, 'textId' | 'number' | 'title' | 'phase'>;

// A linha de um texto na Hoje: a linha abre o Detalhe (o título estica o link); o círculo abre o modo da fase, por cima.
export function TextRow({ text, children }: { text: RowText; children: ReactNode }) {
  const mode = modeOf(text.phase);
  return (
    <div className="relative flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-[11px] transition-colors hover:border-foreground/30 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-ring">
      <span className="font-mono text-xs font-semibold text-muted-foreground">{numberLabel(text.number)}</span>
      <div className="min-w-0 flex-1">
        <h3 className="m-0 mb-1 font-read text-base leading-[1.2] font-medium [overflow-wrap:anywhere]">
          <Link
            to="/textos/$textId"
            params={{ textId: text.textId }}
            className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-[inherit] after:content-['']"
          >
            {text.title}
          </Link>
        </h3>
        {children}
      </div>
      <ModeLink
        mode={mode}
        textId={text.textId}
        variante={undefined}
        origin={NO_ORIGIN}
        className="relative z-10 grid size-[34px] shrink-0 place-items-center rounded-full border border-border text-foreground outline-none after:absolute after:-inset-[6px] after:content-[''] hover:bg-muted focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Play aria-hidden className="size-3.5 fill-current" />
        <span className="sr-only">
          {MODE_LABEL[mode]} {text.title}
        </span>
      </ModeLink>
    </div>
  );
}
