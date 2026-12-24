import { useQueries, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Play } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import type { Language } from '@/domain/settings';
import type { WordSentences as Page, WordSentence } from '@/domain/words/detail';
import { extractWords } from '@/domain/words/extract';
import { useClip } from '@/shared/audio/use-clip';
import { CardButton } from '@/shared/cards/card-button';
import { useCards } from '@/shared/cards/use-cards';
import { PlayFailure } from '@/shared/components/play-failure';
import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { SectionLabel } from '@/shared/components/section-label';
import { SkeletonBlock, SkeletonStatus } from '@/shared/components/skeleton';
import { useLazyModule } from '@/shared/lib/use-lazy-module';
import { wordKeys } from '@/shared/lib/word-keys';
import { Button } from '@/shared/ui/button';
import { wordSentencesQueryOptions } from '@/shared/words/queries';

// O diálogo do Base UI chega à parte: só aparece ao tirar um card já respondido.
const loadRemoveDialog = () => import('@/shared/cards/remove-cards-dialog');

// A frase com as formas da palavra em destaque.
function Marked({ original, language, terms }: { original: string; language: Language; terms: ReadonlySet<string> }) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const { term, start, end, surface } of extractWords(original, language)) {
    if (!terms.has(term)) continue;
    parts.push(
      original.slice(at, start),
      <mark
        key={start}
        className="bg-transparent font-semibold text-foreground underline decoration-2 underline-offset-4"
      >
        {surface}
      </mark>,
    );
    at = end;
  }
  parts.push(original.slice(at));
  return <>{parts}</>;
}

function Sentence({
  item,
  language,
  terms,
  cards,
}: {
  item: WordSentence;
  language: Language;
  terms: ReadonlySet<string>;
  cards: ReturnType<typeof useCards>;
}) {
  const textId = useId();
  const playable = item.hasAudio && item.startMs !== null && item.endMs !== null && item.endMs > item.startMs;
  const clip = useClip({ id: item.sentenceId, variantId: item.variantId, startMs: item.startMs, endMs: item.endMs });
  return (
    <li className="grid grid-cols-[44px_minmax(0,1fr)] gap-3 border-b border-border py-3">
      <Button
        type="button"
        variant="outline"
        aria-label="Ouvir"
        aria-describedby={textId}
        aria-busy={clip.busy || undefined}
        aria-pressed={clip.playing}
        disabled={!playable}
        data-listen=""
        className="size-11 rounded-full p-0"
        onClick={clip.listen}
      >
        <Play aria-hidden className="size-[17px] fill-current" />
      </Button>
      <div className="min-w-0">
        <p id={textId} lang={language} className="font-read text-[18px] leading-snug break-words">
          <Marked original={item.original} language={language} terms={terms} />
        </p>
        {item.translation !== '' && (
          <p lang={item.translationLanguage} className="font-read text-[14px] text-muted-foreground italic">
            {item.translation}
          </p>
        )}
        {(clip.failed || clip.missing) && <PlayFailure missing={clip.missing} onRetry={clip.retry} className="mt-2" />}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <Link
            to="/textos/$textId"
            params={{ textId: item.textId }}
            className="mt-3.5 flex min-h-8 items-center rounded-md text-[13px] font-semibold underline underline-offset-[3px] max-desk:min-h-11"
          >
            #{String(item.number).padStart(3, '0')} {item.title}
          </Link>
          <CardButton
            compact
            describedBy={textId}
            inCards={item.inCards}
            busy={cards.pending.has(item.sentenceId)}
            failure={cards.failures.get(item.sentenceId) ?? null}
            onAdd={() => void cards.add(item.textId, item.sentenceId)}
            onRemove={() => void cards.remove(item.textId, item.sentenceId)}
          />
        </div>
      </div>
    </li>
  );
}

// As frases onde a palavra aparece, de 5 em 5 (D26). Quem usa dá `key` pela palavra.
export function WordSentences({
  language,
  term,
  terms,
}: {
  language: Language;
  term: string;
  terms: ReadonlySet<string>;
}) {
  const [pages, setPages] = useState(1);
  const queryClient = useQueryClient();
  const queries = useQueries({
    queries: Array.from({ length: pages }, (_, index) => wordSentencesQueryOptions(language, term, index + 1)),
  });
  const [gone, setGone] = useState(false);
  const onMissing = () => {
    setGone(true);
    void queryClient.invalidateQueries({ queryKey: wordKeys.all });
  };
  const cards = useCards((_textId, sentenceIds, inCards) => {
    const changed = new Set(sentenceIds);
    queryClient.setQueriesData<Page>({ queryKey: wordKeys.sentencesOf(language, term) }, (data) =>
      data === undefined
        ? data
        : { ...data, items: data.items.map((item) => (changed.has(item.sentenceId) ? { ...item, inCards } : item)) },
    );
  }, onMissing);
  const removeDialog = useLazyModule(loadRemoveDialog);
  const items = queries.flatMap((query) => query.data?.items ?? []);
  const total = queries[0]?.data?.total;
  const last = queries.at(-1);
  const failed = queries.find((query) => query.isError && query.data === undefined);
  const loading = last?.data === undefined && failed === undefined;
  return (
    <section>
      <SectionLabel>{total === undefined ? 'Frases onde aparece' : `Frases onde aparece · ${total}`}</SectionLabel>
      <ul>
        {items.map((item) => (
          <Sentence key={item.sentenceId} item={item} language={language} terms={terms} cards={cards} />
        ))}
      </ul>
      {gone && (
        <RetryNotice role="alert" className="mt-2">
          <span>Essa frase não existe mais. O texto foi apagado.</span>
        </RetryNotice>
      )}
      {total === 0 && <p className="text-[13.5px] text-muted-foreground">Nenhuma frase nos textos.</p>}
      {failed !== undefined && (
        <RetryNotice role="alert" className="mt-2">
          <span>Não foi possível carregar as frases.</span>
          <RetryButton className="max-desk:min-h-11" onClick={() => void failed.refetch()} />
        </RetryNotice>
      )}
      {loading && items.length === 0 && (
        <SkeletonStatus label="Carregando as frases">
          <SkeletonBlock size="h-16 w-full" />
          <SkeletonBlock size="h-16 w-full" />
        </SkeletonStatus>
      )}
      {total !== undefined && items.length < total && failed === undefined && (
        <div className="grid justify-items-center py-3">
          <Button
            variant="outline"
            className="max-desk:min-h-11"
            aria-disabled={loading || undefined}
            onClick={loading ? undefined : () => setPages(pages + 1)}
          >
            {loading ? 'Carregando…' : 'Mostrar mais frases'}
          </Button>
        </div>
      )}
      {removeDialog.module !== null && (
        <removeDialog.module.RemoveCardsDialog
          open={cards.confirming}
          onConfirm={cards.confirmRemoval}
          onCancel={cards.cancelRemoval}
        />
      )}
      {cards.confirming && removeDialog.failed && (
        <RetryNotice role="alert" className="mt-2">
          <span>Não foi possível abrir. Confira a conexão.</span>
          <RetryButton className="max-desk:min-h-11" onClick={removeDialog.load} />
        </RetryNotice>
      )}
    </section>
  );
}
