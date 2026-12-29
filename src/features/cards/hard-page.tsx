import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Link, useRouteContext, useRouter } from '@tanstack/react-router';
import { Info, Shuffle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { HARD_PAGE_SIZE, type HardList, type HardRow, hardIn, trainingPick } from '@/domain/hard-sentences';
import { freeSearch, type ReviewScope, scopeParams } from '@/domain/review-scope';
import { stopClip } from '@/shared/audio/use-clip';
import { ConsultFailure } from '@/shared/components/consult-failure';
import { LoadFailure } from '@/shared/components/load-failure';
import { cardEntityKeys } from '@/shared/lib/card-keys';
import { cardsOriginOf } from '@/shared/lib/cards-origin';
import { plural } from '@/shared/lib/labels';
import { preloadScreens } from '@/shared/lib/route-chunks';
import { cn } from '@/shared/lib/utils';
import { getReviewQueue, useOnReviewDelivered } from '@/shared/review/review-queue';
import { Button, buttonVariants } from '@/shared/ui/button';
import { HardSentence } from './hard-row';
import { HARD_COLUMN, HardHeader } from './hard-states';
import { dropHeldList, holdList, matchingList } from './held-list';
import { hardSentencesQueryOptions } from './queries';
import { prepareReviewDelivery } from './review-delivery';
import { ScopeChips } from './scope-chips';
import { useOpenInText } from './use-open-in-text';
import { useScope } from './use-scope';

const DIALOG_DESCRIPTIONS = {
  tag: 'Só aparecem tags com cards. O número é o de frases difíceis.',
  texts: 'Só aparecem textos com cards. O número é o de frases difíceis.',
};
const CARD = 'mt-4 grid justify-items-start gap-2.5 rounded-[14px] border border-border bg-card p-4 shadow-card';
const LINE = 'm-0 font-read text-2xl leading-[1.35]';
const NOTE = 'm-0 text-[13px] text-muted-foreground';

const emptyFilter = (scope: ReviewScope) => {
  if (scope.kind === 'tag') return `Nenhuma frase difícil em #${scope.tag}.`;
  if (scope.kind === 'texts' && scope.numbers.length === 1) return 'Nenhuma frase difícil neste texto.';
  return 'Nenhuma frase difícil nos textos escolhidos.';
};

// Sem nenhuma difícil no total: falta resposta, ou não há o que repetir.
function NothingHard({ enough }: { enough: boolean }) {
  return (
    <div className={CARD}>
      <p className={LINE}>{enough ? 'Nenhuma frase difícil agora.' : 'Ainda não há respostas suficientes.'}</p>
      <p className={NOTE}>
        {enough
          ? 'Quando uma frase voltar a dar trabalho, ela aparece aqui.'
          : 'As frases aparecem aqui quando você errar a mesma frase em 2 dias de revisão.'}
      </p>
    </div>
  );
}

function Training({ rows, scope }: { rows: readonly HardRow[]; scope: ReviewScope }) {
  const count = trainingPick(rows).rows.length;
  if (count === 0) {
    return (
      <p className="m-0 mt-3.5 flex items-start gap-2 rounded-[10px] bg-muted px-3 py-2 text-[13px] text-muted-foreground">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        Nada para treinar: falta tradução ou áudio marcado.
      </p>
    );
  }
  return (
    <div className="mt-4 grid gap-2 desk:justify-items-start">
      <Link
        to="/cards/estudo-livre"
        search={freeSearch({ dificeis: 1, ...scopeParams(scope) })}
        className={cn(buttonVariants(), 'min-h-11 gap-1.5')}
      >
        <Shuffle aria-hidden="true" />
        Treinar {plural(count, 'frase', 'frases')}
      </Link>
      <p className={cn(NOTE, 'text-center desk:text-left')}>
        O treino não muda a lista. A frase sai quando você acertar na revisão.
      </p>
    </div>
  );
}

// A frase aberta e a rolagem de onde ela foi: a falha ao carregar o texto esconde a lista, e voltar repõe as duas.
type Asked = { row: HardRow; scroll: number };

const find = (screen: HTMLElement | null, sentenceId: string, within = '') =>
  screen?.querySelector<HTMLElement>(`[data-sentence="${sentenceId}"]${within}`);

function HardScreen({
  userId,
  data,
  isRefetchError,
  onRetry,
}: {
  userId: string;
  data: HardList;
  isRefetchError: boolean;
  onRetry: () => unknown;
}) {
  const router = useRouter();
  const { scope, textIds, setScope } = useScope('/cards/dificeis', data.texts, !isRefetchError);
  const rows = hardIn(data.rows, textIds);
  // Trocar de filtro volta às primeiras.
  const filter = JSON.stringify(scopeParams(scope));
  // Lido uma vez: o que estava guardado vale só para esta entrada.
  const [kept] = useState(() => matchingList(userId, router.state.location.state.__TSR_key));
  const [page, setPage] = useState({ filter, shown: kept?.shown ?? HARD_PAGE_SIZE });
  if (page.filter !== filter) setPage({ filter, shown: HARD_PAGE_SIZE });
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => kept?.revealed ?? new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  const screen = useRef<HTMLDivElement>(null);

  // Na volta do texto: o foco no "Abrir no texto" da frase; sem ela, no título. A rolagem é a do roteador.
  // biome-ignore lint/correctness/useExhaustiveDependencies: só na montagem: o que estava guardado é o desta entrada
  useEffect(() => {
    dropHeldList();
    if (!kept) return;
    const open = kept.sentenceId === null ? null : find(screen.current, kept.sentenceId, ' [data-open]');
    (open ?? screen.current?.querySelector<HTMLElement>('[data-title]'))?.focus({ preventScroll: true });
  }, []);
  // Na abertura direta o HTML veio antes do que este aparelho tem preso: envia agora, e a entrega relê a lista.
  useEffect(() => {
    if (kept) return;
    prepareReviewDelivery(userId);
    void getReviewQueue()?.flush();
  }, [userId, kept]);

  // Quando o "Mostrar mais" some, o foco que era dele vai para a primeira frase que chegou.
  const reached = useRef<string | null>(null);
  useEffect(() => {
    if (reached.current === null) return;
    find(screen.current, reached.current)?.focus();
    reached.current = null;
  });
  const more = () => {
    const next = page.shown + HARD_PAGE_SIZE;
    if (next >= rows.length) reached.current = rows[page.shown]?.sentenceId ?? null;
    setPage({ filter, shown: next });
  };

  // A chave da entrada desta tela (trocar o filtro muda a chave): a do "voltar" que restaura a lista.
  const entry = useRef<string | undefined>(undefined);
  const leaving = useRef<() => void>(() => undefined);
  useEffect(() => {
    const here = router.history.location;
    if (here.pathname === '/cards/dificeis') entry.current = here.state.__TSR_key;
    leaving.current = () => {
      const origin = cardsOriginOf(router.state.location.state);
      if (entry.current === undefined || origin?.kind !== 'hard') return;
      holdList({ entry: entry.current, userId, data, shown: page.shown, revealed, sentenceId: origin.sentenceId });
    };
  });
  useEffect(() => () => leaving.current(), []);

  const asked = useRef<Asked | null>(null);
  const text = useOpenInText({
    kind: 'hard',
    ready: data.rows.length > 0,
    stamp: filter,
    beforeLeave: () => {
      entry.current = router.state.location.state.__TSR_key;
      // Depois de uma falha a lista está escondida: ela volta, na rolagem de antes, para o roteador guardar a certa.
      flushSync(text.dismiss);
      window.scrollTo(0, asked.current?.scroll ?? window.scrollY);
    },
  });
  const openInText = (row: HardRow) => {
    asked.current = { row, scroll: text.failed ? (asked.current?.scroll ?? 0) : window.scrollY };
    return text.open(row);
  };
  // Com o aviso na frente, o "Parar" da frase está escondido.
  useEffect(() => {
    if (text.failed) stopClip();
  }, [text.failed]);
  const back = () => {
    const from = asked.current;
    flushSync(text.dismiss);
    if (!from) return;
    window.scrollTo(0, from.scroll);
    find(screen.current, from.row.sentenceId, ' [data-open]')?.focus({ preventScroll: true });
  };

  return (
    <div ref={screen} className={HARD_COLUMN}>
      {text.failed && (
        <ConsultFailure kind="hard" onRetry={() => asked.current && openInText(asked.current.row)} onBack={back} />
      )}
      <div hidden={text.failed}>
        <HardHeader />
        <p className={NOTE}>
          Erradas em 2 dias ou mais, nos últimos 30. Saem quando você acertar em 2 dias seguidos de revisão.
        </p>
        {isRefetchError && (
          <div className="mt-3.5">
            <LoadFailure heading="Não foi possível carregar as frases difíceis." onRetry={onRetry} />
          </div>
        )}
        {data.rows.length === 0 ? (
          <NothingHard enough={data.enough} />
        ) : (
          <>
            <ScopeChips
              texts={data.texts}
              queueFor={(ids) => ({ cards: hardIn(data.rows, ids) })}
              descriptions={DIALOG_DESCRIPTIONS}
              scope={scope}
              onChange={setScope}
            />
            {rows.length === 0 ? (
              <div className={CARD}>
                <p className={LINE}>{emptyFilter(scope)}</p>
                <Button variant="outline" className="min-h-11" onClick={() => setScope({ kind: 'all' })}>
                  Ver todas
                </Button>
              </div>
            ) : (
              <>
                <Training rows={rows} scope={scope} />
                <ul className="m-0 mt-4 grid list-none gap-2.5 p-0">
                  {rows.slice(0, page.shown).map((row) => (
                    <HardSentence
                      key={row.sentenceId}
                      row={row}
                      active={activeId === row.sentenceId}
                      revealed={revealed.has(row.sentenceId)}
                      onListen={() => setActiveId(row.sentenceId)}
                      onStop={() => setActiveId(null)}
                      onReveal={() => setRevealed((shown) => new Set(shown).add(row.sentenceId))}
                      onOpen={() => void openInText(row)}
                    />
                  ))}
                </ul>
                {rows.length > page.shown && (
                  <Button variant="outline" className="mt-2.5 min-h-11 w-full" onClick={more}>
                    Mostrar mais
                  </Button>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function HardPage() {
  const queryClient = useQueryClient();
  const userId = useRouteContext({ strict: false }).user?.id as string;
  const { data, isRefetchError, refetch } = useSuspenseQuery(hardSentencesQueryOptions());
  useOnReviewDelivered(() => {
    void queryClient.invalidateQueries({ queryKey: cardEntityKeys.hard });
    void queryClient.invalidateQueries({ queryKey: cardEntityKeys.hardCount });
  });
  useEffect(() => preloadScreens(['/cards/estudo-livre']), []);
  // Na abertura direta o loader rodou só no servidor: o código dele vem agora, para a volta do texto também sem rede.
  useEffect(() => {
    void import('./load-hard').catch(() => undefined);
  }, []);
  // Entrar aqui não pausa o que toca (spec 4.4, D10): a tela não usa `useScreenAudio`.
  return <HardScreen userId={userId} data={data} isRefetchError={isRefetchError} onRetry={() => refetch()} />;
}
