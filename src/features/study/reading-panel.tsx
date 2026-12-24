import type { useReadingWords } from './use-reading-words';
import { WordPanel } from './word-panel';
import type { WordPick } from './word-text';

type ReadingWords = ReturnType<typeof useReadingWords>;

// O código do quadro, baixado à parte.
export function ReadingPanel({
  reading,
  pick,
  entry,
  phone,
  listenBlocked,
  onListen,
}: {
  reading: ReadingWords;
  pick: WordPick;
  entry: NonNullable<ReturnType<ReadingWords['entry']>>;
  phone: boolean;
  listenBlocked: string | null;
  onListen: () => void;
}) {
  const { actions } = reading;
  const { term } = entry.word;
  return (
    <WordPanel
      word={entry.word}
      unit={entry.unit}
      times={entry.times}
      texts={entry.texts}
      onStatus={(status) => actions.setStatus(term, status)}
      onMeaning={(value) => actions.setMeaning(term, value)}
      listenBlocked={listenBlocked}
      onListen={onListen}
      anchor={pick.element}
      phone={phone}
      onClose={reading.close}
    />
  );
}
