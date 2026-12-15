import { Link, useLocation } from '@tanstack/react-router';
import { ChevronLeft, Headphones, Pause, Play, Repeat, SkipBack, SkipForward } from 'lucide-react';
import { type RefObject, useEffect, useRef } from 'react';
import { formatRate, isTimed, PLAYBACK_RATES, type PlaybackRate, paragraphsOf, untimedCount } from '@/domain/practice';
import type { StudySentence } from '@/domain/study';
import { getPlayer } from '@/shared/audio/player';
import { usePlayerPosition } from '@/shared/audio/use-player';
import { formatDuration } from '@/shared/lib/format-duration';
import { originState } from '@/shared/lib/history-state';
import { useCssVar } from '@/shared/lib/use-css-var';
import { cn } from '@/shared/lib/utils';
import { useListenQueueState } from '@/shared/listen/use-listen-queue';
import { Button, buttonVariants } from '@/shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { Kbd } from '@/shared/ui/kbd';
import { ModeSwitch } from './mode-switch';

// O número de escutas do texto. A região viva está sempre montada: o número novo é anunciado, e pulsa quando sobe.
export function ListenCounter({ count }: { count: number }) {
  const initial = useRef(count);
  return (
    <span
      role="status"
      className="inline-flex min-h-11 items-center gap-1.5 px-1 font-mono text-[13px] font-semibold text-muted-foreground"
    >
      <Headphones aria-hidden className="size-4" />
      <b
        key={count}
        className={cn('text-[15px] text-foreground', count > initial.current && 'inline-block animate-bump')}
      >
        {count}
      </b>
      <span className="font-medium max-desk:sr-only">{count === 1 ? 'escuta' : 'escutas'}</span>
    </span>
  );
}

// Voltar, título, modos e contador. No computador os modos ficam no centro; no celular, numa linha abaixo.
export function PracticeTopBar({
  textId,
  variante,
  number,
  title,
  language,
  variantLabel,
  count,
}: {
  textId: string;
  variante: string | undefined;
  number: number;
  title: string;
  language: string;
  variantLabel: string;
  count: number;
}) {
  const origin = originState(useLocation({ select: (location) => location.state }));
  return (
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 border-b border-border bg-card py-1.5 pr-3 pl-2 desk:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] desk:gap-4 desk:px-[22px] desk:py-3.5">
      <div className="flex min-w-0 items-center gap-2">
        <Link
          to="/textos/$textId"
          params={{ textId }}
          search={{ variante }}
          state={origin}
          aria-label="Voltar ao texto"
          className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'size-11 shrink-0')}
        >
          <ChevronLeft aria-hidden />
        </Link>
        <div className="flex min-w-0 flex-col">
          <small className="block truncate font-mono text-[10.5px] font-medium text-muted-foreground uppercase desk:text-[11px]">
            #{String(number).padStart(3, '0')}
            {variantLabel === '' ? '' : ` · ${variantLabel}`}
          </small>
          <h1 lang={language} className="m-0 truncate font-read text-[15px] leading-tight font-medium desk:text-[17px]">
            {title}
          </h1>
        </div>
      </div>
      <div className="justify-self-end desk:order-last">
        <ListenCounter count={count} />
      </div>
      <ModeSwitch
        mode="practice"
        textId={textId}
        variante={variante}
        className="col-span-2 mt-1 mb-0.5 ml-2 desk:col-span-1 desk:m-0 desk:w-[260px]"
      />
    </header>
  );
}

// A frase que toca vai enchendo, pelo CSSOM e nunca por `style=` (a CSP barra o atributo vindo do HTML do servidor).
function KaraokeFill({
  root,
  active,
  sentence,
}: {
  root: RefObject<HTMLElement | null>;
  active: number | null;
  sentence: StudySentence | undefined;
}) {
  useEffect(() => {
    const player = getPlayer();
    const container = root.current?.closest('[data-practice]');
    if (player === null || !container || active === null || sentence === undefined || !isTimed(sentence)) return;
    const { startMs, endMs } = sentence;
    const targets = [...container.querySelectorAll<HTMLElement>(`[data-sentence="${active}"],[data-fill="${active}"]`)];
    const paint = () => {
      const done = String(Math.min(1, Math.max(0, (player.getPositionMs() - startMs) / (endMs - startMs))));
      for (const target of targets) target.style.setProperty('--p', done);
    };
    paint();
    const stop = player.subscribePosition(paint);
    return () => {
      stop();
      for (const target of targets) target.style.removeProperty('--p');
    };
  }, [root, active, sentence]);
  return null;
}

