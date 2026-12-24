import { Headphones, Pause, Play, Repeat, Shuffle, SkipBack, SkipForward } from 'lucide-react';
import { type ReactNode, useRef } from 'react';
import { canGoNext, type PlayableText } from '@/domain/playlist';
import { panelKey, useRegisterCard } from '@/shared/audio/card-presence';
import { useFocusRescue } from '@/shared/audio/use-focus-rescue';
import { usePlayer, usePlayerPosition, usePlayerState } from '@/shared/audio/use-player';
import { PHASE_COLOR } from '@/shared/components/filter-chip';
import { RetryButton } from '@/shared/components/retry-button';
import { formatDuration } from '@/shared/lib/format-duration';
import { numberLabel, textsLabel, totalLabel } from '@/shared/lib/labels';
import { PHASE_INFO } from '@/shared/lib/phases';
import { useCssVar } from '@/shared/lib/use-css-var';
import { cn } from '@/shared/lib/utils';
import { useListenCount } from '@/shared/listen/use-listen-queue';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { useSessionListens } from './session-listens';

const NEXT_LIST = 4;
const ICON = 'cursor-pointer text-muted-foreground hover:bg-muted max-desk:size-11';

export type TrackControls = {
  // Embaralhar e repetir como a tela os mostra (a fila que toca, se for esta; senão a URL).
  shuffleOn: boolean;
  repeatOn: boolean;
  onShuffle: () => void;
  onRepeat: () => void;
  // "Tocar fila" quando nada da playlist toca ainda.
  onPlay: () => void;
};

type BodyProps = TrackControls & {
  // A faixa que aparece quando nada da playlist toca ("Pronto para tocar"), e as que viriam depois dela.
  idle: PlayableText | undefined;
  idleNext: readonly PlayableText[];
  byVariant: ReadonlyMap<string, PlayableText>;
  size: 'panel' | 'full';
  // Título que recebe o foco ao abrir a vista cheia.
  titleRef?: React.RefObject<HTMLHeadingElement | null>;
};

function Bar({ durationMs, active }: { durationMs: number; active: boolean }) {
  const position = usePlayerPosition(250);
  const state = usePlayerState();
  const fill = useRef<HTMLElement>(null);
  const percent = active && durationMs > 0 && !state.ended ? Math.min(100, (position / durationMs) * 100) : 0;
  useCssVar(fill, '--p', `${percent}%`);
  return (
    <div aria-hidden className="mt-4 mb-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
      <i ref={fill} className="block h-full w-[var(--p,0%)] rounded-full bg-[var(--c)]" />
    </div>
  );
}

function Elapsed({ active }: { active: boolean }) {
  const position = usePlayerPosition(1000);
  const state = usePlayerState();
  return <>{formatDuration(active && !state.ended ? position : 0)}</>;
}

// A faixa que o cartão mostra: a que toca (se for da playlist) ou a primeira da fila montada.
function useShownText(idle: PlayableText | undefined, byVariant: ReadonlyMap<string, PlayableText>) {
  const state = usePlayerState();
  const active = state.playlist !== null && state.status !== 'empty';
  return { active, text: active ? byVariant.get(state.variantId ?? '') : idle };
}

// Com o cartão na tela ele já controla o áudio: o mini-player some enquanto ele mostra a faixa que toca.
export function CardPresence({ variantId, panel = false }: { variantId: string; panel?: boolean }) {
  useRegisterCard(panel ? panelKey(variantId) : variantId);
  return null;
}

