import type { WordEvent } from '@/domain/words/detail';
import { statusName } from '@/shared/lib/word-colors';

export type HistoryLine = { key: string; text: string; at: string; source: WordEvent['source'] };

export const SOURCE_LABELS: Record<WordEvent['source'], string> = {
  triage: 'triagem',
  reading: 'leitura',
  words: 'Palavras',
};

// Os eventos da palavra `term` (do mais novo ao mais velho) como linhas. Formas agrupadas ou separadas de uma vez (mesmo
// minuto, mesma tela) viram uma linha só.
export function historyLines(events: readonly WordEvent[], term: string): HistoryLine[] {
  const lines: (HistoryLine & { group: string | null; forms: string[] })[] = [];
  for (const event of events) {
    const own = event.term === term;
    const verb = event.kind === 'group' ? 'agrupada' : 'separada';
    const group = event.kind === 'status' || own ? null : `${event.kind} ${event.source} ${event.at.slice(0, 16)}`;
    const last = lines.at(-1);
    if (group !== null && last?.group === group) {
      last.forms.push(event.term);
      last.text = `${verb}: ${last.forms.join(', ')}`;
      continue;
    }
    let text: string;
    if (event.kind === 'status') text = `${statusName(event.from)} → ${statusName(event.to)}`;
    else if (own) text = `${verb} ${event.kind === 'group' ? 'com' : 'de'} ${event.baseTerm ?? ''}`;
    else text = `${verb}: ${event.term}`;
    lines.push({
      key: `${lines.length} ${event.at}`,
      text,
      at: event.at,
      source: event.source,
      group,
      forms: [event.term],
    });
  }
  return lines.map(({ group: _group, forms: _forms, ...line }) => line);
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// "03 dez", no fuso do aparelho.
export function shortDate(iso: string): string {
  const date = new Date(iso);
  return `${String(date.getDate()).padStart(2, '0')} ${MONTHS[date.getMonth()]}`;
}