const SENTENCE =
  'inline cursor-pointer scroll-my-24 rounded-[4px] bg-[linear-gradient(var(--highlight),var(--highlight))] bg-no-repeat bg-[length:0_100%] p-0 text-left align-baseline [overflow-wrap:anywhere] box-decoration-clone transition-colors hover:underline hover:decoration-muted-foreground hover:decoration-dotted hover:underline-offset-[5px]';

export type ReadingProps = {
  sentences: readonly StudySentence[];
  language: string;
  // A frase que toca (acesa) e a que se repete.
  litIndex: number | null;
  loopIndex: number | null;
  onPick: (index: number) => void;
  scroller: RefObject<HTMLDivElement | null>;
};

// O texto inteiro em parágrafos. Frase com tempo é botão; sem tempo, texto comum e apagado (D11).
export function Reading({ sentences, language, litIndex, loopIndex, onPick, scroller }: ReadingProps) {
  const paragraphs = paragraphsOf(sentences);
  return (
    <div
      ref={scroller}
      className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-8 [overscroll-behavior:contain] desk:px-6 desk:pt-11 desk:pb-6"
    >
      <KaraokeFill root={scroller} active={litIndex} sentence={litIndex === null ? undefined : sentences[litIndex]} />
      <div lang={language} className="mx-auto max-w-[62ch] font-read text-[19px] leading-[1.85] desk:text-[22px]">
        {paragraphs.map((indexes) => (
          <p key={indexes[0]} className="mb-[0.75em]">
            {indexes.map((index) => {
              const sentence = sentences[index] as StudySentence;
              const lit = litIndex === index;
              if (!isTimed(sentence)) {
                return (
                  <span key={sentence.id} className="text-muted-foreground [overflow-wrap:anywhere]">
                    {sentence.original}{' '}
                  </span>
                );
              }
              return (
                <span key={sentence.id}>
                  <button
                    type="button"
                    data-sentence={index}
                    data-loop={loopIndex === index ? '' : undefined}
                    aria-current={lit ? 'true' : undefined}
                    onClick={() => onPick(index)}
                    className={cn(
                      SENTENCE,
                      litIndex !== null &&
                        index < litIndex &&
                        'text-[color-mix(in_oklab,var(--foreground)_62%,var(--background))]',
                      lit && 'bg-highlight-soft bg-[length:calc(var(--p,0)*100%)_100%]',
                      loopIndex === index &&
                        'outline-[1.5px] outline-offset-[3px] outline-phase-praticar outline-dashed',
                    )}
                  >
                    {sentence.original}
                  </button>{' '}
                </span>
              );
            })}
          </p>
        ))}
      </div>
    </div>
  );
}

const SEGMENT = 'flex h-11 min-w-0 shrink grow-[var(--d,1)] basis-0 items-center desk:h-[30px]';

