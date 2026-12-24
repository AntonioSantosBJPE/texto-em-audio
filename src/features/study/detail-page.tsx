import { useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useId, useMemo, useState } from 'react';
import { cardsSummary } from '@/domain/cards';
import {
  resolveVariantIndex,
  type StudyText,
  type StudyVariant,
  variantIncompleteReason,
  variantParam,
} from '@/domain/study';
import type { Phase } from '@/domain/texts';
import { getPlayer } from '@/shared/audio/player';
import { usePlayerState } from '@/shared/audio/use-player';
import { BackToTexts } from '@/shared/components/back-to-texts';
import { NoticeRegion, useNotice } from '@/shared/components/notice-region';
import { PlayFailure } from '@/shared/components/play-failure';
import { cameFromList, entriesToList, originState } from '@/shared/lib/history-state';
import { LANGUAGE_LABELS } from '@/shared/lib/language-labels';
import { listenSplit } from '@/shared/lib/phases';
import { useListenCount } from '@/shared/listen/use-listen-queue';
import { CardsRow } from './cards-row';
import {
  DetailHeader,
  NotesCard,
  SentenceList,
  type SentenceView,
  Stats,
  sentenceButtonId,
  VariantTabs,
} from './detail-parts';
import { DetailNotFound } from './detail-states';
import { type Need, PhaseCard } from './phase-card';
import { PhaseDialog } from './phase-dialog';
import { PhaseHistory } from './phase-history';
import { studyTextQueryOptions } from './queries';
import { useCanonicalSearch } from './use-canonical-search';
import { usePhaseChange } from './use-phase-change';
import { useRefreshStudyOnDelivery } from './use-refresh-study-on-delivery';
import { useStudyCards } from './use-study-cards';
import { VocabularyBlock } from './vocabulary-block';

function needOf(variant: StudyVariant): Need | null {
  const reason = variantIncompleteReason(variant);
  if (reason === null) return null;
  if (reason !== 'marking') return { kind: reason };
  const total = variant.sentences.length;
  return { kind: 'marking', total, missing: variant.sentences.filter((sentence) => sentence.startMs === null).length };
}

function sentenceViews(variant: StudyVariant): SentenceView[] {
  const hasAudio = variant.audioFileId !== null;
  return variant.sentences.map((sentence, index) => ({
    id: sentence.id,
    index,
    original: sentence.original,
    translation: sentence.translation,
    hasNote: sentence.note.trim() !== '',
    startMs: sentence.startMs,
    // O motor só toca trecho com fim depois do início; sem áudio não há o que tocar.
    playable: hasAudio && sentence.startMs !== null && sentence.endMs !== null && sentence.endMs > sentence.startMs,
  }));
}

