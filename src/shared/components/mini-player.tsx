import { Link, useRouter } from '@tanstack/react-router';
import { Pause, Play, RotateCw, SkipForward, X } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { canGoNext } from '@/domain/playlist';
import { panelKey, useCardShown } from '@/shared/audio/card-presence';
import { useFocusRescue } from '@/shared/audio/use-focus-rescue';
import { useMobileMiniVisible } from '@/shared/audio/use-mini-player-visible';
import { usePlayer, usePlayerPosition, usePlayerState } from '@/shared/audio/use-player';
import { RetryButton } from '@/shared/components/retry-button';
import { formatDuration } from '@/shared/lib/format-duration';
import { useCssVar } from '@/shared/lib/use-css-var';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

// Onde o foco cai quando o "x" tira o mini-player da tela: o botão de tocar de um cartão que esteja à vista, senão o
// conteúdo principal. Nunca o body. Com uma troca de tela pendente, o cartão à vista é o da tela que vai sair: só o
// conteúdo continua.
export const MAIN_CONTENT_ID = 'conteudo';
const focusAfterClose = (leaving: boolean) => {
  const toggle = leaving ? null : document.querySelector<HTMLElement>('[data-player-toggle]');
  (toggle ?? document.getElementById(MAIN_CONTENT_ID))?.focus();
};

// A faixa fina de progresso no pé do mini-player. Só este pedaço acompanha a posição.
function Progress({ durationMs, ended }: { durationMs: number; ended: boolean }) {
  const position = usePlayerPosition(250);
  const ref = useRef<HTMLSpanElement>(null);
  const percent = durationMs > 0 && !ended ? Math.min(100, (position / durationMs) * 100) : 0;
  useCssVar(ref, '--mp', `${percent}%`);
  return <span ref={ref} aria-hidden className="absolute bottom-0 left-0 h-0.5 w-[var(--mp,0%)] bg-primary" />;
}

function Clock({ ended }: { ended: boolean }) {
  const position = usePlayerPosition(1000);
  return <>{formatDuration(ended ? 0 : position)}</>;
}

const ICON_BUTTON = 'cursor-pointer text-foreground hover:bg-muted';
const SMALL = 'block truncate font-mono text-[11px] font-medium text-muted-foreground';

// O que o mini-player diz do momento. Só carregando e falha são anunciados: o tempo anda e não vai para região viva.
function Status({ layout }: { layout: Layout }) {
  const { status, current, queue, index, ended } = usePlayerState();
  if (status === 'loading') {
    return (
      <small role="status" className={SMALL}>
        Carregando…
      </small>
    );
  }
  if (status === 'failed') {
    return (
      <small role="alert" className={cn(SMALL, 'whitespace-normal text-destructive')}>
        Falha ao tocar
      </small>
    );
  }
  if (status === 'missing') {
    return (
      <small role="alert" className={cn(SMALL, 'whitespace-normal text-destructive')}>
        Este áudio não existe mais
      </small>
    );
  }
  if (queue.length > 1) {
    return (
      <small className={SMALL}>
        Fila · {index + 1}/{queue.length}
      </small>
    );
  }
  const label = current?.variantLabel ?? '';
  // O tempo vem antes do nome da variante: um nome comprido não o empurra para fora.
  return (
    <small className={SMALL} data-layout={layout}>
      <Clock ended={ended} />
      {label === '' ? '' : ` · ${label}`}
    </small>
  );
}

type Layout = 'bar' | 'side';

function Title({ layout }: { layout: Layout }) {
  const { current } = usePlayerState();
  const text = current?.title ?? 'Áudio';
  const name = (
    <b className={cn('block truncate font-read font-medium', layout === 'bar' ? 'text-sm' : 'text-sm/[1.3]')}>{text}</b>
  );
  return (
    <div className="min-w-0 flex-1">
      {current === null ? (
        name
      ) : (
        // O título leva ao Detalhe do texto, na variante que toca (o Detalhe tira o parâmetro se ela for a primeira).
        <Link
          to="/textos/$textId"
          params={{ textId: current.textId }}
          search={{ variante: current.variantId }}
          className="block rounded-sm focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {name}
        </Link>
      )}
      <Status layout={layout} />
    </div>
  );
}

// Tocar/pausar, "Tentar de novo", próximo e fechar, com o foco cuidado: o que desaparece ao ser usado deixa o foco num
// lugar que existe.
function useControls(root: React.RefObject<HTMLElement | null>) {
  const player = usePlayer();
  const router = useRouter();
  const { status } = usePlayerState();
  const rescue = useRef(false);
  const retryHasFocus = useRef(false);
  // A falha tira o botão de tocar de cena; o foco que estava nele vai para "Tentar de novo" (ou "Fechar", se o áudio sumiu).
  useFocusRescue(
    root,
    status === 'failed' || status === 'missing' ? status : null,
    (kind) =>
      root.current?.querySelector<HTMLElement>(kind === 'failed' ? '[data-mini-retry]' : '[data-mini-close]') ?? null,
  );
  useLayoutEffect(() => {
    if (!rescue.current || status === 'failed') return;
    rescue.current = false;
    const active = document.activeElement;
    if (retryHasFocus.current || active === null || active === document.body) {
      root.current?.querySelector<HTMLElement>('[data-mini-toggle]')?.focus();
    }
    retryHasFocus.current = false;
  }, [status, root]);
  return {
    player,
    retryProps: {
      'data-mini-retry': '',
      onFocus: () => {
        retryHasFocus.current = true;
      },
      onBlur: () => {
        retryHasFocus.current = false;
      },
      onClick: () => {
        rescue.current = true;
        player?.retry();
      },
    },
    close: () => {
      player?.close();
      const { location, resolvedLocation } = router.state;
      focusAfterClose(resolvedLocation !== undefined && resolvedLocation.pathname !== location.pathname);
    },
  };
}