function Segment({
  sentence,
  index,
  state,
  looping,
  onPick,
}: {
  sentence: StudySentence;
  index: number;
  state: 'past' | 'current' | 'future';
  looping: boolean;
  onPick: (index: number) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const timed = isTimed(sentence);
  useCssVar(ref, '--d', String(isTimed(sentence) ? (sentence.endMs - sentence.startMs) / 1000 : 1));
  const bar = (
    <i
      data-fill={timed ? index : undefined}
      className={cn(
        'relative block h-2 w-full overflow-hidden rounded-[2px] bg-muted transition-[height] duration-150 after:absolute after:inset-0 after:origin-left after:scale-x-[var(--p,0)] after:bg-phase-praticar after:content-[""]',
        state === 'past' && '[--p:1]',
        state === 'current' && 'h-[18px]',
        !timed && 'bg-[repeating-linear-gradient(135deg,var(--muted)_0_4px,transparent_4px_7px)] after:hidden',
        looping && 'outline-[1.5px] outline-offset-1 outline-phase-praticar outline-dashed',
      )}
    />
  );
  if (!timed) {
    return (
      <span ref={ref} className={SEGMENT}>
        {bar}
      </span>
    );
  }
  return (
    // A barra repete as frases do texto, que já são botões lidos em ordem: aqui só o toque e o mouse.
    <button
      ref={ref}
      type="button"
      tabIndex={-1}
      title={sentence.original}
      data-track={index}
      onClick={() => onPick(index)}
      className={cn(SEGMENT, 'cursor-pointer')}
    >
      {bar}
    </button>
  );
}

// A trilha do protótipo: um segmento por frase, largura pela duração, progresso na atual. Também pula.
export function SentenceTrack({
  sentences,
  litIndex,
  loopIndex,
  onPick,
}: Pick<ReadingProps, 'sentences' | 'litIndex' | 'loopIndex' | 'onPick'>) {
  return (
    <div aria-hidden className="mt-1 mb-0.5 flex gap-0.5">
      {sentences.map((sentence, index) => (
        <Segment
          key={sentence.id}
          sentence={sentence}
          index={index}
          state={litIndex === null || index > litIndex ? 'future' : index === litIndex ? 'current' : 'past'}
          looping={loopIndex === index}
          onPick={onPick}
        />
      ))}
    </div>
  );
}

// "0:05 / 0:36": a posição andando de segundo em segundo, sem redesenhar o resto da tela.
function TimeMeta({ durationMs, shownIndex, total }: { durationMs: number; shownIndex: number; total: number }) {
  const position = usePlayerPosition(1000);
  return (
    <div className="flex justify-between font-mono text-xs font-medium text-muted-foreground">
      <span>
        {formatDuration(position)} / {formatDuration(durationMs)}
      </span>
      <span>
        frase {shownIndex + 1}/{total}
      </span>
    </div>
  );
}

function SpeedMenu({ rate, onChange }: { rate: PlaybackRate; onChange: (rate: PlaybackRate) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Velocidade ${formatRate(rate)}`}
        className="inline-flex h-11 min-w-16 cursor-pointer items-center justify-center rounded-full border border-border bg-card px-3 font-mono text-[13px] font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring data-popup-open:bg-muted"
      >
        {formatRate(rate)}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" className="min-w-[150px]">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Velocidade</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={String(rate)}
            onValueChange={(value) => {
              const chosen = PLAYBACK_RATES.find((option) => String(option) === value);
              if (chosen !== undefined) onChange(chosen);
            }}
          >
            {PLAYBACK_RATES.map((option) => (
              <DropdownMenuRadioItem key={option} value={String(option)} className="font-mono">
                {formatRate(option)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export type DockProps = {
  sentences: readonly StudySentence[];
  litIndex: number | null;
  shownIndex: number;
  loopIndex: number | null;
  durationMs: number;
  playing: boolean;
  busy: boolean;
  rate: PlaybackRate;
  onPick: (index: number) => void;
  onToggle: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onLoop: () => void;
  onRate: (rate: PlaybackRate) => void;
};

// A base da tela: trilha, tempo, controles e, no computador, as teclas.
export function Dock(props: DockProps) {
  const { sentences, litIndex, shownIndex, loopIndex, durationMs, playing, busy, rate } = props;
  return (
    <div className="border-t border-border bg-card px-4 pt-0.5 pb-5 max-desk:rounded-t-[22px] desk:pt-1.5 desk:pb-[18px]">
      <div className="mx-auto max-w-[760px] desk:px-6">
        <SentenceTrack sentences={sentences} litIndex={litIndex} loopIndex={loopIndex} onPick={props.onPick} />
        <TimeMeta durationMs={durationMs} shownIndex={shownIndex} total={sentences.length} />
        <div className="mt-2.5 flex items-center justify-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Repetir a frase"
            aria-pressed={loopIndex !== null}
            className={cn(
              'size-11',
              loopIndex !== null &&
                'bg-[color-mix(in_oklab,var(--phase-praticar)_16%,transparent)] text-phase-praticar',
            )}
            onClick={props.onLoop}
          >
            <Repeat aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Frase anterior"
            className="size-11"
            onClick={props.onPrevious}
          >
            <SkipBack aria-hidden />
          </Button>
          <Button
            type="button"
            data-play=""
            aria-label={busy ? 'Carregando' : playing ? 'Pausar' : 'Tocar'}
            aria-busy={busy || undefined}
            className="size-14 rounded-full bg-foreground p-0 text-background hover:bg-foreground/90"
            onClick={props.onToggle}
          >
            {busy ? (
              <span className="size-[18px] animate-spin rounded-full border-2 border-background/40 border-t-background motion-reduce:animate-none" />
            ) : playing ? (
              <Pause aria-hidden className="size-[22px] fill-current" />
            ) : (
              <Play aria-hidden className="size-[22px] fill-current" />
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Próxima frase"
            className="size-11"
            onClick={props.onNext}
          >
            <SkipForward aria-hidden />
          </Button>
          <SpeedMenu rate={rate} onChange={props.onRate} />
        </div>
        <p className="mt-3 flex flex-wrap justify-center gap-3.5 text-[12.5px] text-muted-foreground max-desk:hidden">
          <span>
            <Kbd>espaço</Kbd> tocar
          </span>
          <span>
            <Kbd>←</Kbd> <Kbd>→</Kbd> frase
          </span>
          <span>
            <Kbd>R</Kbd> repetir a frase
          </span>
          <span>
            <Kbd>-</Kbd> <Kbd>+</Kbd> velocidade
          </span>
        </p>
      </div>
    </div>
  );
}

// Marcação pela metade (D11): toca e conta, mas as frases sem tempo não acendem nem pulam.
export function PartialNotice({
  sentences,
  textId,
  variante,
}: {
  sentences: readonly StudySentence[];
  textId: string;
  variante: string | undefined;
}) {
  const missing = untimedCount(sentences);
  if (missing === 0) return null;
  return (
    <div
      role="note"
      className="mx-5 mt-2.5 flex flex-wrap items-center justify-between gap-2.5 rounded-[10px] border border-dashed border-phase-praticar/60 bg-card px-3 py-2 text-[13.5px] desk:mx-auto desk:w-[calc(100%-48px)] desk:max-w-[62ch]"
    >
      <span>
        Falta marcar {missing} de {sentences.length} frases. Elas não acendem nem pulam.
      </span>
      <Link
        to="/textos/$textId/editar"
        params={{ textId }}
        search={{ passo: 3, modo: 'marcar', variante }}
        className="font-medium text-foreground underline underline-offset-[3px] max-desk:flex max-desk:min-h-11 max-desk:items-center"
      >
        Marcar frases
      </Link>
    </div>
  );
}

// D6: o aviso só aparece quando a escuta espera há mais de 1 h; antes disso ela sobe no contador e vai sozinha.
export function QueueNotice({ textId }: { textId: string }) {
  const { stale, pendingByText } = useListenQueueState();
  const waiting = pendingByText[textId] ?? 0;
  if (!stale || waiting === 0) return null;
  return (
    <p
      role="status"
      className="mx-5 mt-1.5 text-center text-[12.5px] text-muted-foreground desk:mx-auto desk:w-[calc(100%-48px)] desk:max-w-[62ch]"
    >
      {waiting === 1 ? '1 escuta ainda não foi enviada.' : `${waiting} escutas ainda não foram enviadas.`} Vai quando a
      conexão voltar.
    </p>
  );
}

export function NoAudio({ textId, variante }: { textId: string; variante: string | undefined }) {
  const origin = originState(useLocation({ select: (location) => location.state }));
  return (
    <div className="m-auto grid max-w-[340px] justify-items-center gap-2.5 px-6 py-[30px] text-center">
      <h2 className="font-read text-[21px] leading-tight font-medium">Este texto ainda não tem áudio</h2>
      <p className="text-[13px] text-muted-foreground">Envie o áudio para praticar lendo e ouvindo.</p>
      <Link
        to="/textos/$textId/editar"
        params={{ textId }}
        search={{ passo: 3, variante }}
        className={cn(buttonVariants(), 'min-h-11 w-full')}
      >
        Enviar áudio
      </Link>
      <Link
        to="/textos/$textId"
        params={{ textId }}
        search={{ variante }}
        state={origin}
        className={cn(buttonVariants({ variant: 'ghost' }), 'min-h-11 w-full')}
      >
        Voltar ao texto
      </Link>
    </div>
  );
}
