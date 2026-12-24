import { useQuery } from '@tanstack/react-query';
import { Link, useRouter, useRouterState } from '@tanstack/react-router';
import { Check, ChevronLeft, ExternalLink, Merge } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Language } from '@/domain/settings';
import type { WordStatus } from '@/domain/words/count';
import { normalizeTerm } from '@/domain/words/extract';
import { MEANING_MAX, NOTE_MAX, type WordOp } from '@/domain/words/ops';
import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { SectionLabel } from '@/shared/components/section-label';
import { plural } from '@/shared/lib/labels';
import { LANGUAGE_LABELS } from '@/shared/lib/language-labels';
import { useFocusKeys } from '@/shared/lib/use-focus-keys';
import { useLazyModule } from '@/shared/lib/use-lazy-module';
import { cn } from '@/shared/lib/utils';
import { Button, buttonVariants } from '@/shared/ui/button';
import { Kbd } from '@/shared/ui/kbd';
import { MeaningField } from '@/shared/words/meaning-field';
import { wordDetailQueryOptions } from '@/shared/words/queries';
import { StatusChoice } from '@/shared/words/status-choice';
import { useLiveWords, usePendingWords, useWordActions, useWordFailures } from '@/shared/words/use-words';
import { WordNotices } from '@/shared/words/word-notices';
import { dictionaryLinks } from './dictionaries';
import { historyLines, SOURCE_LABELS, shortDate } from './history';

import { parseWordSearch, wordSearchParams } from './search';
import { useIsOneColumn } from './use-one-column';
import type { DictionaryWord } from './word-list';
import { WordSentences } from './word-sentences';
import { useWordsView } from './words-context';

const loadGroupDialog = () => import('@/shared/words/group-dialog');

const KEY_STATUS: readonly WordStatus[] = ['new', 'learning', 'known', 'ignored'];

const touches = (op: WordOp, term: string) =>
  op.kind === 'status' ? op.terms.includes(term) : op.term === term || (op.kind === 'group' && op.baseTerm === term);

// Volta à lista com a busca e os filtros que a tela tem.
function BackToWords() {
  const router = useRouter();
  const fromList = useRouterState({ select: (state) => (state.location.state as { fromWords?: boolean }).fromWords });
  return (
    <Link
      to="/palavras"
      search={(previous) => wordSearchParams(parseWordSearch(previous))}
      onClick={(event) => {
        const plain = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
        if (!plain || !fromList) return;
        event.preventDefault();
        router.history.back();
      }}
      className="-ml-1 flex w-fit min-h-11 items-center gap-1 rounded-md px-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground words:hidden"
    >
      <ChevronLeft aria-hidden className="size-4" />
      Palavras
    </Link>
  );
}

export function WordDetailPage({ term: typed }: { term: string }) {
  const { language, words } = useWordsView();
  const term = normalizeTerm(typed, language);
  const word = words.find((item) => item.term === term);
  // A recusa chega antes de a releitura tirar a palavra, e o aviso do detalhe sai com ele: aqui fica anotado.
  const { failures } = useWordFailures();
  const lost = useRef<string | null>(null);
  if (failures.some((op) => touches(op, term))) lost.current = term;
  if (word === undefined) {
    return (
      <div className="grid justify-items-start gap-2.5">
        <BackToWords />
        <h1 className="sr-only words:hidden">{term}</h1>
        <p role="alert" className="max-w-full text-sm [overflow-wrap:anywhere]">
          A palavra “{term}” não está no dicionário.{lost.current === term && ' A sua escolha não foi salva.'}
        </p>
        <Link
          to="/palavras"
          search={(previous) => wordSearchParams(parseWordSearch(previous))}
          className={cn(buttonVariants({ variant: 'outline' }), 'max-words:hidden')}
        >
          Voltar à lista
        </Link>
      </div>
    );
  }
  // Trocar de palavra recomeça a tela: campo, páginas de frases e diálogo são dela.
  return <Detail key={`${language} ${term}`} language={language} word={word} words={words} />;
}

