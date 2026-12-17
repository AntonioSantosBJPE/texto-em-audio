import { modeOf, type TodayText } from '@/domain/today';
import { ModeLink } from '@/shared/components/mode-link';
import { SectionLabel } from '@/shared/components/section-label';
import { formatDuration } from '@/shared/lib/format-duration';
import { NO_ORIGIN } from '@/shared/lib/history-state';
import { listensLabel, numberLabel, sentencesLabel } from '@/shared/lib/labels';
import { MODE_LABEL, PHASE_INFO } from '@/shared/lib/phases';

// "Continuar" (o estudado mais recentemente) ou "Começar" (nenhum estudado ainda), com o botão do modo da fase (D5, D6).
export function FocusCard({ kind, text }: { kind: 'continue' | 'start'; text: TodayText }) {
  const mode = modeOf(text.phase);
  const meta = [text.durationMs === null ? null : formatDuration(text.durationMs), sentencesLabel(text.sentenceCount)]
    .filter((part) => part !== null)
    .join(' · ');
  return (
    <section>
      <SectionLabel className="mt-5 mb-2.5 desk:mt-[22px]">
        {kind === 'continue' ? 'Continuar' : 'Começar'}
      </SectionLabel>
      <div className="grid gap-3 rounded-2xl bg-foreground p-4 text-background desk:gap-[22px] desk:rounded-[18px] desk:p-6">
        <div>
          <p className="m-0 font-mono text-[11px] font-medium tracking-[0.05em] uppercase opacity-70">
            #{numberLabel(text.number)} · {PHASE_INFO[text.phase].label} · {listensLabel(text.listens)}
          </p>
          <h3 className="mt-0.5 mb-0 font-read text-[22px] leading-[1.2] font-medium [overflow-wrap:anywhere] desk:text-[30px]">
            {text.title}
          </h3>
        </div>
        <div className="flex items-center justify-between gap-2.5">
          <span className="font-mono text-xs font-medium opacity-70">{meta}</span>
          <ModeLink
            mode={mode}
            textId={text.textId}
            variante={undefined}
            origin={NO_ORIGIN}
            playIcon
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-primary pr-[18px] pl-3.5 text-sm font-semibold text-primary-foreground hover:bg-[color-mix(in_oklab,var(--primary)_88%,black)] desk:h-[46px] desk:pr-[22px] desk:pl-[18px] [&_svg]:size-4"
          >
            {MODE_LABEL[mode]}
          </ModeLink>
        </div>
      </div>
    </section>
  );
}
