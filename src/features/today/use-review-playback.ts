import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { reviewOrigin, type TodayData } from '@/domain/today';
import { usePlayer, usePlayerState } from '@/shared/audio/use-player';
import { FIRST_SEED, reviewPlan } from './review-plan';

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] ?? FIRST_SEED;

// Tocar a revisão sem sair da Hoje (design 3.4). "Ligada" é derivado do motor: a fila é a playlist cujo `origin` é o do
// critério da revisão. Nada guardado aqui além da semente do próximo embaralhar.
export function useReviewPlayback(review: NonNullable<TodayData['review']>) {
  const player = usePlayer();
  const state = usePlayerState();
  const [seed, setSeed] = useState(FIRST_SEED);
  const { plan, summary } = useMemo(
    () => reviewPlan(review.items, seed, review.playbackRate),
    [review.items, review.playbackRate, seed],
  );

  const linked = state.playlist?.origin === reviewOrigin() && state.queue.length > 0;
  const playing = linked && (state.status === 'playing' || state.status === 'loading');
  const paused = linked && state.status === 'paused' && !state.ended;

  // A URL da primeira faixa já em mãos: o toque a encontra pronta (o Safari recusa tocar depois de uma espera). A
  // semente corrente é a que toca, então a faixa preparada é a primeira da fila.
  const first = plan.variantIds[0];
  useEffect(() => {
    if (!linked && first !== undefined) player?.prepare(first);
  }, [player, linked, first]);

  // No celular o mini-player surge com o toque e cobriria o botão tocado (o da revisão fica no fim da tela): ele volta à
  // vista, sem animação, respeitando a folga de `scroll-margin` do botão. Só depois do toque, nunca ao voltar à Hoje.
  const button = useRef<HTMLButtonElement>(null);
  const reveal = useRef(false);
  useEffect(() => {
    if (!playing || !reveal.current) return;
    reveal.current = false;
    button.current?.scrollIntoView?.({ block: 'nearest' });
  }, [playing]);

  const toggle = useCallback(() => {
    if (!player) return;
    if (playing) return player.pause();
    // Pausada: retoma a mesma fila, sem embaralhar de novo.
    if (paused) return player.resume();
    if (plan.variantIds.length === 0) return;
    reveal.current = true;
    player.play(plan.variantIds, 0, { playlist: plan.init });
    setSeed(newSeed());
  }, [player, playing, paused, plan]);

  return { summary, playing, toggle, button };
}
