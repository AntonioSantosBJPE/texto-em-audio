import type { ProgressData } from '@/domain/progress/contract';
import type { ProgressSummary } from '@/domain/progress/summary';
import { StatusBar } from '@/shared/components/status-bar';
import { dayWithYear, formatAudio, formatStudy } from './format';

// A faixa da tag (D15): o que dela já foi concluído e conhecido.
export function TagBand({ data, summary }: { data: ProgressData; summary: ProgressSummary }) {
  const { completedTexts, totalTexts } = summary.totals;
  const { percent } = data.words;
  return (
    <section
      aria-label={`Tag ${data.tag ?? ''}`}
      className="grid items-center gap-x-[18px] gap-y-1 rounded-[14px] border border-border bg-card px-[18px] py-3 desk:grid-cols-[auto_minmax(0,1fr)]"
    >
      <p className="font-read text-[19px] font-medium">
        {completedTexts}/{totalTexts} textos concluídos
        {percent !== null && ` · ${percent}% das palavras conhecidas`}
      </p>
      <StatusBar segments={[{ key: 'done', value: completedTexts, className: 'fill-foreground' }]} total={totalTexts} />
      {/* D17: a revisão de cards não é de texto nenhum, então não entra na conta da tag. */}
      <p className="text-[13px] text-muted-foreground desk:col-span-2">
        Tempo de estudo sem o tempo de revisão de cards.
      </p>
    </section>
  );
}

function wordsNote({ now, change, historyStart }: ProgressSummary['words']): string {
  if (historyStart === null && now === 0) return 'nenhuma marcada';
  // D11: em "Tudo" não há de onde contar; diz desde quando há histórico.
  if (change === null) return historyStart === null ? 'sem histórico' : `desde ${dayWithYear(historyStart)}`;
  return `${change < 0 ? '−' : '+'}${Math.abs(change)} no período`;
}

export function ProgressNumbers({ summary }: { summary: ProgressSummary }) {
  const { totals, words } = summary;
  const tiles = [
    ['Tempo de estudo', formatStudy(totals.minutes), `média ${totals.averageMinutes} min/dia`],
    ['Escutas', String(totals.listens), 'áudio completo'],
    ['Horas de áudio', formatAudio(totals.audioMs), 'das escutas'],
    ['Palavras conhecidas', String(words.now), wordsNote(words)],
    ['Textos concluídos', String(totals.completedTexts), `de ${totals.totalTexts} textos`],
  ] as const;
  return (
    <ul aria-label="Números" className="grid grid-cols-2 gap-2 desk:grid-cols-5 desk:gap-2.5">
      {tiles.map(([label, value, note]) => (
        <li
          key={label}
          className="min-h-24 min-w-0 rounded-[14px] border border-border bg-card px-3 py-3 max-desk:last:col-span-2 desk:h-[108px] desk:px-3.5 desk:pt-3.5"
        >
          <span className="block font-mono text-[11px] leading-tight font-semibold tracking-[0.06em] text-muted-foreground uppercase">
            {label}
          </span>
          <b className="my-1 block font-read text-2xl leading-[1.1] font-medium tracking-tight whitespace-nowrap desk:mt-2 desk:text-3xl">
            {value}
          </b>
          <span className="block font-mono text-[11.5px] font-medium text-muted-foreground">{note}</span>
        </li>
      ))}
    </ul>
  );
}
