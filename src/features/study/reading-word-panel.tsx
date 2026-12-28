import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { useLazyModule } from '@/shared/lib/use-lazy-module';
import { useIsPhone } from '@/shared/lib/use-phone';
import { marksOf } from './reading-words';
import type { useReadingWords } from './use-reading-words';
import type { SentenceCards } from './use-study-cards';
import { pickedWord, WordText } from './word-text';

type ReadingWords = ReturnType<typeof useReadingWords>;

// O quadro baixa à parte, já ao abrir a tela; `importer` fica fora do componente para ser estável.
const importPanel = () => import('./reading-panel');

// O quadro da palavra clicada, quando há uma. Ele não abre antes de o código chegar, e o áudio segue.
export function ReadingWordPanel({
  reading,
  listenBlocked,
  onListen,
  cards,
}: {
  reading: ReadingWords;
  // Por que não dá para ouvir a frase da palavra, se não dá.
  listenBlocked: (sentence: number) => string | null;
  onListen: (sentence: number) => void;
  // Os cards da frase em que a palavra foi tocada.
  cards: (sentence: number) => SentenceCards;
}) {
  const phone = useIsPhone();
  const { module, failed, load } = useLazyModule(importPanel);
  const { pick } = reading;
  const entry = pick === null ? null : reading.entry(pick.term);
  if (pick === null || entry === null) return null;
  if (module === null) {
    return failed ? (
      <RetryNotice role="alert" className="fixed inset-x-3 bottom-24 z-50 mx-auto max-w-md bg-card">
        <span>Não foi possível abrir o quadro da palavra.</span>
        <RetryButton type="button" onClick={load} />
      </RetryNotice>
    ) : null;
  }
  return (
    <module.ReadingPanel
      key={`${pick.sentence}:${pick.at}`}
      reading={reading}
      pick={pick}
      entry={entry}
      phone={phone}
      listenBlocked={listenBlocked(pick.sentence)}
      onListen={() => onListen(pick.sentence)}
      cards={cards(pick.sentence)}
    />
  );
}

// A frase grande do Desvendar com as palavras coloridas; todas entram no Tab.
export function SentenceWords({ reading, index, text }: { reading: ReadingWords; index: number; text: string }) {
  const tokens = reading.tokens[index] ?? [];
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: um ouvinte para as palavras, que são os botões
    <span
      data-line={index}
      onClick={(event) => {
        const word = pickedWord(event.target);
        if (word !== null) reading.open(word);
      }}
      onKeyDown={(event) => {
        const word = event.key === 'Enter' ? pickedWord(event.target) : null;
        if (word === null) return;
        event.preventDefault();
        reading.open(word);
      }}
    >
      <WordText
        text={text}
        tokens={tokens}
        marks={marksOf(tokens, reading.byTerm)}
        tabbable
        openAt={reading.pick?.sentence === index ? reading.pick.at : null}
      />
    </span>
  );
}

// Sem as palavras a leitura segue sem cores; a falha só avisa.
export function ReadingWordsFailure({ reading, className }: { reading: ReadingWords; className?: string }) {
  if (!reading.failed) return null;
  return (
    <RetryNotice role="alert" className={className}>
      <span>Não foi possível carregar as cores das palavras.</span>
      <RetryButton type="button" onClick={reading.retry} />
    </RetryNotice>
  );
}
