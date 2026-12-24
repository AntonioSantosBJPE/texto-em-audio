import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import type { TopText } from '@/domain/progress/contract';
import { numberLabel } from '@/shared/lib/labels';
import { PHASE_INFO } from '@/shared/lib/phases';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/ui/badge';
import { ASIDE_TEXT, Missing, Panel } from './panel';

// D14: cinco no celular; o servidor manda até sete.
const PHONE_LIMIT = 5;

export function TopTexts({ texts }: { texts: readonly TopText[] }) {
  const most = Math.max(1, ...texts.map((text) => text.listens));
  return (
    <Panel title="Textos mais ouvidos" aside={<span className={ASIDE_TEXT}>escutas no período</span>}>
      {texts.length === 0 ? (
        <Missing>Nenhum áudio ouvido neste período.</Missing>
      ) : (
        <ol>
          {texts.map((text, index) => (
            <li
              key={text.textId}
              className={cn(
                'border-b border-border last:border-0',
                index === PHONE_LIMIT - 1 && 'max-desk:border-0',
                index >= PHONE_LIMIT && 'max-desk:hidden',
              )}
            >
              <Link
                to="/textos/$textId"
                params={{ textId: text.textId }}
                className="grid min-h-11 grid-cols-[30px_minmax(0,1fr)_auto_16px] items-center gap-3 rounded-md py-[9px] desk:grid-cols-[30px_minmax(0,1fr)_180px_44px_16px]"
              >
                <span className="font-mono text-[12.5px] font-semibold text-muted-foreground">
                  {numberLabel(text.number)}
                </span>
                <span className="grid min-w-0 justify-items-start gap-1">
                  <span className="max-w-full truncate font-read text-base leading-tight font-medium">
                    {text.title}
                  </span>
                  <Badge variant={PHASE_INFO[text.phase].variant}>{PHASE_INFO[text.phase].label}</Badge>
                </span>
                {/* Parte do mais ouvido; o número ao lado diz o valor. */}
                <svg aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-muted max-desk:hidden">
                  <rect width={`${(text.listens / most) * 100}%`} height="100%" className="fill-foreground/55" />
                </svg>
                <span className="text-right font-mono text-[12.5px] font-semibold">
                  {text.listens}
                  <span className="sr-only">{text.listens === 1 ? ' escuta' : ' escutas'}</span>
                </span>
                <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
