import { keepPreviousData, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Link, useRouter } from '@tanstack/react-router';
import { BookOpen, Plus, Search } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { filterTexts, sortTexts } from '@/domain/text-list';
import { PHASES, type Phase, type TextSummary } from '@/domain/texts';
import { LoadFailure } from '@/shared/components/load-failure';
import { NoticeRegion, useNotice } from '@/shared/components/notice-region';
import { PHASE_INFO } from '@/shared/lib/phases';
import { cn } from '@/shared/lib/utils';
import { useOnListenDelivered } from '@/shared/listen/use-listen-queue';
import { Button, buttonVariants } from '@/shared/ui/button';
import { type DeleteTarget, DeleteTextDialog } from './delete-text-dialog';
import { PhaseFilter, SearchField, SortMenu, TagFilter } from './list-controls';
import { searchQueryOptions, searchTermKey, textKeys, textsQueryOptions } from './queries';
import { type CardActions, cardLinkId, TextCard } from './text-card';
import { useListState } from './use-list-state';
import { useTextActions } from './use-text-actions';

export { sentencesLabel } from './text-card';

export const TITLE_ID = 'texts-title';

export function countLabel(total: number, done: number): string {
  const texts = total === 1 ? '1 texto' : `${total} textos`;
  if (done === 0) return texts;
  return `${texts} · ${done === 1 ? '1 concluído' : `${done} concluídos`}`;
}

// "20 textos" sem filtro; "1 de 20 textos" com filtro ou busca.
export function listCountLabel(shown: number, total: number, filtered: boolean): string {
  const noun = total === 1 ? 'texto' : 'textos';
  return filtered ? `${shown} de ${total} ${noun}` : `${total} ${noun}`;
}

export function NewTextLink({ className }: { className?: string }) {
  return (
    <Link to="/textos/novo" className={cn(buttonVariants(), 'max-desk:h-11', className)}>
      <Plus aria-hidden />
      <span>
        Novo<span className="max-desk:hidden"> texto</span>
      </span>
    </Link>
  );
}

export function EmptyPanel({
  icon,
  title,
  note,
  children,
}: {
  icon?: ReactNode;
  title: string;
  note?: string | undefined;
  children?: ReactNode;
}) {
  return (
    <div className="grid justify-items-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-border p-[22px] text-center">
      {icon !== undefined && (
        <span className="grid size-[42px] place-items-center rounded-full bg-muted text-muted-foreground">{icon}</span>
      )}
      <b className="font-read text-lg font-medium">{title}</b>
      {note !== undefined && <p className="text-[13px] text-muted-foreground">{note}</p>}
      {children}
    </div>
  );
}

export function ArchivedLink({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <div className="mt-1.5 text-center">
      <Link
        to="/textos/arquivados"
        className="inline-flex rounded-md py-2 text-[13px] font-semibold text-muted-foreground underline underline-offset-[3px] hover:text-foreground max-desk:min-h-11 max-desk:items-center"
      >
        Ver arquivados ({count})
      </Link>
    </div>
  );
}

// Quando um cartão sai da tela (arquivado, desarquivado, apagado), o foco vai para o próximo cartão ou, sem ele,
// para o título.
export function useFocusAfterLeave(visible: readonly TextSummary[], blocked: boolean) {
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const [request, setRequest] = useState<{ id: string | null } | null>(null);
  const onLeave = useCallback((id: string) => {
    const index = visibleRef.current.findIndex((text) => text.id === id);
    setRequest({ id: index === -1 ? null : (visibleRef.current[index + 1]?.id ?? null) });
  }, []);
  useEffect(() => {
    if (request === null || blocked) return;
    (
      document.getElementById(request.id === null ? TITLE_ID : cardLinkId(request.id)) ??
      document.getElementById(TITLE_ID)
    )?.focus();
    setRequest(null);
  }, [request, blocked]);
  return onLeave;
}

