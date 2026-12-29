import { useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  nextSentenceIndex,
  previousSentenceIndex,
  resolveStudyPosition,
  type StudyText,
  type StudyVariant,
  variantParam,
} from '@/domain/study';
import { useScreenAudio } from '@/shared/audio/use-clip';
import { CardButton } from '@/shared/cards/card-button';
import { RemoveCardsDialog } from '@/shared/cards/remove-cards-dialog';
import { rememberRemovedSentence } from '@/shared/cards/removed-sentences';
import { FocusFrame } from '@/shared/components/focus/focus-frame';
import { PlayFailure } from '@/shared/components/play-failure';
import { BACK_TO_CARDS_LABEL } from '@/shared/lib/cards-origin';
import { useFocusKeys } from '@/shared/lib/use-focus-keys';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import { cn } from '@/shared/lib/utils';
import { WordNotices } from '@/shared/words/word-notices';
import { type Consult, ConsultNotice } from './consult-notice';
import { DetailNotFound } from './detail-states';
import { studyTextQueryOptions } from './queries';
import { ReadingWordPanel, ReadingWordsFailure, SentenceWords } from './reading-word-panel';
import { EndPanel } from './unravel-end';
import {
  KeysHint,
  NoSentences,
  SentenceSheet,
  SideList,
  StepButtons,
  StudyNotice,
  ThinProgress,
  TopBar,
} from './unravel-parts';
import { SentencePanel } from './unravel-sentence';
import { useCanonicalSearch } from './use-canonical-search';
import { useBackToCards, useCardsOrigin } from './use-cards-consult';
import { useReadingWords } from './use-reading-words';
import { useSentenceAudio } from './use-sentence-audio';
import { sentenceCards, useStudyCards } from './use-study-cards';
import { useStudyTime } from './use-study-time';
import { resumeIndex, usePositionReady, useRecordPosition } from './use-unravel-position';
import { useWordColors, WordColorsToggle, WordLegend } from './word-colors-controls';

type FocusTarget = 'end' | 'listen';

