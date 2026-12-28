import { useSuspenseQuery } from '@tanstack/react-query';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { firstTimedIndex } from '@/domain/practice';
import {
  resolveVariantIndex,
  type StudySentence,
  type StudyText,
  type StudyVariant,
  variantParam,
} from '@/domain/study';
import { getPlayer } from '@/shared/audio/player';
import { ScreenAudio } from '@/shared/audio/screen-audio';
import { FloatingNotice } from '@/shared/components/floating-notice';
import { FocusFrame } from '@/shared/components/focus/focus-frame';
import { PlayFailure } from '@/shared/components/play-failure';
import { StorageFullNotice, useLasting } from '@/shared/components/storage-full-notice';
import { useFocusKeys } from '@/shared/lib/use-focus-keys';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import { cn } from '@/shared/lib/utils';
import { getListenQueue } from '@/shared/listen/listen';
import { useListenCount } from '@/shared/listen/use-listen-queue';
import { WordNotices } from '@/shared/words/word-notices';
import { DetailNotFound } from './detail-states';
import { ListenTopBar, NoAudio, QueueNotice, useUnsavedStudy } from './listen-parts';
import { Dock, PartialNotice, Reading } from './practice-parts';
import { studyTextQueryOptions } from './queries';
import { ReadingWordPanel, ReadingWordsFailure } from './reading-word-panel';
import { NoSentences } from './unravel-parts';
import { useCanonicalSearch } from './use-canonical-search';
import { useCurrentSentence, usePractice } from './use-practice';
import { useReadingWords } from './use-reading-words';
import { useRefreshStudyOnDelivery } from './use-refresh-study-on-delivery';
import { listenBlockReason } from './use-sentence-audio';
import { sentenceCards, useStudyCards } from './use-study-cards';
import { useStudyTime } from './use-study-time';
import { useWordColors, WordColorsToggle, WordLegend } from './word-colors-controls';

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

const FLOATING = 'pointer-events-auto mx-5 mb-2.5 bg-card desk:mx-auto desk:w-[calc(100%-48px)] desk:max-w-[62ch]';
const CARD = 'desk:rounded-xl desk:border desk:border-border desk:bg-card desk:p-4';