export function CardList({
  texts,
  actions,
  dim,
  fromList,
}: {
  texts: readonly TextSummary[];
  actions: CardActions;
  dim?: boolean;
  fromList?: boolean;
}) {
  return (
    <ul
      aria-busy={dim === true}
      className={cn(
        'grid grid-cols-[minmax(0,1fr)] gap-2 transition-opacity desk:grid-cols-[repeat(2,minmax(0,1fr))] desk:gap-2.5',
        dim === true && 'opacity-50',
      )}
    >
      {texts.map((text) => (
        <TextCard key={text.id} text={text} actions={actions} fromList={fromList === true} />
      ))}
    </ul>
  );
}

function describeFilters(term: string, phase: Phase | null, tags: readonly string[]): string {
  return [
    term === '' ? null : `“${term}”`,
    phase === null ? null : PHASE_INFO[phase].label,
    ...tags.map((name) => `#${name}`),
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

// O servidor confirmou uma escuta: a lista busca de novo o total e a última escuta de cada texto (a ordem "Estudados
// recentemente" também depende deles).
export function useRefreshOnDelivery() {
  const queryClient = useQueryClient();
  useOnListenDelivered(() => {
    void queryClient.invalidateQueries({ queryKey: textKeys.list() });
  });
}

export function TextList() {
  const { data: all } = useSuspenseQuery(textsQueryOptions());
  useRefreshOnDelivery();
  const list = useListState();
  const { filters } = list;
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const { notice, show } = useNotice();

  const active = useMemo(() => all.filter((text) => !text.archived), [all]);
  const archivedCount = all.length - active.length;
  const term = searchTermKey(filters.search);

  // O termo está na chave: o resultado de um termo nunca aparece para outro. Enquanto o novo roda, o anterior fica
  // esmaecido.
  const search = useQuery({ ...searchQueryOptions(term), enabled: term !== '', placeholderData: keepPreviousData });
  const searchFailed = term !== '' && search.isError && !search.isPlaceholderData;
  const found = useMemo(
    () => (term === '' || search.data === undefined ? null : new Set(search.data)),
    [term, search.data],
  );
  const dim = term !== '' && (search.isPlaceholderData || search.isPending);

  const phaseCounts = useMemo(() => {
    const counts = Object.fromEntries(PHASES.map((phase) => [phase, 0])) as Record<Phase, number>;
    for (const text of active) counts[text.phase] += 1;
    return counts;
  }, [active]);
  const allTags = useMemo(
    () => [...new Set(active.flatMap((text) => text.tags))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [active],
  );
  const shown = useMemo(
    () =>
      sortTexts(
        filterTexts(found === null ? active : active.filter((text) => found.has(text.id)), filters),
        filters.order,
      ),
    [active, found, filters],
  );

  const onLeave = useFocusAfterLeave(shown, deleting !== null);
  const actions = useTextActions({ show, onLeave });
  const cardActions = useMemo<CardActions>(
    () => ({
      archive: actions.archive,
      unarchive: actions.unarchive,
      remove: (text) => setDeleting({ id: text.id, title: text.title, archived: text.archived }),
    }),
    [actions.archive, actions.unarchive],
  );

  if (all.length === 0) {
    return (
      <div className="grid gap-[18px]">
        <h1 id={TITLE_ID} tabIndex={-1} className="t-page outline-none">
          Textos
        </h1>
        <EmptyPanel
          icon={<BookOpen className="size-5" aria-hidden />}
          title="Cadastre seu primeiro texto"
          note="Cole um texto e divida em frases para começar."
        >
          <NewTextLink />
        </EmptyPanel>
      </div>
    );
  }

  const header = (
    <h1 id={TITLE_ID} tabIndex={-1} className="t-page outline-none">
      Textos
    </h1>
  );

  if (active.length === 0) {
    return (
      <div className="grid gap-[18px]">
        {header}
        <EmptyPanel icon={<BookOpen className="size-5" aria-hidden />} title="Todos os textos estão arquivados">
          <NewTextLink />
        </EmptyPanel>
        <ArchivedLink count={archivedCount} />
        <NoticeRegion notice={notice} />
        <DeleteTextDialog
          target={deleting}
          onClose={() => setDeleting(null)}
          onConfirm={actions.remove}
          onArchive={(id) => actions.archive({ id })}
        />
      </div>
    );
  }

  const done = active.filter((text) => text.phase === 'done').length;
  const filtered = term !== '' || filters.phase !== null || filters.tags.length > 0;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-[18px]" onClickCapture={list.flush}>
      <div className="flex items-end justify-between gap-4">
        <div>
          {header}
          <p className="mt-1.5 font-mono text-xs font-medium text-muted-foreground">
            {countLabel(active.length, done)}
          </p>
        </div>
        <NewTextLink />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 desk:gap-3.5">
        <SearchField
          value={list.text}
          inputRef={list.inputRef}
          searching={term !== '' && search.isFetching}
          onChange={list.type}
          onSubmit={() => list.commit()}
          onClear={list.clearSearch}
        />
        <div className="flex flex-col gap-2 desk:flex-row desk:flex-wrap desk:items-center">
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-2 [-ms-overflow-style:none] [scrollbar-width:none] max-desk:-my-2 desk:contents [&::-webkit-scrollbar]:hidden">
            <PhaseFilter
              phase={filters.phase}
              counts={phaseCounts}
              total={active.length}
              onChange={(phase) => list.change({ phase })}
            />
          </div>
          <span aria-hidden className="mx-1 h-[22px] w-px bg-border max-desk:hidden" />
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-2 [-ms-overflow-style:none] [scrollbar-width:none] max-desk:-my-2 desk:contents [&::-webkit-scrollbar]:hidden">
            <TagFilter available={allTags} selected={filters.tags} onChange={(tags) => list.change({ tags })} />
          </div>
        </div>
      </div>

      <div className="-mb-2 flex items-center justify-between font-mono text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        <span>{listCountLabel(searchFailed ? 0 : shown.length, active.length, filtered)}</span>
        <SortMenu order={filters.order} onChange={(order) => list.change({ order })} />
      </div>

      {searchFailed ? (
        <LoadFailure heading="Não foi possível buscar" onRetry={() => void search.refetch()} />
      ) : shown.length === 0 && !dim ? (
        <div className="grid gap-2">
          <EmptyPanel
            icon={<Search className="size-5" aria-hidden />}
            title="Nenhum texto encontrado"
            note={describeFilters(term, filters.phase, filters.tags) || undefined}
          >
            <Button variant="outline" size="sm" className="max-desk:h-11" onClick={list.clearAll}>
              Limpar busca e filtros
            </Button>
          </EmptyPanel>
        </div>
      ) : (
        <CardList texts={shown} actions={cardActions} dim={dim} fromList />
      )}

      <ArchivedLink count={archivedCount} />
      <NoticeRegion notice={notice} />
      <DeleteTextDialog
        target={deleting}
        onClose={() => setDeleting(null)}
        onConfirm={actions.remove}
        onArchive={(id) => actions.archive({ id })}
      />
    </div>
  );
}

export function TextListSkeleton() {
  return (
    <div className="grid gap-[18px]" aria-busy="true">
      <h1 className="t-page">Textos</h1>
      <div role="status" aria-label="Carregando os textos" className="grid gap-2">
        {[0, 1].map((key) => (
          <div
            key={key}
            className="grid h-[78px] content-center gap-2.5 rounded-[14px] border border-border bg-card p-4"
          >
            <i className="block h-3.5 w-[55%] rounded-md bg-muted" />
            <i className="block h-[11px] w-[32%] rounded-md bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function TextListError({ onRetry }: { onRetry: () => void }) {
  return (
    <LoadFailure heading="Não foi possível carregar os textos" onRetry={onRetry}>
      <h1 className="t-page">Textos</h1>
    </LoadFailure>
  );
}

// Falha ao abrir o cadastro (novo ou editar): mesma tela de "Não carregou" da lista.
export function TextEditorLoadError({ onRetry }: { onRetry: () => void }) {
  return <LoadFailure heading="Não foi possível carregar o texto" onRetry={onRetry} />;
}

export function TextEditorRouteError() {
  const router = useRouter();
  return <TextEditorLoadError onRetry={() => void router.invalidate()} />;
}
