import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { WordStatus } from '@/domain/words/count';
import { applyWordOps, type Word, type WordOp } from '@/domain/words/ops';
import type { TriageResult } from '@/domain/words/triage';
import { useCards } from '@/shared/cards/use-cards';
import { RetryButton } from '@/shared/components/retry-button';
import { RetryNotice } from '@/shared/components/retry-notice';
import { StatusBar } from '@/shared/components/status-bar';
import { plural, pluralWord } from '@/shared/lib/labels';
import { askTitleFocus } from '@/shared/lib/title-focus';
import { useFocusKeys } from '@/shared/lib/use-focus-keys';
import { useLazyModule } from '@/shared/lib/use-lazy-module';
import { useIsPhone } from '@/shared/lib/use-phone';
import { cn } from '@/shared/lib/utils';
import { statusName } from '@/shared/lib/word-colors';
import { Button } from '@/shared/ui/button';
import { textWordsQueryOptions, triageQueryOptions } from '@/shared/words/queries';
import { useLiveWords, useWordActions } from '@/shared/words/use-words';
import { startWordDelivery } from '@/shared/words/word-delivery';
import { WordNotices } from '@/shared/words/word-notices';
import { CardOffer, type Offer, useOfferFloats } from './card-offer';
import { keepShown, move, nextUndecided, type Pending, pendingItems, sessionEntries, tally } from './session';
import { Header, TextNotFound } from './triage-frame';
import { TriageSkeleton } from './triage-states';
import { WordCard } from './word-card';
import { WordList } from './word-list';

const importGroupDialog = () => import('@/shared/words/group-dialog');
// As duas janelas só abrem a pedido: fora da primeira carga, com o diálogo do Base UI que elas trazem.
const importDialogs = () => import('./triage-dialogs');

const linkClass =
  'cursor-pointer text-[13.5px] font-semibold text-foreground underline underline-offset-4 max-desk:min-h-11';

export function TriagePage({ textId, userId }: { textId: string; userId: string }) {
  const { data: triage } = useSuspenseQuery(triageQueryOptions(textId));
  const { data: textWords } = useSuspenseQuery(textWordsQueryOptions(textId));
  // A sessão fixa a lista e a posição ao começar, então só começa com a fila aberta: ao recarregar, o que ainda não foi
  // entregue já conta. Antes de pintar, para a navegação pelo app não mostrar o esqueleto.
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    startWordDelivery(userId);
    setReady(true);
  }, [userId]);
  if (triage.status === 'not-found' || textWords.status === 'not-found') return <TextNotFound />;
  if (!ready) return <TriageSkeleton />;
  return <Triage key={textId} textId={textId} triage={triage} textWords={textWords} />;
}

type TriageData = Extract<TriageResult, { status: 'found' }>;
type TextWordsData = { words: (Word & { inText: boolean })[]; mark: number };

