import { Link } from '@tanstack/react-router';
import { Copy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { suggestBase } from '@/domain/words/suggest';
import { CardButton } from '@/shared/cards/card-button';
import { cn } from '@/shared/lib/utils';
import { buttonVariants } from '@/shared/ui/button';
import { GroupDialog } from '@/shared/words/group-dialog';
import type { useReadingWords } from './use-reading-words';
import type { SentenceCards } from './use-study-cards';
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
  cards,
}: {
  reading: ReadingWords;
  pick: WordPick;
  entry: NonNullable<ReturnType<ReadingWords['entry']>>;
  phone: boolean;
  listenBlocked: string | null;
  onListen: () => void;
  cards: SentenceCards;
}) {
  const { actions, language, byTerm } = reading;
  const [grouping, setGrouping] = useState(false);
  // A oferta nasce da escolha de "Aprendendo" neste quadro, e só numa frase que ainda não estava nos cards (D4).
  const [offered, setOffered] = useState(false);
  // O lugar dela é guardado desde a abertura: nada no quadro se move quando ela aparece.
  const [slot] = useState(() => !cards.inCards);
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
      onStatus={(status) => {
        actions.setStatus(term, status);
        setOffered(status === 'learning' && (offered || !cards.inCards));
      }}
      cards={
        slot ? (
          // Invisível até a escolha: ocupa exatamente o lugar que o botão vai ter.
          <CardButton
            inCards={cards.inCards}
            busy={cards.busy}
            failure={cards.failure}
            onAdd={cards.add}
            labels={{ add: 'Adicionar a frase aos cards', added: 'Frase nos cards' }}
            icon={Copy}
            className={cn('mt-2.5 [&>button]:w-full', !offered && 'invisible')}
          />
        ) : undefined
      }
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
