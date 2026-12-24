import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { BookOpen, Search } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef } from 'react';
import type { Language } from '@/domain/settings';
import { normalizeTerm } from '@/domain/words/extract';
import { EmptyPanel } from '@/shared/components/empty-panel';
import { SearchField } from '@/shared/components/search-field';
import { LANGUAGE_LABELS } from '@/shared/lib/language-labels';
import { useFocusKeys } from '@/shared/lib/use-focus-keys';
import { cn } from '@/shared/lib/utils';
import { Button, buttonVariants } from '@/shared/ui/button';
import { dictionaryQueryOptions } from '@/shared/words/queries';
import { useLiveWords } from '@/shared/words/use-words';
import { startWordDelivery } from '@/shared/words/word-delivery';
import { PAGE_SIZE, QUERY_MAX } from './search';
import { useIsOneColumn } from './use-one-column';
import { useWordSearch, type WordSearch } from './use-word-search';
import { VocabularySummary } from './vocabulary-summary';
import { StatusFilter, WordMenus } from './word-controls';
import { filterWords, wordCounts, wordRows } from './word-list';
import { rowId, WordRows } from './word-rows';
import { WordsContext } from './words-context';
import { WordsTitle } from './words-states';

const LIST_ID = 'word-list';

// A casca de /palavras: a lista à esquerda e a palavra aberta à direita; no celular, uma de cada vez.
export function WordsPage({ userId, children }: { userId: string; children: ReactNode }) {
  const search = useWordSearch();
  const { term } = useParams({ strict: false });
  const { data } = useSuspenseQuery(dictionaryQueryOptions(search.filters.language ?? undefined));
  const open = term === undefined ? null : normalizeTerm(term, data.language);
  const words = useLiveWords(data);
  const rows = useMemo(() => wordRows(words), [words]);
  const view = useMemo(() => ({ language: data.language, words }), [data.language, words]);
  // A palavra aberta pode ser ou virar forma, e forma não tem linha: a lista responde pela base.
  const unit = open === null ? null : (words.find((item) => item.term === open)?.baseTerm ?? open);
  useEffect(() => {
    startWordDelivery(userId);
  }, [userId]);

  if (data.languages.length === 0 && words.length === 0) {
    return (
      <div className="grid gap-[18px]">
        <WordsTitle />
        <EmptyPanel
          icon={<BookOpen className="size-5" aria-hidden />}
          title="Nenhuma palavra ainda"
          note="As palavras aparecem aqui quando você salva um texto."
        >
          <Link to="/textos" className={cn(buttonVariants(), 'max-desk:min-h-11')}>
            Ir para Textos
          </Link>
        </EmptyPanel>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] words:grid-cols-[minmax(300px,min(390px,42%))_minmax(0,1fr)] words:items-start words:gap-8">
      <section
        id={LIST_ID}
        tabIndex={-1}
        aria-label="Lista de palavras"
        className={cn(
          'grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 outline-none words:border-r words:border-border words:pr-6',
          open !== null && 'max-words:hidden',
        )}
      >
        <List search={search} data={data} rows={rows} open={open} unit={unit} />
      </section>
      {/* Em duas colunas a palavra fica à vista, com rolagem própria, enquanto a lista anda. A `key` volta ao topo dela. */}
      <div
        key={open}
        className={cn(
          'min-w-0 words:sticky words:top-4 words:max-h-[calc(100dvh-2rem)] words:overflow-y-auto words:overscroll-contain words:px-1',
          open === null && 'max-words:hidden',
        )}
      >
        <WordsContext value={view}>{children}</WordsContext>
      </div>
    </div>
  );
}