function Session({
  text,
  variant,
  index,
  variante,
  resumed,
  ready,
  consult,
}: {
  text: StudyText;
  variant: StudyVariant;
  index: number;
  // O que a URL deve dizer sobre a variante (a primeira fica de fora).
  variante: string | undefined;
  // Abriu sem `frase` na URL: a frase veio da posição salva.
  resumed: boolean;
  // Falso enquanto nada pode ser gravado: a fila sem conta, ou a tela aberta pelos cards.
  ready: boolean;
  consult: Consult | null;
}) {
  const navigate = useNavigate();
  const total = variant.sentences.length;
  const sentence = variant.sentences[index] as StudyVariant['sentences'][number];
  const [ended, setEnded] = useState(false);
  // O aviso vale até a primeira troca de frase (ou o fim).
  const [resuming, setResuming] = useState(resumed);
  const [sheetOpen, setSheetOpen] = useState(false);
  // A tradução volta a se esconder sozinha ao trocar de frase: guarda de qual frase foi revelada, não "sim ou não".
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const endHeading = useRef<HTMLHeadingElement>(null);
  const focusAfter = useRef<FocusTarget | null>(null);
  const audio = useSentenceAudio(variant, sentence);
  const cards = useStudyCards(text.id);
  const reading = useReadingWords({
    textId: text.id,
    language: text.language,
    variants: text.variants,
    sentences: variant.sentences,
  });
  const [colorsOn, setColorsOn] = useWordColors();
  const colored = colorsOn && reading.ready;
  useStudyTime({ textId: text.id, variantId: variant.id, mode: 'unravel' });
  useRecordPosition({ textId: text.id, variantId: variant.id, sentenceId: ended ? null : sentence.id, ready });
  const items = useMemo(
    () => variant.sentences.map((item) => ({ id: item.id, original: item.original })),
    [variant.sentences],
  );

  // Depois de a tela refazer-se, o foco vai para onde o controle que o tinha deixou de existir.
  useEffect(() => {
    const target = focusAfter.current;
    if (target === null) return;
    focusAfter.current = null;
    if (target === 'end') endHeading.current?.focus();
    else document.querySelector<HTMLElement>('[data-listen]')?.focus();
  });

  // A frase pedida por último: a URL só muda depois da navegação, e duas teclas seguidas não podem pedir a mesma frase.
  const latest = useRef(index);
  useEffect(() => {
    latest.current = index;
  }, [index]);

  const { stop } = audio;
  function goTo(next: number) {
    latest.current = next;
    stop();
    reading.close();
    // Voltar à frase em que a tradução estava aberta não a reabre: ao trocar, ela se esconde nos dois sentidos.
    setRevealedId(null);
    setEnded(false);
    setResuming(false);
    void navigate({
      to: '/textos/$textId/desvendar',
      params: { textId: text.id },
      search: { variante, frase: next + 1 },
      replace: true,
      state: true,
      // O roteador devolveria a lista de frases à rolagem da entrada anterior (a mesma chave, com `state: true`) e a frase
      // atual sairia da vista.
      resetScroll: false,
    });
  }

  const next = useStableCallback(() => {
    if (ended) return;
    const to = nextSentenceIndex(latest.current, total);
    if (to !== null) {
      goTo(to);
      return;
    }
    focusAfter.current = 'end';
    stop();
    setEnded(true);
    setResuming(false);
  });
  const previous = useStableCallback(() => {
    if (ended) {
      focusAfter.current = 'listen';
      setEnded(false);
      return;
    }
    const to = previousSentenceIndex(latest.current);
    if (to !== null) goTo(to);
  });
  const toggleReveal = useStableCallback(() => {
    if (ended || sentence.translation.trim() === '') return;
    setRevealedId((id) => (id === sentence.id ? null : sentence.id));
  });
  const listen = useStableCallback(() => {
    if (!ended) audio.listen();
  });
  // Espaço ouve onde quer que esteja o foco; `←` e `→` trocam de frase; `T` mostra ou esconde a tradução. O Enter fica com
  // o botão focado (comportamento do navegador): aqui ele não é tocado.
  // No fim só `←` vale: Espaço é do botão ou do rádio com o foco.
  useFocusKeys(
    ended ? { arrowleft: previous } : { Space: listen, arrowleft: previous, arrowright: next, t: toggleReveal },
  );

  function pick(to: number) {
    setSheetOpen(false);
    if (to === index) setEnded(false);
    else goTo(to);
  }

  function again() {
    focusAfter.current = 'listen';
    goTo(0);
  }

  const position = ended ? total : index + 1;
  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar
        textId={text.id}
        variante={variante}
        number={text.number}
        title={text.title}
        language={text.language}
        variantLabel={variant.label}
        counter={ended ? null : { current: position, total, onOpen: () => setSheetOpen(true) }}
        back={consult === null ? undefined : { label: BACK_TO_CARDS_LABEL[consult.kind], onBack: consult.onBack }}
        action={
          reading.failed ? undefined : (
            <WordColorsToggle on={colorsOn} onChange={setColorsOn} pending={!reading.ready} />
          )
        }
      />
      <ThinProgress percent={(position / total) * 100} className="mx-4 mt-0.5 desk:hidden" />
      <div className="grid flex-1 desk:grid-cols-[320px_minmax(0,1fr)]">
        <SideList
          items={items}
          currentIndex={ended ? null : index}
          position={position}
          language={text.language}
          onPick={pick}
        />
        <div className="flex min-w-0 flex-col px-5 pt-1.5 desk:items-center desk:px-14 desk:pt-10 desk:pb-10">
          <div className="flex w-full max-w-[640px] flex-1 flex-col">
            {reading.pick === null && <WordNotices />}
            {/* Frase nova anunciada: a região viva está sempre montada, só o conteúdo muda. */}
            <p role="status" className="sr-only">
              {ended ? '' : `Frase ${position} de ${total}: `}
              {ended ? '' : <span lang={text.language}>{sentence.original}</span>}
            </p>
            {consult !== null && <ConsultNotice consult={consult} />}
            {ended ? (
              <>
                <EndPanel
                  total={total}
                  textId={text.id}
                  variante={variante}
                  phase={text.phase}
                  hasAudio={variant.audioFileId !== null}
                  onAgain={again}
                  headingRef={endHeading}
                />
                <ReadingWordsFailure reading={reading} className="mt-3" />
              </>
            ) : (
              <>
                {consult === null && resuming && index > 0 && (
                  <StudyNotice
                    message={`Continuando da frase ${position}`}
                    action="Começar do início"
                    onAction={again}
                  />
                )}
                <SentencePanel
                  sentence={{
                    original: sentence.original,
                    translation: sentence.translation,
                    note: sentence.note,
                    language: text.language,
                    translationLanguage: text.translationLanguage,
                  }}
                  listen={{
                    blockedReason: audio.reason,
                    busy: audio.busy,
                    onListen: audio.listen,
                    alert:
                      audio.failed || audio.missing ? (
                        <PlayFailure missing={audio.missing} onRetry={audio.retry} className="mb-3.5" />
                      ) : null,
                    clip: { startMs: sentence.startMs ?? 0, endMs: sentence.endMs ?? 0, playing: audio.playing },
                  }}
                  words={
                    colored ? <SentenceWords reading={reading} index={index} text={sentence.original} /> : undefined
                  }
                  revealed={revealedId === sentence.id}
                  onToggleReveal={toggleReveal}
                  onReveal={() => setRevealedId(sentence.id)}
                  cards={
                    <CardButton
                      inCards={sentence.inCards}
                      busy={cards.pending.has(sentence.id)}
                      failure={cards.failures.get(sentence.id) ?? null}
                      onAdd={() => void cards.add(sentence.id)}
                      onRemove={() => void cards.remove(sentence.id)}
                    />
                  }
                />
                {colorsOn && (
                  <WordLegend
                    count={reading.count}
                    className={cn('mt-4 mb-3 desk:hidden', !reading.ready && 'invisible')}
                  />
                )}
                {/* A falha chega com a frase já na tela. Antes dos botões no celular, onde eles ficam presos ao pé e não se movem;
                    no computador eles seguem a frase, e o aviso vai para depois de tudo. */}
                <ReadingWordsFailure reading={reading} className="mt-3 desk:order-last" />
                <StepButtons isFirst={index === 0} isLast={index === total - 1} onPrevious={previous} onNext={next} />
                <KeysHint />
              </>
            )}
          </div>
        </div>
      </div>
      {colored && !ended && (
        <ReadingWordPanel
          reading={reading}
          listenBlocked={() => audio.reason}
          onListen={audio.listen}
          cards={(at) => sentenceCards(cards, variant.sentences[at] as StudyVariant['sentences'][number])}
        />
      )}
      <RemoveCardsDialog open={cards.confirming} onConfirm={cards.confirmRemoval} onCancel={cards.cancelRemoval} />
      <SentenceSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        items={items}
        currentIndex={ended ? null : index}
        language={text.language}
        onPick={pick}
      />
    </div>
  );
}

