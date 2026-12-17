import { Link } from '@tanstack/react-router';
import { Play } from 'lucide-react';
import { modeOf, type TodayOther } from '@/domain/today';
import { ModeLink } from '@/shared/components/mode-link';
import { SectionLabel } from '@/shared/components/section-label';
import { NO_ORIGIN } from '@/shared/lib/history-state';
import { listensLabel, numberLabel } from '@/shared/lib/labels';
import { MODE_LABEL, PHASE_INFO } from '@/shared/lib/phases';
import { Badge } from '@/shared/ui/badge';

// D7: até 4 textos em andamento. A linha abre o Detalhe (o título estica o link); o círculo abre o modo da fase, por cima.
export function OthersList({ others }: { others: readonly TodayOther[] }) {
  return (
    <section>
      {/* O protótipo do celular não rotula esta lista: ela segue o destaque; no computador o rótulo aparece. */}
      <SectionLabel className="mt-[22px] mb-2.5 max-desk:sr-only">Outros em andamento</SectionLabel>
      <ul className="m-0 grid list-none gap-2 p-0 max-desk:mt-2">
        {others.map((text) => {
          const mode = modeOf(text.phase);
          const phase = PHASE_INFO[text.phase];
          return (
            <li
              key={text.textId}
              className="relative flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-[11px] transition-colors hover:border-foreground/30 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-ring"
            >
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
                <span className="flex flex-wrap items-center gap-2">
                  <Badge variant={phase.variant}>{phase.label}</Badge>
                  <span className="font-mono text-[11.5px] text-muted-foreground">{listensLabel(text.listens)}</span>
                </span>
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
            </li>
          );
        })}
      </ul>
    </section>
  );
}