// O cartão da faixa, o mesmo no painel do computador e na vista cheia do celular: disco, título, barra, controles, escutas e
// "a seguir". Tudo vem do motor; o que não é do motor (número, fase, escutas) vem do texto tocável.
export function TrackBody({ idle, idleNext, byVariant, size, titleRef, ...controls }: BodyProps) {
  const player = usePlayer();
  const state = usePlayerState();
  const sessionCount = useSessionListens();
  const { active, text } = useShownText(idle, byVariant);
  const title = text?.title ?? (active ? (state.current?.title ?? 'Áudio') : 'Nada tocando');
  const durationMs = active ? (state.current?.durationMs ?? text?.durationMs ?? 0) : (text?.durationMs ?? 0);
  const listens = useListenCount(text?.textId ?? '', text?.listens ?? 0);
  const failed = active && state.status === 'failed';
  const missing = active && state.status === 'missing';
  const playing = active && (state.status === 'playing' || state.status === 'loading');
  const upNext = active
    ? state.queue
        .slice(state.index + 1)
        .flatMap((id) => byVariant.get(id) ?? [])
        .slice(0, NEXT_LIST)
    : idleNext.slice(0, NEXT_LIST);
  const rest = active ? state.queue.length - state.index - 1 : 0;
  const restMs = active
    ? state.queue.slice(state.index + 1).reduce((sum, id) => sum + (byVariant.get(id)?.durationMs ?? 0), 0)
    : 0;
  const big = size === 'full';
  // Tocar e "Tentar de novo" se revezam no mesmo lugar: o foco que estava num passa ao outro.
  const transport = useRef<HTMLDivElement>(null);
  useFocusRescue(
    transport,
    failed ? 'failed' : 'ready',
    () => transport.current?.querySelector<HTMLElement>('[data-retry="track"], [data-player-toggle]') ?? null,
  );

  return (
    <div className={cn('grid gap-0', text === undefined ? '[--c:var(--muted-foreground)]' : PHASE_COLOR[text.phase])}>
      <div
        aria-hidden
        className={cn(
          'relative mx-auto grid aspect-square w-full place-items-center rounded-full border border-border after:absolute after:inset-[36%] after:rounded-full after:border after:border-border after:bg-card after:content-[""]',
          big ? 'my-[18px] mb-[22px] max-w-[220px]' : 'my-3.5 mb-4 max-w-[230px]',
        )}
      >
        <i
          data-playing={playing}
          className="absolute inset-0 rounded-full bg-[repeating-radial-gradient(circle_at_50%_50%,color-mix(in_oklab,var(--c)_70%,transparent)_0_2px,transparent_2px_7px)] data-[playing=true]:motion-safe:animate-[spin_18s_linear_infinite]"
        />
        <span className="relative z-10 font-mono text-[15px] font-semibold text-[var(--c)]">
          {text === undefined ? '—' : numberLabel(text.number)}
        </span>
      </div>
      {big && text !== undefined && <PhaseBadge phase={text.phase} className="mb-2 justify-self-start" />}
      <h2
        ref={titleRef}
        tabIndex={titleRef ? -1 : undefined}
        className="m-0 mb-2 font-read text-[26px]/[1.15] font-medium tracking-[-0.01em] outline-none"
      >
        {title}
      </h2>
      <Bar durationMs={durationMs} active={active} />
      <div className="flex justify-between font-mono text-[11.5px] font-medium text-muted-foreground">
        <span>
          <Elapsed active={active} />
        </span>
        <span>{formatDuration(durationMs)}</span>
      </div>

      <div ref={transport} className="mt-3.5 flex items-center justify-between">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Embaralhar"
          aria-pressed={controls.shuffleOn}
          className={cn(
            ICON,
            controls.shuffleOn && 'text-[color-mix(in_oklab,var(--phase-praticar)_70%,var(--foreground))]',
          )}
          onClick={controls.onShuffle}
        >
          <Shuffle aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Texto anterior"
          disabled={!active || missing}
          className={cn(ICON, 'text-foreground')}
          onClick={() => player?.previous()}
        >
          <SkipBack aria-hidden className="fill-current" />
        </Button>
        {failed ? (
          <RetryButton className="max-desk:min-h-11" data-retry="track" onClick={() => player?.retry()} />
        ) : (
          <button
            type="button"
            data-player-toggle=""
            aria-label={playing ? 'Pausar' : 'Tocar'}
            disabled={missing}
            className={cn(
              'grid cursor-pointer place-items-center rounded-full bg-foreground text-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring disabled:opacity-50',
              big ? 'size-16' : 'size-[54px]',
            )}
            onClick={() => (active ? player?.toggle() : controls.onPlay())}
          >
            {playing ? (
              <Pause aria-hidden className={cn('fill-current', big ? 'size-[26px]' : 'size-[22px]')} />
            ) : (
              <Play aria-hidden className={cn('fill-current', big ? 'size-[26px]' : 'size-[22px]')} />
            )}
          </button>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label="Próximo texto"
          focusableWhenDisabled
          disabled={!active || !canGoNext(state)}
          className={cn(ICON, 'text-foreground aria-disabled:pointer-events-none aria-disabled:opacity-50')}
          onClick={() => player?.next()}
        >
          <SkipForward aria-hidden className="fill-current" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Repetir a fila"
          aria-pressed={controls.repeatOn}
          className={cn(
            ICON,
            controls.repeatOn && 'text-[color-mix(in_oklab,var(--phase-praticar)_70%,var(--foreground))]',
          )}
          onClick={controls.onRepeat}
        >
          <Repeat aria-hidden />
        </Button>
      </div>

      {(failed || missing) && (
        <p role="alert" className="m-0 mt-3 text-center text-[13px] font-medium text-destructive">
          {failed ? 'Falha ao tocar' : 'Este áudio não existe mais'}
        </p>
      )}

      <div className="mt-4 flex items-center justify-between border-t border-border pt-3 font-mono text-xs font-medium text-muted-foreground">
        <span>
          <Headphones aria-hidden className="mr-1 inline size-[13px] align-[-2px]" />
          <b className="font-medium text-foreground">{listens}</b> {listens === 1 ? 'escuta' : 'escutas'}
          <span className="max-desk:hidden"> deste texto</span>
        </span>
        <span>
          sessão <b className="font-medium text-foreground">{sessionCount}</b>
        </span>
      </div>

      <div className="mt-4 mb-1 flex items-baseline justify-between font-mono text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        <span>A seguir</span>
        {big && rest > 0 && (
          <span>
            {textsLabel(rest)} · {totalLabel(restMs)}
          </span>
        )}
      </div>
      <div className="grid gap-0.5">
        {upNext.map((item) => (
          <div key={item.variantId} className="flex items-center gap-2.5 rounded-lg px-1 py-[7px]">
            <span className="w-[30px] font-mono text-[11.5px] font-semibold text-muted-foreground">
              {numberLabel(item.number)}
            </span>
            <span className="min-w-0 flex-1 truncate font-read text-[14.5px] font-medium">{item.title}</span>
            <span className="font-mono text-[11px] font-medium text-muted-foreground">
              {formatDuration(item.durationMs)}
            </span>
          </div>
        ))}
        {upNext.length === 0 && text !== undefined && (
          <p className="m-0 text-[13px] text-muted-foreground">
            {controls.repeatOn ? 'A fila recomeça do início.' : 'Fim da fila.'}
          </p>
        )}
      </div>
    </div>
  );
}

function PhaseBadge({ phase, className }: { phase: PlayableText['phase']; className?: string }) {
  return (
    <Badge variant={PHASE_INFO[phase].variant} className={className}>
      {PHASE_INFO[phase].label}
    </Badge>
  );
}

// O painel do computador (à direita da montagem).
export function NowPlaying(props: Omit<BodyProps, 'size' | 'titleRef'>) {
  const state = usePlayerState();
  const { active, text } = useShownText(props.idle, props.byVariant);
  let heading: ReactNode = 'Pronto para tocar';
  if (active) heading = `Tocando · ${state.index + 1} de ${state.queue.length}`;
  return (
    <section
      aria-label="Tocando"
      className="sticky top-5 grid gap-0 rounded-[14px] border border-border bg-card p-5 shadow-card"
    >
      {active && state.variantId !== null && <CardPresence panel variantId={state.variantId} />}
      <div className="flex items-center justify-between gap-2">
        <p className="m-0 font-mono text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
          {heading}
        </p>
        {text !== undefined && <PhaseBadge phase={text.phase} />}
      </div>
      <TrackBody {...props} size="panel" />
    </section>
  );
}