function Triage({ textId, triage, textWords }: { textId: string; triage: TriageData; textWords: TextWordsData }) {
  const navigate = useNavigate();
  const { language } = triage;
  // Os itens são os da entrada: depois de agrupar, a releitura troca a forma pela base, e a sessão perderia o lugar.
  const [items] = useState(() => triage.items);
  const words = useLiveWords({ mark: textWords.mark, language, words: textWords.words });
  const actions = useWordActions(language, 'triage');
  // A lista é a da entrada: o que se decide continua nela, com o estado vivo.
  const [pending, setPending] = useState<readonly Pending[]>(() => pendingItems(items, words));
  const entries = sessionEntries(pending, words);
  const kept = keepShown(pending, entries);
  if (kept !== pending) setPending(kept);
  const [index, setIndex] = useState(() => nextUndecided(entries, -1));
  // O fim só existe sem palavra por decidir, mesmo que ela tenha voltado a faltar por fora (outra aba).
  const at = index < entries.length ? index : nextUndecided(entries, -1);
  const [dialog, setDialog] = useState<'group' | 'known' | 'remaining' | null>(null);
  const group = useLazyModule(importGroupDialog);
  const windows = useLazyModule(importDialogs);
  const { module: groupModule, failed: groupFailed, load: loadGroup } = group;
  const { module: dialogs, failed: dialogsFailed, load: loadDialogs } = windows;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);
  const groupRef = useRef<HTMLButtonElement>(null);
  const knownRef = useRef<HTMLButtonElement>(null);
  const remainingRef = useRef<HTMLButtonElement>(null);

  const itemByTerm = new Map(items.map((item) => [item.term, item]));
  const byTerm = new Map(words.map((word) => [word.term, word]));
  const entry = entries[at];
  const item = entry === undefined ? undefined : itemByTerm.get(entry.origin);
  const counts = tally(entries);
  const undecided = entries.filter((each) => !each.decided);
  const allDone = undecided.length === 0;
  const known = items
    .filter((each) => !pending.some((open) => [open.origin, open.term, open.shown].includes(each.term)))
    .map((each) => ({ term: each.term, label: statusName(byTerm.get(each.term)?.status ?? 'new') }));

  // As frases já nos cards vêm da consulta, que a resposta do "adicionar" atualiza.
  const carded = new Set(triage.items.filter((each) => each.sentence.inCards).map((each) => each.sentence.id));
  const queryClient = useQueryClient();
  const [offer, setOffer] = useState<Offer | null>(null);
  const cards = useCards(
    (_textId, sentenceIds) => {
      const added = new Set(sentenceIds);
      queryClient.setQueryData(triageQueryOptions(textId).queryKey, (data: TriageResult | undefined) =>
        data?.status !== 'found'
          ? data
          : {
              ...data,
              items: data.items.map((each) =>
                added.has(each.sentence.id) ? { ...each, sentence: { ...each.sentence, inCards: true } } : each,
              ),
            },
      );
      // Uma releitura que saiu antes dos cards (a das escolhas entregues) voltaria sem eles: esta a cancela.
      void queryClient.invalidateQueries({ queryKey: triageQueryOptions(textId).queryKey });
    },
    // A frase sumiu noutra aba: nada a oferecer.
    () => setOffer(null),
  );
  const addOffered = () => {
    if (offer !== null) void cards.add(textId, offer.sentenceId);
  };
  const phone = useIsPhone();

  // O botão que tinha o foco pode sumir com a troca de palavra (a sugestão, o cartão): o foco vai para o termo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a troca do que o cartão mostra é o que dispara
  useEffect(() => {
    if (document.activeElement === document.body) (headingRef.current ?? doneRef.current)?.focus();
  }, [at, entry?.term, entry?.status]);

  // Escolher avança para a próxima sem decisão; a base que continua nova fica no lugar da forma e espera a dela.
  function advanceAfter(op: { kind: 'status'; status: WordStatus } | { kind: 'group'; baseTerm: string }) {
    if (entry === undefined || item === undefined) return;
    // Toda decisão troca ou tira a oferta; só "Aprender" numa frase que ainda não está nos cards faz uma nova.
    const learning = op.kind === 'status' && op.status === 'learning' && !carded.has(item.sentence.id);
    setOffer(learning ? { term: entry.term, sentenceId: item.sentence.id, original: item.sentence.original } : null);
    const head = { id: '', at: '', source: 'triage', language } as const;
    const change: WordOp =
      op.kind === 'status'
        ? { ...head, kind: 'status', terms: [entry.term], status: op.status }
        : {
            ...head,
            kind: 'group',
            term: entry.term,
            baseTerm: op.baseTerm,
            baseStatus: byTerm.get(op.baseTerm)?.status,
          };
    const next = sessionEntries(pending, applyWordOps(words, [change]));
    setIndex(next[at]?.decided === false ? at : nextUndecided(next, at));
  }
  // Atalho e botão só agem na palavra que o cartão mostra.
  function choose(status: WordStatus) {
    if (entry === undefined || item === undefined) return;
    actions.setStatus(entry.term, status);
    advanceAfter({ kind: 'status', status });
  }
  function groupInto(baseTerm: string) {
    if (entry === undefined) return;
    actions.group(entry.term, baseTerm, byTerm.get(baseTerm)?.status);
    advanceAfter({ kind: 'group', baseTerm });
  }
  function openGroup() {
    if (entry === undefined || item === undefined) return;
    if (groupModule === null) loadGroup();
    setDialog('group');
  }
  const go = (delta: -1 | 1) => setIndex(move(entries, at, delta));
  const leave = () => {
    askTitleFocus(textId);
    void navigate({ to: '/textos/$textId', params: { textId } });
  };
  function markRemaining() {
    actions.setStatus(
      undecided.map((each) => each.term),
      'known',
    );
    setDialog(null);
    leave();
  }

  // Janela pedida e a caminho: os atalhos não agem na palavra por trás dela. Se o pedaço falha, voltam a valer (com o
  // aviso na tela), e param de novo enquanto o "Tentar de novo" baixa.
  const asked = dialog === null ? null : dialog === 'group' ? group : windows;
  const held = asked !== null && (asked.loading || !asked.failed);
  const unlessHeld = (run: () => void) => () => {
    if (!held) run();
  };
  useFocusKeys({
    k: unlessHeld(() => choose('known')),
    a: unlessHeld(() => choose('learning')),
    i: unlessHeld(() => choose('ignored')),
    g: unlessHeld(openGroup),
    arrowleft: unlessHeld(() => go(-1)),
    arrowright: unlessHeld(() => go(1)),
    ...(offer !== null && !carded.has(offer.sentenceId) ? { c: unlessHeld(addOffered) } : {}),
  });

  const columnRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const floats = useOfferFloats(
    phone,
    columnRef,
    footerRef,
    offer === null ? null : `${offer.sentenceId} ${entry?.term} ${entry?.status}`,
  );
  const inFooter = phone && floats;
  const offered = offer !== null && (
    <CardOffer
      offer={offer}
      inCards={carded.has(offer.sentenceId)}
      busy={cards.pending.has(offer.sentenceId)}
      failure={cards.failures.get(offer.sentenceId) ?? null}
      onAdd={addOffered}
      // No celular flutua acima do rodapé preso (ou fica abaixo do cartão); no computador vem depois dele.
      // No computador e no rodapé fica fora do fluxo: a grade e o rodapé não mudam de altura com ela.
      className={cn(
        'shadow-card',
        inFooter && 'absolute inset-x-3.5 bottom-full mb-2.5',
        !phone && 'absolute inset-x-0 top-3',
        phone && !floats && 'mt-3',
      )}
    />
  );

  const already = known.length > 0 && (
    <p className="text-[13.5px] text-muted-foreground">
      {known.length} já no seu dicionário ·{' '}
      <button ref={knownRef} type="button" className={linkClass} onClick={() => setDialog('known')}>
        ver quais
      </button>
    </p>
  );
  const empty = pending.length === 0;
  const heading = empty || !allDone ? 'Palavras novas neste texto' : 'Triagem concluída';
  const GroupDialog = groupModule?.GroupDialog;

  return (
    <div className="flex flex-1 flex-col">
      <Header textId={textId} title={triage.title} heading={heading} />
      <WordNotices />
      {/* Sempre montado: a faixa muda de lugar, e um aviso que nasce já com texto o leitor de tela não lê. */}
      <p aria-live="polite" className="sr-only">
        {offer !== null &&
          (carded.has(offer.sentenceId)
            ? `A frase de “${offer.term}” está nos cards.`
            : `Dá para adicionar a frase de “${offer.term}” aos cards.`)}
      </p>
      {dialog === 'group' && groupFailed && groupModule === null && (
        <RetryNotice role="alert" className="mt-3 mb-0">
          <span>Não foi possível abrir o “Agrupar”.</span>
          <RetryButton className="max-desk:h-11" onClick={loadGroup} />
        </RetryNotice>
      )}
      {(dialog === 'known' || dialog === 'remaining') && dialogsFailed && dialogs === null && (
        <RetryNotice role="alert" className="mt-3 mb-0">
          <span>Não foi possível abrir a janela.</span>
          <RetryButton className="max-desk:h-11" onClick={loadDialogs} />
        </RetryNotice>
      )}
      {empty ? (
        <div className="mt-4 grid max-w-[560px] justify-items-center gap-3 rounded-2xl border border-border bg-card p-8 text-center shadow-card">
          <h2 className="font-read text-2xl font-medium">Nenhuma palavra nova neste texto</h2>
          {already}
          <Button type="button" className="max-desk:h-11" onClick={leave}>
            Ir para o texto
          </Button>
        </div>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col gap-y-3.5 desk:grid desk:flex-none desk:grid-cols-[minmax(0,1fr)_340px] desk:grid-rows-[auto_auto_auto_1fr] desk:items-start desk:gap-x-6 desk:gap-y-0">
          <div className="desk:col-start-2 desk:row-start-2 desk:rounded-t-2xl desk:border desk:border-b-0 desk:border-border desk:bg-card desk:px-4 desk:pt-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-xs text-muted-foreground">
                <b className="font-read text-[30px] leading-none font-medium text-foreground">{counts.decided}</b> /{' '}
                {counts.total}
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                {allDone ? pluralWord(counts.total, 'decidida', 'todas decididas') : `${undecided.length} sem decisão`}
              </span>
            </div>
            <StatusBar
              className="my-2.5"
              total={counts.total}
              segments={[
                { key: 'known', value: counts.known, className: 'fill-foreground' },
                { key: 'learning', value: counts.learning, className: 'fill-phase-praticar' },
                { key: 'ignored', value: counts.ignored, className: 'fill-muted-foreground' },
              ]}
            />
            <p className="font-mono text-xs text-muted-foreground">
              {plural(counts.known, 'conhecida', 'conhecidas')} · {counts.learning} para aprender ·{' '}
              {plural(counts.ignored, 'ignorada', 'ignoradas')}
            </p>
          </div>
          <div className="desk:col-span-2 desk:row-start-1 desk:mb-3.5">{already}</div>
          <div ref={columnRef} className="min-w-0 desk:col-start-1 desk:row-span-3 desk:row-start-2">
            {entry !== undefined && item !== undefined ? (
              <WordCard
                item={item}
                term={entry.term}
                status={entry.status}
                baseTerm={entry.baseTerm}
                meaning={byTerm.get(entry.baseTerm ?? entry.term)?.meaning ?? ''}
                position={at + 1}
                total={entries.length}
                headingRef={headingRef}
                groupRef={groupRef}
                onChoose={choose}
                onGroup={openGroup}
                onSuggestedBase={groupInto}
                onMeaning={(value) => actions.setMeaning(entry.term, value)}
                onMove={go}
              />
            ) : (
              <div className="rounded-2xl border border-border bg-card p-8 text-center shadow-card">
                <h2 ref={doneRef} tabIndex={-1} className="font-read text-2xl font-medium outline-none">
                  {entries.length === 1
                    ? 'A palavra tem uma decisão'
                    : `Todas as ${entries.length} palavras têm uma decisão`}
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">Use as setas para voltar e trocar alguma.</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Palavra anterior"
                  className="mt-3 size-11 desk:hidden"
                  onClick={() => go(-1)}
                >
                  <ChevronLeft aria-hidden />
                </Button>
              </div>
            )}
            {!inFooter && <div className={cn('relative', !phone && 'h-0')}>{offered}</div>}
          </div>
          <div className="desk:col-start-2 desk:row-start-3 desk:rounded-b-2xl desk:border desk:border-t-0 desk:border-border desk:bg-card desk:px-4 desk:pt-3 desk:pb-3.5 desk:shadow-card">
            <h2 className="mb-2 font-mono text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase desk:sr-only">
              Palavras do texto
            </h2>
            <WordList
              items={entries.map((each, position) => ({
                term: each.term,
                label: each.decided ? statusName(each.status) : 'sem decisão',
                current: position === at,
              }))}
            />
          </div>
          <div
            ref={footerRef}
            className="grid gap-1.5 max-desk:sticky max-desk:bottom-0 max-desk:z-10 max-desk:mt-auto max-desk:-mx-4 max-desk:border-t max-desk:border-border max-desk:bg-card max-desk:px-[18px] max-desk:pt-2.5 max-desk:pb-5 desk:col-start-2 desk:row-start-4 desk:mt-3"
          >
            {inFooter && offered}
            {allDone ? (
              <Button type="button" className="h-11" onClick={leave}>
                Concluir triagem
              </Button>
            ) : (
              <>
                <Button
                  ref={remainingRef}
                  type="button"
                  variant="outline"
                  className="h-11"
                  onClick={() => setDialog('remaining')}
                >
                  Marcar restantes como conhecidas
                </Button>
                <button type="button" className={`${linkClass} min-h-11`} onClick={leave}>
                  Deixar para depois
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {dialogs !== null && (
        <>
          <dialogs.KnownWordsDialog
            open={dialog === 'known'}
            words={known}
            onClose={() => setDialog(null)}
            finalFocus={knownRef}
          />
          <dialogs.RemainingDialog
            open={dialog === 'remaining'}
            count={undecided.length}
            onClose={() => setDialog(null)}
            onConfirm={markRemaining}
            finalFocus={remainingRef}
          />
        </>
      )}
      {GroupDialog !== undefined && entry !== undefined && item !== undefined && (
        <GroupDialog
          key={entry.term}
          term={entry.term}
          language={language}
          suggestion={entry.term === item.term ? item.suggestBase : null}
          open={dialog === 'group'}
          onOpenChange={(open) => !open && setDialog(null)}
          onGrouped={(baseTerm) => advanceAfter({ kind: 'group', baseTerm })}
          source="triage"
          finalFocus={groupRef}
        />
      )}
    </div>
  );
}