function List({
  search,
  data,
  rows,
  open,
  unit,
}: {
  search: WordSearch;
  data: { language: Language; languages: readonly Language[]; tags: readonly string[] };
  rows: ReturnType<typeof wordRows>;
  open: string | null;
  // A linha que responde por ela.
  unit: string | null;
}) {
  const { filters } = search;
  const { language, languages, tags } = data;
  const counts = useMemo(() => wordCounts(rows), [rows]);
  const found = useMemo(() => filterWords(rows, { ...filters }, language, tags), [rows, filters, language, tags]);
  const shown = found.slice(0, filters.shown);

  // ↑ e ↓ andam na lista filtrada, sem entrada nova no histórico. A palavra que saiu do filtro (mudou de status) deixa a
  // posição dela como ponto de partida.
  const navigate = useNavigate();
  const position = useRef(0);
  const at = found.findIndex((row) => row.term === unit);
  if (at !== -1) position.current = at;
  const move = (step: 1 | -1) => {
    if (open === null) return;
    const next = at === -1 ? position.current + (step === 1 ? 0 : -1) : at + step;
    const row = found[next];
    if (row === undefined) return;
    search.flush();
    void navigate({
      to: '/palavras/$term',
      params: { term: row.term },
      search: (previous) => previous,
      replace: true,
      state: true,
      // Em duas colunas a lista fica onde está; em uma, a palavra abre no topo.
      resetScroll: oneColumn,
    });
    if (next >= filters.shown) search.showMore();
    document.getElementById(rowId(row.term))?.scrollIntoView?.({ block: 'nearest' });
  };
  useFocusKeys(
    { '/': () => search.inputRef.current?.focus(), arrowup: () => move(-1), arrowdown: () => move(1) },
    { extraBlockSelector: '[role="menu"]' },
  );

  // Em uma coluna a lista volta a aparecer ao fechar a palavra: o foco vai para a linha dela.
  const oneColumn = useIsOneColumn();
  const previous = useRef(unit);
  useEffect(() => {
    const was = previous.current;
    previous.current = unit;
    if (!oneColumn || unit !== null || was === null) return;
    // Sem a linha (filtrada ou ainda não mostrada), a própria lista.
    (document.getElementById(rowId(was)) ?? document.getElementById(LIST_ID))?.focus();
  }, [unit, oneColumn]);

  // "Mostrar mais" sai da tela quando não sobra nada: o foco vai para a primeira linha que ele trouxe.
  const focusFrom = useRef<number | null>(null);
  useEffect(() => {
    const at = focusFrom.current;
    if (at === null || shown.length <= at) return;
    focusFrom.current = null;
    const row = shown[at];
    if (row !== undefined) document.getElementById(rowId(row.term))?.focus();
  }, [shown]);

  const filtered = filters.query !== '' || filters.status !== null || filters.tag !== null;

  return (
    <>
      <WordsTitle />
      <VocabularySummary counts={counts} />
      <SearchField
        label="Buscar palavra ou significado"
        placeholder="Buscar palavra ou significado"
        name="q"
        hint="/"
        maxLength={QUERY_MAX}
        value={search.text}
        inputRef={search.inputRef}
        onChange={search.type}
        onSubmit={() => search.commit()}
        onClear={search.clearSearch}
      />
      <StatusFilter status={filters.status} counts={counts} onChange={(status) => search.change({ status })} />
      <WordMenus
        tag={filters.tag}
        tags={tags}
        language={language}
        languages={languages}
        order={filters.order}
        onTag={(tag) => search.change({ tag })}
        onLanguage={search.changeLanguage}
        onOrder={(order) => search.change({ order })}
      />
      <p role="status" className="sr-only">
        {filtered ? `${found.length} de ${rows.length} palavras` : ''}
      </p>
      {rows.length === 0 ? (
        <EmptyPanel
          icon={<BookOpen className="size-5" aria-hidden />}
          title={`Nenhuma palavra em ${LANGUAGE_LABELS[language].toLocaleLowerCase('pt-BR')}`}
          note="Escolha outro idioma acima."
        />
      ) : found.length === 0 ? (
        <EmptyPanel
          icon={<Search className="size-5" aria-hidden />}
          title={filters.query === '' ? 'Nada encontrado' : `Nada encontrado para “${filters.query}”`}
          note="Tente outra palavra ou mude os filtros."
        >
          <Button variant="outline" size="sm" className="max-desk:h-11" onClick={search.clearAll}>
            Limpar busca e filtros
          </Button>
        </EmptyPanel>
      ) : (
        <div>
          <WordRows
            rows={shown}
            current={unit}
            open={open}
            filters={filters}
            onOpen={search.flush}
            resetScroll={oneColumn}
          />
          <div className="grid justify-items-center gap-1 py-3.5">
            {shown.length < found.length && (
              <Button
                variant="outline"
                className="max-desk:min-h-11"
                onClick={() => {
                  focusFrom.current = shown.length;
                  search.showMore();
                }}
              >
                Mostrar mais
              </Button>
            )}
            {found.length > PAGE_SIZE && (
              <span className="font-mono text-xs text-muted-foreground">
                {shown.length} de {found.length}
              </span>
            )}
          </div>
        </div>
      )}
    </>
  );
}
