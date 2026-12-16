import { useSuspenseQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useRef } from 'react';
import {
  defaultRepeatMode,
  type RepeatMode,
  type RepeatSearch,
  repeatModeFromSearch,
  repeatSearchOf,
  steppedRepeat,
} from '@/domain/repeat';
import { resolveVariantIndex, type StudyText, type StudyVariant, variantParam } from '@/domain/study';
import { FocusFrame } from '@/shared/components/focus/focus-frame';
import { listenSplit, PHASE_INFO } from '@/shared/lib/phases';
import { useFocusKeys } from '@/shared/lib/use-focus-keys';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import { getListenQueue } from '@/shared/listen/listen';
import { useListenCount } from '@/shared/listen/use-listen-queue';
import { DetailNotFound } from './detail-states';
import {
  DominateControls,
  DominateRing,
  DoneView,
  KeyHints,
  RepeatBox,
  RepeatDots,
  RepeatStatusLine,
  ThisText,
} from './dominate-parts';
import { ListenTopBar, NoAudio, QueueNotice } from './listen-parts';
import { PlayFailure } from './play-failure';
import { studyTextQueryOptions } from './queries';
import { useListenSession } from './use-listen-session';
import { useRefreshStudyOnDelivery } from './use-refresh-study-on-delivery';
import { useRepeatRun } from './use-repeat-run';
import { useScreenAudio } from './use-sentence-audio';
import { useStudyTime } from './use-study-time';

type Search = { variante: string | undefined } & RepeatSearch;

function Session({
  text,
  variant,
  variante,
  mode,
  onSearch,
}: {
  text: StudyText;
  variant: StudyVariant;
  variante: string | undefined;
  mode: RepeatMode;
  onSearch: (next: RepeatMode) => void;
}) {
  const durationMs = variant.audioDurationMs ?? 0;
  const count = useListenCount(text.id, text.listens.total);
  const onListen = useStableCallback(() => {
    getListenQueue()?.enqueue({ textId: text.id, variantId: variant.id });
  });
  const session = useListenSession({ variant, initialRate: text.defaultPlaybackRate, onListen });
  const repeat = useRepeatRun({ session, mode, durationMs });
  useRefreshStudyOnDelivery(text.id);
  useStudyTime({ textId: text.id, variantId: variant.id, mode: 'dominate' });

  const slower = useStableCallback(() => session.stepRate(-1));
  const faster = useStableCallback(() => session.stepRate(1));
  // Espaço toca e pausa onde quer que esteja o foco; Enter fica com o botão focado. A lista de velocidade aberta também
  // barra as teclas. `+` pede Shift no teclado comum; `=` é a mesma tecla sem ele.
  useFocusKeys(
    {
      Space: repeat.toggle,
      arrowleft: repeat.skipBack,
      arrowright: repeat.skipForward,
      '-': slower,
      '+': faster,
      '=': faster,
    },
    { extraBlockSelector: '[role="menu"]' },
  );

  const onKind = useStableCallback((kind: RepeatMode['kind']) => {
    if (kind !== mode.kind) onSearch(defaultRepeatMode(kind));
  });
  const onStep = useStableCallback((direction: 1 | -1) => onSearch(steppedRepeat(mode, direction)));
  const retry = useStableCallback(() => {
    session.retry();
    document.querySelector<HTMLElement>('[data-play]')?.focus();
  });

  // Depois de "Ouvir mais" o botão de tocar volta à tela: o foco vai para ele.
  const wasDone = useRef(false);
  useEffect(() => {
    if (wasDone.current && !repeat.done) document.querySelector<HTMLElement>('[data-play]')?.focus();
    wasDone.current = repeat.done;
  }, [repeat.done]);

  return (
    <div data-dominate="" className="flex min-h-dvh flex-col">
      <ListenTopBar
        mode="dominate"
        textId={text.id}
        variante={variante}
        number={text.number}
        title={text.title}
        language={text.language}
        variantLabel={variant.label}
        count={count}
      />
      <QueueNotice textId={text.id} />
      {(session.failed || session.missing) && (
        <PlayFailure
          missing={session.missing}
          onRetry={retry}
          className="mx-4 mt-2.5 mb-0 desk:mx-auto desk:w-[calc(100%-48px)] desk:max-w-[900px]"
        />
      )}
      <div className="grid flex-1 content-start desk:grid-cols-[1fr_340px] desk:grid-rows-[auto_1fr]">
        <div className="flex flex-col items-center px-0 pt-1.5 pb-6 text-center desk:row-span-2 desk:justify-center desk:p-10">
          <DominateRing durationMs={durationMs} playing={session.playing} atEnd={repeat.done} />
          <RepeatDots mode={mode} run={repeat.run} done={repeat.done} />
          {repeat.done ? (
            <DoneView mode={mode} run={repeat.run} textId={text.id} variante={variante} onAgain={repeat.again} />
          ) : (
            <>
              <div className="mt-3.5">
                <RepeatStatusLine mode={mode} run={repeat.run} elapsedMs={repeat.elapsedMs} />
              </div>
              <div className="mt-3">
                <DominateControls
                  playing={session.playing}
                  busy={session.busy}
                  rate={session.rate}
                  onToggle={repeat.toggle}
                  onBack={repeat.skipBack}
                  onForward={repeat.skipForward}
                  onRate={session.changeRate}
                />
              </div>
              <KeyHints />
            </>
          )}
        </div>
        <aside
          aria-label="Repetição"
          className="w-full desk:col-start-2 desk:row-start-1 desk:border-l desk:border-border desk:bg-card/50 desk:px-[22px] desk:pt-6"
        >
          <div className={repeat.done ? 'max-desk:hidden' : undefined}>
            <RepeatBox mode={mode} onKind={onKind} onStep={onStep} />
          </div>
        </aside>
        <aside
          aria-label="Neste texto"
          className="max-desk:hidden desk:col-start-2 desk:row-start-2 desk:border-l desk:border-border desk:bg-card/50 desk:px-[22px] desk:pt-3.5 desk:pb-6"
        >
          <ThisText count={count} phaseLabel={PHASE_INFO[text.phase].activity} split={listenSplit(text.listens)} />
        </aside>
      </div>
    </div>
  );
}