function StudyUnravel({
  text,
  variante,
  frase,
}: {
  text: StudyText;
  variante: string | undefined;
  frase: number | undefined;
}) {
  const ids = useMemo(() => text.variants.map((variant) => variant.id), [text.variants]);
  const positionReady = usePositionReady();
  const { fromCards, origin } = useCardsOrigin(text.id);
  const backToCards = useBackToCards();
  // Em consulta não há posição a esperar da fila: só a hidratação, para saber que é consulta.
  const ready = fromCards ? origin !== null : positionReady;
  const holds = (variant: StudyVariant) => variant.sentences.some((sentence) => sentence.id === origin?.sentenceId);
  const missing = origin !== null && !text.variants.some(holds) ? origin.sentenceId : null;
  useEffect(() => {
    if (missing !== null) rememberRemovedSentence(missing);
  }, [missing]);
  const position = resolveStudyPosition(
    text.variants.map((variant) => ({ id: variant.id, sentenceCount: variant.sentences.length })),
    { variant: variante, sentence: frase },
  );
  let variant = position === null ? undefined : text.variants[position.variantIndex];
  // Sem `frase` (ou com a de uma variante que não existe mais) a tela retoma a posição salva.
  const fromUrl = frase !== undefined && (variante === undefined || variante === variant?.id);
  let index = position?.sentenceIndex ?? null;
  if (origin !== null && !fromUrl) {
    // Pelos cards vale a frase do card, onde quer que esteja; a posição salva não entra.
    const found = text.variants.find(holds);
    if (found !== undefined) {
      variant = found;
      index = found.sentences.findIndex((sentence) => sentence.id === origin.sentenceId);
    }
  } else if (index !== null && variant !== undefined && !fromUrl) index = resumeIndex(variant, positionReady);
  const canonicalVariant = variant === undefined ? undefined : variantParam(ids, variant.id);
  const canonicalSentence = index === null ? undefined : index + 1;

  useCanonicalSearch({
    to: '/textos/$textId/desvendar',
    textId: text.id,
    search: { variante, frase },
    canonical: { variante: canonicalVariant, frase: canonicalSentence },
    enabled: ready,
  });

  const consult = origin === null ? null : { kind: origin.kind, missing: missing !== null, onBack: backToCards };
  if (variant === undefined || index === null) {
    return (
      <FocusFrame>
        <NoSentences
          textId={text.id}
          variante={canonicalVariant}
          notice={consult === null ? undefined : <ConsultNotice consult={consult} />}
        />
      </FocusFrame>
    );
  }
  return (
    <Session
      key={variant.id}
      text={text}
      variant={variant}
      index={index}
      variante={canonicalVariant}
      resumed={!fromUrl}
      ready={ready && !fromCards}
      consult={consult}
    />
  );
}

export function UnravelPage({
  textId,
  variante,
  frase,
}: {
  textId: string;
  variante: string | undefined;
  frase: number | undefined;
}) {
  const { data } = useSuspenseQuery(studyTextQueryOptions(textId));
  useScreenAudio();
  const { origin } = useCardsOrigin(textId);
  // O texto apagado leva a frase junto.
  const gone = data.status === 'not-found' ? (origin?.sentenceId ?? null) : null;
  useEffect(() => {
    if (gone !== null) rememberRemovedSentence(gone);
  }, [gone]);
  if (data.status === 'not-found') {
    return (
      <FocusFrame>
        <DetailNotFound />
      </FocusFrame>
    );
  }
  return <StudyUnravel text={data.text} variante={variante} frase={frase} />;
}
