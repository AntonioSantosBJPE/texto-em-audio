import type { TodayFresh } from '@/domain/today';
import { SectionLabel } from '@/shared/components/section-label';
import { formatDuration } from '@/shared/lib/format-duration';
import { sentencesLabel } from '@/shared/lib/labels';
import { useKeepFocus } from '@/shared/lib/use-keep-focus';
import { TextRow } from './text-row';

// Spec 4.1, D4: o texto cadastrado por último que ainda não foi estudado.
export function FreshText({ text }: { text: TodayFresh }) {
  const meta = [text.durationMs === null ? null : formatDuration(text.durationMs), sentencesLabel(text.sentenceCount)]
    .filter((part) => part !== null)
    .join(' · ');
  return (
    <section ref={useKeepFocus()}>
      <SectionLabel className="mt-5 mb-2.5 desk:mt-[22px]">Começar</SectionLabel>
      <TextRow text={text}>
        <p className="m-0 font-mono text-[11.5px] font-medium text-muted-foreground">{meta}</p>
      </TextRow>
    </section>
  );
}