function Detail({
  language,
  word,
  words,
}: {
  language: Language;
  word: DictionaryWord;
  words: readonly DictionaryWord[];
}) {
  const { term } = word;
  const unit = (word.baseTerm === null ? undefined : words.find((item) => item.term === word.baseTerm)) ?? word;
  const forms = useMemo(() => words.filter((item) => item.baseTerm === term), [words, term]);
  const terms = useMemo(() => new Set([term, ...forms.map((form) => form.term)]), [term, forms]);

  const detail = useQuery(wordDetailQueryOptions(language, term));
  // A anotação é da base: a forma a lê de lá.
  const unitDetail = useQuery({ ...wordDetailQueryOptions(language, unit.term), enabled: unit.term !== term });
  const source = unit.term === term ? detail : unitDetail;
  const found = detail.data?.status === 'found' ? detail.data : null;
  // A base criada agora ainda não está no servidor: a anotação dela é vazia.
  const serverNote = source.data === undefined ? null : source.data.status === 'found' ? source.data.word.note : '';
  const noteWords = useMemo(() => [{ ...unit, note: serverNote ?? '' }], [unit, serverNote]);
  const note = useLiveWords({ mark: source.data?.mark ?? 0, language, words: noteWords })[0]?.note ?? '';

  const actions = useWordActions(language, 'words');
  const [touched, setTouched] = useState(false);
  const pending = usePendingWords();
  const { failures } = useWordFailures();
  const mine = (op: WordOp) => touches(op, term) || touches(op, unit.term);
  const saved = touched && !pending.some(mine) && !failures.some(mine);
  const setStatus = (status: WordStatus) => {
    if (status === word.status) return;
    setTouched(true);
    actions.setStatus(term, status);
  };
  useFocusKeys(Object.fromEntries(KEY_STATUS.map((status, index) => [String(index + 1), () => setStatus(status)])), {
    extraBlockSelector: '[role="menu"]',
  });

  const dialog = useLazyModule(loadGroupDialog);
  const [grouping, setGrouping] = useState(false);
  const groupButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const oneColumn = useIsOneColumn();
  // Em uma coluna a lista, que tem o título da tela, some: o da palavra é o da página.
  const Heading = oneColumn ? 'h1' : 'h2';
  // O foco vai para o título quando a lista some, ou quando quem o tinha saiu da tela ("forma de x", outra tela). Aberta
  // pela lista ao lado, ele fica nela.
  useEffect(() => {
    if (oneColumn || document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [oneColumn]);

  const lines = found === null ? [] : historyLines(found.history, term);
  const links = dictionaryLinks(language, term);
  const texts = found?.texts ?? word.texts;
  const sentences = found?.sentences ?? word.sentences;

  return (
    <article className="@container min-w-0">
      <BackToWords />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Heading
            ref={heading}
            tabIndex={-1}
            lang={language}
            className="font-read text-[40px] leading-tight font-medium break-words outline-none"
          >
            {term}
          </Heading>
          <p className="font-mono text-xs text-muted-foreground">
            {LANGUAGE_LABELS[language].toLocaleLowerCase('pt-BR')} · {plural(texts, 'texto', 'textos')} ·{' '}
            {plural(sentences, 'frase', 'frases')}
          </p>
          {word.baseTerm !== null && (
            <p className="mt-1 text-[13.5px]">
              forma de{' '}
              <Link
                to="/palavras/$term"
                params={{ term: word.baseTerm }}
                search={(previous) => previous}
                resetScroll={oneColumn}
                className="rounded-sm font-semibold underline underline-offset-[3px]"
              >
                {word.baseTerm}
              </Link>
            </p>
          )}
        </div>
        <p role="status" className="flex shrink-0 items-center gap-1 pt-2 font-mono text-xs text-muted-foreground">
          {saved && (
            <>
              <Check aria-hidden className="size-4" />
              salvo
            </>
          )}
        </p>
      </div>

      <StatusChoice value={word.status} onChange={setStatus} className="mt-3.5 @min-[460px]:grid-cols-4" />
      <p className="mt-2 text-[13px] text-muted-foreground max-desk:hidden">
        <Kbd>1</Kbd> <Kbd>2</Kbd> <Kbd>3</Kbd> <Kbd>4</Kbd> mudam o status · <Kbd>↑</Kbd> <Kbd>↓</Kbd> mudam de palavra
      </p>
      <WordNotices />

      <SectionLabel>Significado</SectionLabel>
      <MeaningField
        term={unit.term}
        value={unit.meaning}
        onSave={(value) => {
          setTouched(true);
          actions.setMeaning(unit.term, value);
        }}
        maxLength={MEANING_MAX}
        label="Significado"
      />
      <SectionLabel>Anotação</SectionLabel>
      {serverNote !== null ? (
        <MeaningField
          term={unit.term}
          value={note}
          onSave={(value) => {
            setTouched(true);
            actions.setNote(unit.term, value);
          }}
          maxLength={NOTE_MAX}
          label="Anotação"
          multiline
        />
      ) : source.isError ? (
        <RetryNotice role="alert">
          <span>Não foi possível carregar a anotação.</span>
          <RetryButton className="max-desk:min-h-11" onClick={() => void source.refetch()} />
        </RetryNotice>
      ) : (
        <p className="text-[13.5px] text-muted-foreground">Carregando…</p>
      )}

      <WordSentences language={language} term={term} terms={terms} />

      <div className="mt-2 grid gap-x-7 @min-[460px]:grid-cols-2 @min-[460px]:items-start">
        <div>
          <section>
            <SectionLabel>Formas</SectionLabel>
            <ul className="grid gap-1.5">
              {(word.baseTerm === null ? forms : [word]).map((form) => (
                <li
                  key={form.term}
                  className="flex min-h-11 items-center justify-between gap-2 rounded-[10px] border border-border bg-card px-3"
                >
                  <span lang={language} className="min-w-0 font-read text-[17px] break-words">
                    {form.term}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="underline max-desk:min-h-11"
                    aria-label={`Separar ${form.term}`}
                    onClick={() => {
                      setTouched(true);
                      actions.ungroup(form.term);
                      groupButton.current?.focus();
                    }}
                  >
                    Separar
                  </Button>
                </li>
              ))}
            </ul>
            <Button
              ref={groupButton}
              type="button"
              variant="outline"
              className="mt-1.5 w-full max-desk:min-h-11"
              aria-busy={(grouping && dialog.loading) || undefined}
              onClick={() => {
                setGrouping(true);
                if (dialog.failed) dialog.load();
              }}
            >
              <Merge aria-hidden />
              Agrupar com…
            </Button>
            {grouping && dialog.failed && (
              <RetryNotice role="alert" className="mt-2">
                <span>Não foi possível abrir. Confira a conexão.</span>
                <RetryButton className="max-desk:min-h-11" onClick={dialog.load} />
              </RetryNotice>
            )}
            {dialog.module !== null && (
              <dialog.module.GroupDialog
                term={term}
                language={language}
                suggestion={null}
                open={grouping}
                onOpenChange={setGrouping}
                source="words"
                finalFocus={groupButton}
              />
            )}
          </section>
          {links.length > 0 && (
            <section>
              <SectionLabel>Dicionários</SectionLabel>
              <div className="flex flex-wrap gap-2">
                {links.map((link) => (
                  <a
                    key={link.name}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(buttonVariants({ variant: 'outline' }), 'max-desk:min-h-11')}
                  >
                    {link.name}
                    <ExternalLink aria-hidden />
                    <span className="sr-only"> (abre em nova aba)</span>
                  </a>
                ))}
              </div>
            </section>
          )}
        </div>
        {lines.length > 0 && (
          <section>
            <SectionLabel>Histórico</SectionLabel>
            <ul>
              {lines.map((line) => (
                <li key={line.key} className="border-l-2 border-border py-1.5 pl-3 text-[13.5px]">
                  {line.text}
                  <small className="block font-mono text-[11px] text-muted-foreground">
                    {shortDate(line.at)} · {SOURCE_LABELS[line.source]}
                  </small>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </article>
  );
}