function StudyDominate({ text, search }: { text: StudyText; search: Search }) {
  const navigate = useNavigate();
  const ids = useMemo(() => text.variants.map((variant) => variant.id), [text.variants]);
  const index = resolveVariantIndex(ids, search.variante);
  const variant = index === null ? undefined : text.variants[index];
  const canonical = variant === undefined ? undefined : variantParam(ids, variant.id);
  const mode = useMemo(
    () => repeatModeFromSearch({ repetir: search.repetir, minutos: search.minutos }),
    [search.repetir, search.minutos],
  );
  const wanted = repeatSearchOf(mode);

  const go = useStableCallback((variante: string | undefined, next: RepeatMode) => {
    void navigate({
      to: '/textos/$textId/dominar',
      params: { textId: text.id },
      search: { variante, ...repeatSearchOf(next) },
      replace: true,
      state: true,
    });
  });

  // A URL passa a dizer o que a tela mostra (variante que não existe, valor fora do limite), sem empilhar.
  const sameUrl =
    search.variante === canonical && search.repetir === wanted.repetir && search.minutos === wanted.minutos;
  useEffect(() => {
    if (!sameUrl) go(canonical, mode);
  }, [sameUrl, canonical, mode, go]);

  if (variant === undefined || variant.audioFileId === null || variant.audioDurationMs === null) {
    return (
      <div className="flex min-h-dvh flex-col">
        <ListenTopBar
          mode="dominate"
          textId={text.id}
          variante={canonical}
          number={text.number}
          title={text.title}
          language={text.language}
          variantLabel={variant?.label ?? ''}
          count={null}
        />
        <NoAudio
          textId={text.id}
          variante={canonical}
          title="Este texto ainda não tem áudio."
          message="Para ouvir no Dominar, envie o áudio."
        />
      </div>
    );
  }
  return (
    <Session
      key={variant.id}
      text={text}
      variant={variant}
      variante={canonical}
      mode={mode}
      onSearch={(next) => go(canonical, next)}
    />
  );
}

// Pausa o que tocava ao entrar e para o trecho ao sair. Irmã que vem antes da tela: o efeito dela roda antes de a sessão
// carregar o áudio do Dominar (o de um pai rodaria depois e cancelaria a carga).
function ScreenAudio() {
  useScreenAudio();
  return null;
}

export function DominatePage({
  textId,
  variante,
  repetir,
  minutos,
}: {
  textId: string;
  variante: string | undefined;
  repetir: number | undefined;
  minutos: number | undefined;
}) {
  const { data } = useSuspenseQuery(studyTextQueryOptions(textId));
  return (
    <>
      <ScreenAudio />
      {data.status === 'not-found' ? (
        <FocusFrame>
          <DetailNotFound />
        </FocusFrame>
      ) : (
        <StudyDominate text={data.text} search={{ variante, repetir, minutos }} />
      )}
    </>
  );
}
