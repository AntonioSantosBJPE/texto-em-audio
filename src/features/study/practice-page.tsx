import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type RefObject, useEffect, useMemo, useRef } from 'react';
import { firstTimedIndex } from '@/domain/practice';
import { resolveVariantIndex, type StudyText, type StudyVariant, variantParam } from '@/domain/study';
import { getPlayer } from '@/shared/audio/player';
import { FocusFrame } from '@/shared/components/focus/focus-frame';
import { useFocusKeys } from '@/shared/lib/use-focus-keys';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import { getListenQueue } from '@/shared/listen/listen';
import { useListenCount, useOnListenDelivered } from '@/shared/listen/use-listen-queue';
import { DetailNotFound } from './detail-states';
import { PlayFailure } from './play-failure';
import { Dock, NoAudio, PartialNotice, PracticeTopBar, QueueNotice, Reading } from './practice-parts';
import { studyKeys, studyTextQueryOptions } from './queries';
import { NoSentences } from './unravel-parts';
import { useCurrentSentence, usePractice } from './use-practice';
import { useScreenAudio } from './use-sentence-audio';

// A rolagem da mão tem a vez: depois dela a tela deixa de seguir a frase por este tempo.
export const FOLLOW_PAUSE_MS = 4000;

// A tela rola para manter a frase que toca à vista, sem brigar com quem está rolando.
function useFollowSentence(scroller: RefObject<HTMLDivElement | null>, lit: number | null) {
  const lastTouch = useRef(Number.NEGATIVE_INFINITY);
  useEffect(() => {
    const element = scroller.current;
    if (element === null) return;
    const mark = () => {
      lastTouch.current = Date.now();
    };
    element.addEventListener('wheel', mark, { passive: true });
    element.addEventListener('touchmove', mark, { passive: true });
    return () => {
      element.removeEventListener('wheel', mark);
      element.removeEventListener('touchmove', mark);
    };
  }, [scroller]);
  useEffect(() => {
    if (lit === null || Date.now() - lastTouch.current < FOLLOW_PAUSE_MS) return;
    // A ausência do método é só do ambiente de teste.
    scroller.current?.querySelector(`[data-sentence="${lit}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [scroller, lit]);
}

// O servidor confirmou a escuta: a consulta do texto busca o total novo (o contador não desce enquanto isso, ver `useListenCount`).
function useRefreshOnDelivery(textId: string) {
  const queryClient = useQueryClient();
  useOnListenDelivered((item) => {
    if (item.textId === textId) void queryClient.invalidateQueries({ queryKey: studyKeys.text(textId) });
  });
}

function Session({
  text,
  variant,
  variante,
}: {
  text: StudyText;
  variant: StudyVariant;
  variante: string | undefined;
}) {
  const sentences = variant.sentences;
  const scroller = useRef<HTMLDivElement>(null);
  const count = useListenCount(text.id, text.listens.total);
  const onListen = useStableCallback(() => {
    getListenQueue()?.enqueue({ textId: text.id, variantId: variant.id });
  });
  const practice = usePractice({ variant, initialRate: text.defaultPlaybackRate, onListen });
  useRefreshOnDelivery(text.id);
  const current = useCurrentSentence(sentences);
  // Antes do primeiro toque nada está aceso (o áudio parado no começo não é "tocando a frase 1").
  const lit = current !== null && (practice.playing || (getPlayer()?.getPositionMs() ?? 0) > 0) ? current : null;
  const shown = current ?? firstTimedIndex(sentences) ?? 0;
  useFollowSentence(scroller, lit);

  const slower = useStableCallback(() => practice.stepRate(-1));
  const faster = useStableCallback(() => practice.stepRate(1));
  // Espaço toca e pausa onde quer que esteja o foco; Enter fica com o botão focado. A lista de velocidade aberta também
  // barra as teclas. `+` pede Shift no teclado comum; `=` é a mesma tecla sem ele.
  useFocusKeys(
    {
      Space: practice.toggle,
      arrowleft: practice.previous,
      arrowright: practice.next,
      r: practice.toggleLoop,
      '-': slower,
      '+': faster,
      '=': faster,
    },
    { extraBlockSelector: '[role="menu"]' },
  );
  const pick = useStableCallback((index: number) => practice.jumpTo(index, true));
  const retry = useStableCallback(() => {
    practice.retry();
    document.querySelector<HTMLElement>('[data-play]')?.focus();
  });

  return (
    <div data-practice="" className="flex h-dvh flex-col">
      <PracticeTopBar
        textId={text.id}
        variante={variante}
        number={text.number}
        title={text.title}
        language={text.language}
        variantLabel={variant.label}
        count={count}
      />
      <QueueNotice textId={text.id} />
      <PartialNotice sentences={sentences} textId={text.id} variante={variante} />
      {(practice.failed || practice.missing) && (
        <PlayFailure
          missing={practice.missing}
          onRetry={retry}
          className="mx-5 mt-2.5 mb-0 desk:mx-auto desk:w-[calc(100%-48px)] desk:max-w-[62ch]"
        />
      )}
      <Reading
        sentences={sentences}
        language={text.language}
        litIndex={lit}
        loopIndex={practice.loopIndex}
        onPick={pick}
        scroller={scroller}
      />
      <Dock
        sentences={sentences}
        litIndex={lit}
        shownIndex={shown}
        loopIndex={practice.loopIndex}
        durationMs={variant.audioDurationMs ?? 0}
        playing={practice.playing}
        busy={practice.busy}
        rate={practice.rate}
        onPick={pick}
        onToggle={practice.toggle}
        onPrevious={practice.previous}
        onNext={practice.next}
        onLoop={practice.toggleLoop}
        onRate={practice.changeRate}
      />
    </div>
  );
}

function StudyPractice({ text, variante }: { text: StudyText; variante: string | undefined }) {
  const navigate = useNavigate();
  const ids = useMemo(() => text.variants.map((variant) => variant.id), [text.variants]);
  const index = resolveVariantIndex(ids, variante);
  const variant = index === null ? undefined : text.variants[index];
  const canonical = variant === undefined ? undefined : variantParam(ids, variant.id);

  // Variante que não existe (ou escrita à toa): a URL passa a dizer o que a tela mostra, sem empilhar.
  useEffect(() => {
    if (variante === canonical) return;
    void navigate({
      to: '/textos/$textId/praticar',
      params: { textId: text.id },
      search: { variante: canonical },
      replace: true,
      state: true,
    });
  }, [variante, canonical, navigate, text.id]);

  if (variant === undefined || variant.sentences.length === 0) {
    return (
      <FocusFrame>
        <NoSentences textId={text.id} variante={canonical} />
      </FocusFrame>
    );
  }
  if (variant.audioFileId === null || variant.audioDurationMs === null) {
    return (
      <div className="flex min-h-dvh flex-col">
        <PracticeTopBar
          textId={text.id}
          variante={canonical}
          number={text.number}
          title={text.title}
          language={text.language}
          variantLabel={variant.label}
          count={text.listens.total}
        />
        <NoAudio textId={text.id} variante={canonical} />
      </div>
    );
  }
  return <Session key={variant.id} text={text} variant={variant} variante={canonical} />;
}

// Pausa o que tocava ao entrar e para o trecho ao sair. Irmã que vem antes da tela: o efeito dela roda antes de a sessão
// carregar o áudio do Praticar (o de um pai rodaria depois e cancelaria a carga).
function ScreenAudio() {
  useScreenAudio();
  return null;
}

export function PracticePage({ textId, variante }: { textId: string; variante: string | undefined }) {
  const { data } = useSuspenseQuery(studyTextQueryOptions(textId));
  return (
    <>
      <ScreenAudio />
      {data.status === 'not-found' ? (
        <FocusFrame>
          <DetailNotFound />
        </FocusFrame>
      ) : (
        <StudyPractice text={data.text} variante={variante} />
      )}
    </>
  );
}
