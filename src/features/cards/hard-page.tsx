import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Link, useRouteContext } from '@tanstack/react-router';
import { Info, Shuffle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { HARD_PAGE_SIZE, type HardList, type HardRow, hardIn, trainingPick } from '@/domain/hard-sentences';
import { freeSearch, type ReviewScope, scopeParams } from '@/domain/review-scope';
import { LoadFailure } from '@/shared/components/load-failure';
import { cardEntityKeys } from '@/shared/lib/card-keys';
import { plural } from '@/shared/lib/labels';
import { preloadScreens } from '@/shared/lib/route-chunks';
import { cn } from '@/shared/lib/utils';
import { getReviewQueue, useOnReviewDelivered } from '@/shared/review/review-queue';
import { Button, buttonVariants } from '@/shared/ui/button';
import { HardSentence } from './hard-row';
import { HARD_COLUMN, HardHeader } from './hard-states';
import { hardSentencesQueryOptions } from './queries';
import { prepareReviewDelivery } from './review-delivery';
import { ScopeChips } from './scope-chips';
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

function List({ data, loaded }: { data: HardList; loaded: boolean }) {
  const { scope, textIds, setScope } = useScope('/cards/dificeis', data.texts, loaded);
  const rows = hardIn(data.rows, textIds);
  // Trocar de filtro volta às primeiras.
  const filter = JSON.stringify(scopeParams(scope));
  const [page, setPage] = useState({ filter, shown: HARD_PAGE_SIZE });
  if (page.filter !== filter) setPage({ filter, shown: HARD_PAGE_SIZE });
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  // Quando o "Mostrar mais" some, o foco que era dele vai para a primeira frase que chegou.
  const reached = useRef<string | null>(null);
  useEffect(() => {
    if (reached.current === null) return;
    list.current?.querySelector<HTMLElement>(`[data-sentence="${reached.current}"]`)?.focus();
    reached.current = null;
  });
  const more = () => {
    const next = page.shown + HARD_PAGE_SIZE;
    if (next >= rows.length) reached.current = rows[page.shown]?.sentenceId ?? null;
    setPage({ filter, shown: next });
  };
  if (data.rows.length === 0) return <NothingHard enough={data.enough} />;
  return (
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
          <ul ref={list} className="m-0 mt-4 grid list-none gap-2.5 p-0">
            {rows.slice(0, page.shown).map((row) => (
              <HardSentence
                key={row.sentenceId}
                row={row}
                active={activeId === row.sentenceId}
                revealed={revealed.has(row.sentenceId)}
                onListen={() => setActiveId(row.sentenceId)}
                onStop={() => setActiveId(null)}
                onReveal={() => setRevealed((shown) => new Set(shown).add(row.sentenceId))}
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
  // Na abertura direta o HTML veio antes do que este aparelho tem preso: envia agora, e a entrega relê a lista.
  useEffect(() => {
    prepareReviewDelivery(userId);
    void getReviewQueue()?.flush();
  }, [userId]);
  useEffect(() => preloadScreens(['/cards/estudo-livre']), []);
  return (
    // Entrar aqui não pausa o que toca (spec 4.4, D10): a tela não usa `useScreenAudio`.
    <div className={HARD_COLUMN}>
      <HardHeader />
      <p className={NOTE}>
        Erradas em 2 dias ou mais, nos últimos 30. Saem quando você acertar em 2 dias seguidos de revisão.
      </p>
      {isRefetchError && (
        <div className="mt-3.5">
          <LoadFailure heading="Não foi possível carregar as frases difíceis." onRetry={() => refetch()} />
        </div>
      )}
      <List data={data} loaded={!isRefetchError} />
    </div>
  );
}