function Session({
  text,
  variant,
  variante,
  translated,
  onTranslated,
}: {
  text: StudyText;
  variant: StudyVariant;
  variante: string | undefined;
  translated: boolean;
  onTranslated: () => void;
}) {
  const sentences = variant.sentences;
  const scroller = useRef<HTMLDivElement>(null);
  const count = useListenCount(text.id, text.listens.total);
  const onListen = useStableCallback(() => {
    getListenQueue()?.enqueue({ textId: text.id, variantId: variant.id });
  });
  const practice = usePractice({ variant, initialRate: text.defaultPlaybackRate, onListen });
  useRefreshStudyOnDelivery(text.id);
  const cards = useStudyCards(text.id);
  useStudyTime({ textId: text.id, variantId: variant.id, mode: 'practice' });
  const current = useCurrentSentence(sentences);
  // Antes do primeiro toque nada está aceso (o áudio parado no começo não é "tocando a frase 1").
  const lit = current !== null && (practice.playing || (getPlayer()?.getPositionMs() ?? 0) > 0) ? current : null;
  const shown = current ?? firstTimedIndex(sentences) ?? 0;
  useFollowSentence(scroller, lit);
  const reading = useReadingWords({
    textId: text.id,
    language: text.language,
    variants: text.variants,
    sentences,
  });
  const [colorsOn, setColorsOn] = useWordColors();
  const colored = colorsOn && reading.ready;
  const failure = practice.failed || practice.missing;
  const storage = useLasting(useUnsavedStudy());
  // A folga no fim do texto, para nenhuma frase ficar presa atrás do aviso, entra com o primeiro e não sai mais:
  // tirá-la com a rolagem no fim moveria o texto.
  const [roomForNotice, setRoomForNotice] = useState(false);
  if ((failure || storage !== null) && !roomForNotice) setRoomForNotice(true);
  const listenBlocked = (index: number) => listenBlockReason(variant, sentences[index] as StudySentence);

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
      t: onTranslated,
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
      <ListenTopBar
        mode="practice"
        textId={text.id}
        variante={variante}
        number={text.number}
        title={text.title}
        language={text.language}
        variantLabel={variant.label}
        count={count}
        action={
          reading.failed ? undefined : (
            <WordColorsToggle on={colorsOn} onChange={setColorsOn} pending={!reading.ready} />
          )
        }
      />
      <QueueNotice textId={text.id} />
      <PartialNotice sentences={sentences} textId={text.id} variante={variante} />
      {reading.pick === null && <WordNotices />}
      {/* A área do texto: os avisos que chegam depois flutuam no pé dela, sem empurrar nada; antes do texto no documento, o
          "Tentar de novo" segue perto no Tab. */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <FloatingNotice>
          <StorageFullNotice until={storage} className={FLOATING} />
          {failure && <PlayFailure missing={practice.missing} onRetry={retry} className={FLOATING} />}
        </FloatingNotice>
        <Reading
          sentences={sentences}
          language={text.language}
          litIndex={lit}
          loopIndex={practice.loopIndex}
          onPick={pick}
          scroller={scroller}
          roomForNotice={roomForNotice}
          // O desenho das frases com cores vale desde a abertura (sem marcas até as palavras chegarem, ou se falharem): trocar o
          // desenho depois faria o texto quebrar em outros lugares.
          colors={
            colorsOn
              ? {
                  tokens: reading.tokens,
                  words: reading.byTerm,
                  shownIndex: shown,
                  open: reading.pick,
                  onWord: reading.open,
                }
              : undefined
          }
          // Guardada desde a abertura: a coluna dela não pode surgir com as cores e empurrar o texto.
          legend={
            colorsOn ? (
              <WordLegend count={reading.count} className={cn(CARD, !reading.ready && 'invisible')} />
            ) : undefined
          }
        />
      </div>
      {/* Depois do texto: a falha chega com a tela já lida, e acima dele o empurraria. */}
      <ReadingWordsFailure
        reading={reading}
        className="mx-5 mt-0 mb-2.5 desk:mx-auto desk:w-[calc(100%-48px)] desk:max-w-[62ch]"
      />
      {colored && (
        <ReadingWordPanel
          reading={reading}
          listenBlocked={listenBlocked}
          onListen={pick}
          cards={(index) => sentenceCards(cards, sentences[index] as StudySentence)}
        />
      )}
      <Dock
        sentences={sentences}
        translationLanguage={text.translationLanguage}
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
        translated={translated}
        onTranslated={onTranslated}
      />
    </div>
  );
}

function StudyPractice({ text, variante }: { text: StudyText; variante: string | undefined }) {
  const ids = useMemo(() => text.variants.map((variant) => variant.id), [text.variants]);
  const index = resolveVariantIndex(ids, variante);
  const variant = index === null ? undefined : text.variants[index];
  const canonical = variant === undefined ? undefined : variantParam(ids, variant.id);
  // Fica aqui, acima da sessão (que recomeça a cada variante): a escolha vale até sair da tela.
  const [translated, setTranslated] = useState(false);
  const toggleTranslation = useStableCallback(() => setTranslated((shown) => !shown));

  useCanonicalSearch({
    to: '/textos/$textId/praticar',
    textId: text.id,
    search: { variante },
    canonical: { variante: canonical },
  });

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
        <ListenTopBar
          mode="practice"
          textId={text.id}
          variante={canonical}
          number={text.number}
          title={text.title}
          language={text.language}
          variantLabel={variant.label}
          count={text.listens.total}
        />
        <NoAudio textId={text.id} variante={canonical} message="Envie o áudio para praticar lendo e ouvindo." />
      </div>
    );
  }
  return (
    <Session
      key={variant.id}
      text={text}
      variant={variant}
      variante={canonical}
      translated={translated}
      onTranslated={toggleTranslation}
    />
  );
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
