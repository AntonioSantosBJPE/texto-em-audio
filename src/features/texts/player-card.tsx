import { Pause, Play } from 'lucide-react';
import { type ReactNode, useEffect, useLayoutEffect, useRef } from 'react';
import type { VariantAudio } from '@/domain/audio';
import { useRegisterCard } from '@/shared/audio/card-presence';
import { useFocusRescue } from '@/shared/audio/use-focus-rescue';
import { usePlayer, usePlayerState } from '@/shared/audio/use-player';
import { formatDuration } from '@/shared/lib/format-duration';
import { formatSize } from '@/shared/lib/format-size';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { FileHead } from './file-head';
import { TOUCH } from './form-parts';
import { WaveSlider } from './wave-slider';

const STEP_BUTTON = cn('min-w-14 font-mono text-[13px]', TOUCH);

// O interior do cartão do áudio pronto: arquivo, onda, tempo, tocar e ±5 s. Só mostra o player quando o áudio desta
// variante é o que está carregado; senão, parado no começo, e tocar troca o áudio.
export function PlayerCard({
  audio,
  variantId,
  onPick,
  rejection,
}: {
  audio: VariantAudio;
  variantId: string;
  onPick: () => void;
  rejection: ReactNode;
}) {
  const player = usePlayer();
  const state = usePlayerState();
  useRegisterCard(variantId);
  // A URL é buscada quando o botão aparece: o toque já a encontra pronta (o Safari recusa tocar depois de uma espera).
  // Trocar o áudio muda `audio.id` e busca de novo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: o ID do arquivo é o gatilho
  useEffect(() => {
    player?.prepare(variantId);
  }, [player, variantId, audio.id]);

  const mine = state.variantId === variantId && state.status !== 'empty' && state.status !== 'missing';
  const status = mine ? state.status : 'paused';
  const failed = status === 'failed';
  // Carregando o primeiro áudio (ainda sem título): o protótipo mostra só os botões, sem a onda.
  const firstLoad = mine && status === 'loading' && state.current === null;
  const loading = mine && status === 'loading';

  // "Tentar de novo" some ao ser usado; o foco vai para o botão de tocar que aparece no lugar.
  const toggle = useRef<HTMLButtonElement>(null);
  const rescue = useRef(false);
  // O navegador não avisa (blur) quando o botão focado sai da tela: quem sabe é o foco e a saída dele, vistos aqui.
  const retryHasFocus = useRef(false);
  useLayoutEffect(() => {
    if (!rescue.current || failed) return;
    rescue.current = false;
    const active = document.activeElement;
    if (retryHasFocus.current || active === null || active === document.body) toggle.current?.focus();
    retryHasFocus.current = false;
  }, [failed]);

  // A falha tira a onda, o tocar e os ±5 s de cena; o foco que estava neles vai para "Tentar de novo".
  const controls = useRef<HTMLDivElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  useFocusRescue(controls, failed ? 'failed' : null, () => retry.current);

  const play = () => {
    if (!player) return;
    if (mine) player.toggle();
    else player.play([variantId]);
  };

  return (
    <>
      <FileHead
        name={audio.fileName}
        detail={`${formatDuration(audio.durationMs)} · ${formatSize(audio.sizeBytes)}`}
        action={
          <Button id="audio-pick" variant="ghost" size="sm" className={TOUCH} onClick={onPick}>
            Trocar
          </Button>
        }
      />
      {failed ? (
        <>
          <p role="alert" className="m-0 text-[13.5px] font-medium text-destructive">
            Não foi possível tocar o áudio.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              ref={retry}
              variant="outline"
              size="sm"
              className={TOUCH}
              onFocus={() => {
                retryHasFocus.current = true;
              }}
              onBlur={() => {
                retryHasFocus.current = false;
              }}
              onClick={() => {
                rescue.current = true;
                player?.retry();
              }}
            >
              Tentar de novo
            </Button>
          </div>
        </>
      ) : (
        <div ref={controls} className="contents">
          {!firstLoad && (
            <WaveSlider peaks={audio.peaks} durationMs={audio.durationMs} active={mine} ended={mine && state.ended} />
          )}
          <div className="flex items-center justify-center gap-3.5">
            <Button
              variant="ghost"
              className={STEP_BUTTON}
              aria-label="−5 s, voltar 5 segundos"
              disabled={!mine || firstLoad}
              onClick={() => player?.skipBack()}
            >
              −5 s
            </Button>
            <button
              ref={toggle}
              data-player-toggle=""
              type="button"
              aria-label={status === 'playing' || loading ? 'Pausar' : 'Tocar'}
              className="grid size-12 cursor-pointer place-items-center rounded-full bg-foreground text-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
              onClick={play}
            >
              {status === 'playing' || loading ? (
                <Pause aria-hidden className="size-[22px] fill-current" />
              ) : (
                <Play aria-hidden className="size-[22px] fill-current" />
              )}
            </button>
            <Button
              variant="ghost"
              className={STEP_BUTTON}
              aria-label="+5 s, avançar 5 segundos"
              disabled={!mine || firstLoad}
              onClick={() => player?.skipForward()}
            >
              +5 s
            </Button>
          </div>
          {loading && (
            <span role="status" className="text-center text-[13px] text-muted-foreground">
              Carregando…
            </span>
          )}
        </div>
      )}
      {rejection}
    </>
  );
}