type ControlsProps = { layout: Layout; controls: ReturnType<typeof useControls> };

function ToggleButton({ layout, controls }: ControlsProps) {
  const { status } = usePlayerState();
  const playing = status === 'playing' || status === 'loading';
  return (
    <Button
      variant="ghost"
      size="icon"
      data-mini-toggle=""
      aria-label={playing ? 'Pausar' : 'Tocar'}
      className={cn(ICON_BUTTON, layout === 'bar' ? 'size-11' : 'size-[34px]')}
      onClick={() => controls.player?.toggle()}
    >
      {playing ? <Pause aria-hidden className="fill-current" /> : <Play aria-hidden className="fill-current" />}
    </Button>
  );
}

function NextButton({ layout }: { layout: Layout }) {
  const player = usePlayer();
  const state = usePlayerState();
  if (state.queue.length < 2) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Próximo"
      focusableWhenDisabled
      disabled={!canGoNext(state)}
      className={cn(
        ICON_BUTTON,
        'aria-disabled:pointer-events-none aria-disabled:opacity-50',
        layout === 'bar' ? 'size-11' : 'size-[34px]',
      )}
      onClick={() => player?.next()}
    >
      <SkipForward aria-hidden />
    </Button>
  );
}

function CloseButton({ layout, controls }: ControlsProps) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Fechar o player"
      data-mini-close=""
      className={cn(ICON_BUTTON, layout === 'bar' ? 'size-11' : 'size-[26px] -mt-1 -mr-1')}
      onClick={controls.close}
    >
      <X aria-hidden />
    </Button>
  );
}

function StepButton({ delta, controls }: { delta: -5 | 5; controls: ReturnType<typeof useControls> }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={delta < 0 ? '−5 s, voltar 5 segundos' : '+5 s, avançar 5 segundos'}
      className={cn(ICON_BUTTON, 'size-[34px] font-mono text-xs')}
      onClick={() => (delta < 0 ? controls.player?.skipBack() : controls.player?.skipForward())}
    >
      {delta < 0 ? '−5' : '+5'}
    </Button>
  );
}

// Celular: uma faixa acima da barra inferior (e do Salvar, no cadastro). Computador: no pé do menu lateral, e recolhido
// só tocar/pausar, com o título na dica.
export function MiniPlayer({ layout, collapsed = false }: { layout: Layout; collapsed?: boolean }) {
  const state = usePlayerState();
  const mobileVisible = useMobileMiniVisible();
  const panelShown = useCardShown(state.variantId === null ? null : panelKey(state.variantId));
  const root = useRef<HTMLElement>(null);
  const controls = useControls(root);
  // Marcando, o áudio é só da marcação: o mini-player some (no computador e no celular) e volta ao sair.
  if (state.status === 'empty' || state.session) return null;
  const durationMs = state.current?.durationMs ?? 0;
  const { status } = state;
  const title = state.current?.title ?? 'Áudio';

  if (layout === 'bar') {
    // Com o cartão do mesmo áudio na tela, o cartão já controla: o mini-player não aparece.
    if (!mobileVisible) return null;
    return (
      <div className="bg-background px-2.5 pt-2 pb-2 desk:hidden">
        <section
          ref={root}
          aria-label="Player"
          className="relative flex items-center gap-1 overflow-hidden rounded-[14px] border border-border bg-card py-2 pr-2 pl-3 shadow-card"
        >
          <Title layout="bar" />
          {status === 'failed' ? (
            <RetryButton className="max-desk:min-h-11" {...controls.retryProps} />
          ) : (
            status !== 'missing' && <ToggleButton layout="bar" controls={controls} />
          )}
          <NextButton layout="bar" />
          <CloseButton layout="bar" controls={controls} />
          <Progress durationMs={durationMs} ended={state.ended} />
        </section>
      </div>
    );
  }

  // O painel "Tocando" do computador já mostra e controla esta faixa.
  if (panelShown) return null;

  if (collapsed) {
    return (
      <section
        ref={root}
        aria-label="Player"
        title={title}
        className="relative grid justify-items-center overflow-hidden rounded-xl border border-border bg-background px-0.5 pt-1.5 pb-2"
      >
        {status === 'failed' ? (
          <RetryButton
            variant="ghost"
            size="icon"
            aria-label="Tentar de novo"
            className={cn(ICON_BUTTON, 'size-[34px]')}
            {...controls.retryProps}
          >
            <RotateCw aria-hidden />
          </RetryButton>
        ) : status === 'missing' ? (
          <CloseButton layout="side" controls={controls} />
        ) : (
          <ToggleButton layout="side" controls={controls} />
        )}
        <Progress durationMs={durationMs} ended={state.ended} />
      </section>
    );
  }

  return (
    <section
      ref={root}
      aria-label="Player"
      className="relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5 overflow-hidden rounded-xl border border-border bg-background py-2.5 pr-2.5 pb-2 pl-3"
    >
      <div className="flex items-start gap-1">
        <Title layout="side" />
        <CloseButton layout="side" controls={controls} />
      </div>
      {status === 'failed' && (
        <div className="flex justify-center">
          <RetryButton className="max-desk:min-h-11" {...controls.retryProps} />
        </div>
      )}
      {status !== 'failed' && status !== 'missing' && (
        <div className="flex items-center justify-center gap-1">
          <StepButton delta={-5} controls={controls} />
          <ToggleButton layout="side" controls={controls} />
          <StepButton delta={5} controls={controls} />
          <NextButton layout="side" />
        </div>
      )}
      <Progress durationMs={durationMs} ended={state.ended} />
    </section>
  );
}
