import { Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { suggestBase } from '@/domain/words/suggest';
import { buttonVariants } from '@/shared/ui/button';
import { GroupDialog } from '@/shared/words/group-dialog';
import type { useReadingWords } from './use-reading-words';
import { WordPanel } from './word-panel';
import type { WordPick } from './word-text';

type ReadingWords = ReturnType<typeof useReadingWords>;

// O código do quadro, baixado à parte: o quadro e, dele, o "Agrupar com…".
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
  const { actions, language, byTerm } = reading;
  const [grouping, setGrouping] = useState(false);
  const anchor = useMemo(() => ({ current: pick.element }), [pick.element]);
  const { term } = entry.word;
  if (grouping) {
    return (
      <GroupDialog
        term={term}
        language={language}
        suggestion={suggestBase(term, language, (other) => byTerm.has(other))}
        open
        onOpenChange={(open) => {
          if (!open) reading.close();
        }}
        source="reading"
        finalFocus={anchor}
      />
    );
  }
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
      onGroup={() => setGrouping(true)}
      dictionary={
        <Link
          to="/palavras/$term"
          params={{ term }}
          search={{ idioma: language }}
          className={buttonVariants({ variant: 'ghost', className: 'ml-auto px-1 underline max-desk:min-h-11' })}
        >
          Ver no dicionário
        </Link>
      }
      anchor={pick.element}
      phone={phone}
      onClose={reading.close}
    />
  );
}