function StudyDetail({ text, variante, userId }: { text: StudyText; variante: string | undefined; userId: string }) {
  const navigate = useNavigate();
  const router = useRouter();
  const ids = useMemo(() => text.variants.map((variant) => variant.id), [text.variants]);
  const index = resolveVariantIndex(ids, variante);
  const variant = index === null ? undefined : text.variants[index];
  const canonical = variant === undefined ? undefined : variantParam(ids, variant.id);
  const [picked, setPicked] = useState<string | null>(null);
  // A fase que a tela mostrava ao abrir o painel (D18); `null` com o painel fechado.
  const [panelFrom, setPanelFrom] = useState<Phase | null>(null);
  const [starting, setStarting] = useState(false);
  const changeLinkId = useId();
  const { notice, show } = useNotice();
  const changePhase = usePhaseChange(text.id);
  const cards = useStudyCards(text.id);
  const player = usePlayerState();
  // Uma escuta entregue enquanto o Detalhe está aberto (a fila reenvia em segundo plano): o total do servidor sobe.
  useRefreshStudyOnDelivery(text.id);
  const listenTotal = useListenCount(text.id, text.listens.total);

  useCanonicalSearch({
    to: '/textos/$textId',
    textId: text.id,
    search: { variante },
    canonical: { variante: canonical },
  });

  function selectVariant(id: string) {
    void navigate({
      to: '/textos/$textId',
      params: { textId: text.id },
      search: { variante: variantParam(ids, id) },
      replace: true,
      state: true,
    });
  }

  // "Textos" volta uma entrada, com a busca e os filtros da lista, quando a tela veio dela; senão abre a lista sem filtros.
  function back(event: React.MouseEvent<HTMLAnchorElement>) {
    const plain = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (plain && cameFromList(router.state.location.state)) {
      event.preventDefault();
      router.history.go(-entriesToList(router.state.location.state));
    }
  }

  const views = useMemo(() => (variant === undefined ? [] : sentenceViews(variant)), [variant]);
  const clip = player.clip && variant !== undefined && player.variantId === variant.id;
  const playingId =
    clip && picked !== null && player.status !== 'failed' && player.status !== 'missing' ? picked : null;
  const failed = clip && picked !== null && player.status === 'failed';
  // O áudio foi apagado: o motor solta o trecho (`clip` volta a falso), então o aviso vem da variante e do status.
  const missing = picked !== null && player.status === 'missing' && player.variantId === variant?.id;

  function play(sentenceId: string) {
    const sentence = variant?.sentences.find((item) => item.id === sentenceId);
    if (variant === undefined || sentence?.startMs == null || sentence.endMs == null) return;
    setPicked(sentenceId);
    getPlayer()?.playClip(variant.id, sentence.startMs, sentence.endMs);
  }

  function retry() {
    getPlayer()?.retry();
    if (picked !== null) document.getElementById(sentenceButtonId(picked))?.focus();
  }

  async function start() {
    if (starting) return;
    setStarting(true);
    const outcome = await changePhase(text.phase, 'unraveling', null);
    setStarting(false);
    if (outcome === null || outcome.status === 'not-found') return;
    if (outcome.status === 'recorded') {
      void navigate({
        to: '/textos/$textId/desvendar',
        params: { textId: text.id },
        search: { variante: canonical },
        state: originState(router.state.location.state),
      });
    } else if (outcome.status === 'conflict') {
      show({ kind: 'info', message: 'A fase mudou em outra aba.' });
    } else {
      show({ kind: 'bad', message: 'Não foi possível mudar a fase. Confira a conexão.', retry: () => start() });
    }
  }

  const languages = `${LANGUAGE_LABELS[text.language]} → ${LANGUAGE_LABELS[text.translationLanguage]}`;
  const need = variant === undefined ? ({ kind: 'sentences' } as const) : needOf(variant);

  return (
    <>
      <div className="grid gap-x-8 desk:grid-cols-[minmax(0,1fr)_330px] desk:grid-rows-[auto_auto_1fr] desk:items-start">
        <div className="desk:col-start-1">
          <DetailHeader text={text} languages={languages} variante={canonical} back={<BackToTexts onClick={back} />} />
        </div>
        {text.variants.length > 1 && variant !== undefined && (
          <div className="desk:col-start-1">
            <VariantTabs
              variants={text.variants.map((item) => ({
                id: item.id,
                label: item.label,
                reason: variantIncompleteReason(item),
              }))}
              currentId={variant.id}
              onSelect={selectVariant}
            />
          </div>
        )}
        <aside className="mt-3.5 grid min-w-0 content-start gap-3.5 desk:col-start-2 desk:row-span-3 desk:row-start-1 desk:mt-0">
          <PhaseCard
            phase={text.phase}
            textId={text.id}
            variante={canonical}
            need={need}
            hasAudio={variant?.audioFileId != null}
            starting={starting}
            onStart={() => void start()}
            onChangePhase={() => setPanelFrom(text.phase)}
            changeLinkId={changeLinkId}
          />
          <VocabularyBlock textId={text.id} language={text.language} userId={userId} />
          {variant !== undefined && variant.sentences.length > 0 && (
            <Stats
              sentenceCount={variant.sentences.length}
              audioDurationMs={variant.audioDurationMs}
              listens={{ total: listenTotal, split: listenSplit(text.listens) }}
            />
          )}
          {variant !== undefined && variant.sentences.length > 0 && (
            <CardsRow
              key={variant.id}
              summary={cardsSummary(variant)}
              busy={cards.pending.has(variant.id)}
              failed={cards.failures.has(variant.id)}
              onAddAll={() => void cards.addAll(variant.id)}
            />
          )}
          {text.notes.trim() !== '' && <NotesCard notes={text.notes} />}
          <PhaseHistory text={text} now={new Date().toISOString()} />
        </aside>
        {variant !== undefined && views.length > 0 && (
          <div className="desk:col-start-1 desk:row-start-3">
            <SentenceList
              sentences={views}
              language={text.language}
              translationLanguage={text.translationLanguage}
              hasAudio={variant.audioFileId !== null}
              playingId={playingId}
              onPlay={play}
              error={failed || missing ? <PlayFailure missing={missing} onRetry={retry} /> : null}
            />
          </div>
        )}
      </div>
      <PhaseDialog
        open={panelFrom !== null}
        from={panelFrom ?? text.phase}
        change={changePhase}
        onClose={() => setPanelFrom(null)}
        onDone={(outcome) => {
          setPanelFrom(null);
          if (outcome.status === 'conflict') show({ kind: 'info', message: 'A fase mudou em outra aba.' });
        }}
        returnFocusTo={changeLinkId}
      />
      <NoticeRegion notice={notice} />
    </>
  );
}

export function DetailPage({
  textId,
  variante,
  userId,
}: {
  textId: string;
  variante: string | undefined;
  userId: string;
}) {
  const { data } = useSuspenseQuery(studyTextQueryOptions(textId));
  if (data.status === 'not-found') return <DetailNotFound />;
  return <StudyDetail text={data.text} variante={variante} userId={userId} />;
}
