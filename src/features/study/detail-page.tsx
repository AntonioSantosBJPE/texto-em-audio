import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';
import {
  resolveVariantIndex,
  type StudyText,
  type StudyVariant,
  variantIncompleteReason,
  variantParam,
} from '@/domain/study';
import { getPlayer } from '@/shared/audio/player';
import { usePlayerState } from '@/shared/audio/use-player';
import { cameFromList, entriesToList } from '@/shared/lib/history-state';
import { LANGUAGE_LABELS } from '@/shared/lib/language-labels';
import { useListenCount, useOnListenDelivered } from '@/shared/listen/use-listen-queue';
import {
  BackLink,
  DetailHeader,
  listenSplit,
  type Need,
  NotesCard,
  PhaseCard,
  SentenceList,
  type SentenceView,
  Stats,
  sentenceButtonId,
  VariantTabs,
} from './detail-parts';
import { DetailNotFound } from './detail-states';
import { PlayFailure } from './play-failure';
import { studyKeys, studyTextQueryOptions } from './queries';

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

function StudyDetail({ text, variante }: { text: StudyText; variante: string | undefined }) {
  const navigate = useNavigate();
  const router = useRouter();
  const ids = useMemo(() => text.variants.map((variant) => variant.id), [text.variants]);
  const index = resolveVariantIndex(ids, variante);
  const variant = index === null ? undefined : text.variants[index];
  const canonical = variant === undefined ? undefined : variantParam(ids, variant.id);
  const [picked, setPicked] = useState<string | null>(null);
  const player = usePlayerState();
  const queryClient = useQueryClient();
  // Uma escuta entregue enquanto o Detalhe está aberto (a fila reenvia em segundo plano): o total do servidor sobe.
  useOnListenDelivered((item) => {
    if (item.textId === text.id) void queryClient.invalidateQueries({ queryKey: studyKeys.text(text.id) });
  });
  const listenTotal = useListenCount(text.id, text.listens.total);

  // Valor estranho, variante apagada ou a primeira escrita por extenso: a URL passa a dizer o que a tela mostra.
  // Troca a entrada, sem empilhar, e guarda de onde se veio.
  useEffect(() => {
    if (variante === canonical) return;
    void navigate({
      to: '/textos/$textId',
      params: { textId: text.id },
      search: { variante: canonical },
      replace: true,
      state: true,
    });
  }, [variante, canonical, navigate, text.id]);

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

  const languages = `${LANGUAGE_LABELS[text.language]} → ${LANGUAGE_LABELS[text.translationLanguage]}`;
  const need = variant === undefined ? ({ kind: 'sentences' } as const) : needOf(variant);

  return (
    <div className="grid gap-x-8 desk:grid-cols-[minmax(0,1fr)_330px] desk:grid-rows-[auto_auto_1fr] desk:items-start">
      <div className="desk:col-start-1">
        <DetailHeader text={text} languages={languages} variante={canonical} back={<BackLink onClick={back} />} />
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
          canPractice={variant?.audioFileId != null}
        />
        {variant !== undefined && variant.sentences.length > 0 && (
          <Stats
            sentenceCount={variant.sentences.length}
            audioDurationMs={variant.audioDurationMs}
            listens={{ total: listenTotal, split: listenSplit(text.listens) }}
          />
        )}
        {text.notes.trim() !== '' && <NotesCard notes={text.notes} />}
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
  );
}

export function DetailPage({ textId, variante }: { textId: string; variante: string | undefined }) {
  const { data } = useSuspenseQuery(studyTextQueryOptions(textId));
  if (data.status === 'not-found') return <DetailNotFound />;
  return <StudyDetail text={data.text} variante={variante} />;
}
