import { useCallback, useMemo, useState } from 'react';
import {
  buildQueue,
  moveItem,
  NO_EDIT,
  type OuvirSearch,
  type PlayableText,
  planPlaylist,
  type QueueEdit,
  queueKey,
  removeAt,
  reorderRest,
  selectTexts,
} from '@/domain/playlist';
import { usePlayer, usePlayerState } from '@/shared/audio/use-player';

// Semente da primeira prévia: fixa, para o servidor e o navegador desenharem a mesma ordem. Cada "Tocar fila" sorteia outra.
const FIRST_SEED = 1;
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] ?? FIRST_SEED;

type Options = {
  texts: readonly PlayableText[];
  playbackRate: number;
  search: OuvirSearch;
  change: (patch: Partial<OuvirSearch>) => void;
};

// A ponte entre a lista da tela e o motor (design 3.2). A lista mostra a fila do motor quando ela foi montada por este
// critério (`linked`); senão, a prévia, com a edição passageira (tirados e ordem) que zera ao trocar o critério.
export function usePlaylistQueue({ texts, playbackRate, search, change }: Options) {
  const player = usePlayer();
  const state = usePlayerState();
  const { criterion, shuffle, repeat, order } = search;
  const key = queueKey(criterion, order);
  const [edited, setEdited] = useState<{ key: string; edit: QueueEdit }>({ key, edit: NO_EDIT });
  const edit = edited.key === key ? edited.edit : NO_EDIT;
  const [seed, setSeed] = useState(FIRST_SEED);

  const selected = useMemo(() => selectTexts(texts, criterion), [texts, criterion]);
  const byVariant = useMemo(() => new Map(texts.map((text) => [text.variantId, text])), [texts]);
  const built = useMemo(
    () => buildQueue(selected, edit, { shuffle, seed, order }),
    [selected, edit, shuffle, seed, order],
  );

  const linked = state.playlist?.origin === key && state.queue.length > 0;
  // Texto apagado ou arquivado depois de montada a fila não está na consulta: sai da lista (o motor o pula se faltar áudio).
  const items = useMemo(
    () => (linked ? state.queue.flatMap((id) => byVariant.get(id) ?? []) : built.items),
    [linked, state.queue, byVariant, built.items],
  );
  const playingId = linked ? (state.queue[state.index] ?? null) : null;
  const currentIndex = playingId === null ? -1 : items.findIndex((item) => item.variantId === playingId);
  // D7 e decisão 2: com Embaralhar ligado e nada tocando a ordem é sorteada no "Tocar fila", então arrastar não vale.
  const reorderable = linked || !shuffle;
  const truncated = built.truncated;

  const record = useCallback(
    (next: readonly PlayableText[], removed?: number) => {
      setEdited({
        key,
        edit: {
          removed: removed === undefined ? edit.removed : [...edit.removed, removed],
          order: next.map((i) => i.number),
        },
      });
    },
    [key, edit.removed],
  );

  const play = useCallback(() => {
    if (!player || selected.length === 0) return;
    const fresh = newSeed();
    setSeed(fresh);
    const plan = planPlaylist(selected, { criterion, edit, shuffle, repeat, seed: fresh, rate: playbackRate, order });
    if (plan.variantIds.length === 0) return;
    player.play(plan.variantIds, 0, { playlist: plan.init });
  }, [player, selected, criterion, edit, shuffle, repeat, playbackRate, order]);

  const remove = useCallback(
    (index: number) => {
      const target = items[index];
      // Decisão 7: a faixa que toca não sai; o motor exige a atual na fila.
      if (target === undefined || (linked && index === currentIndex)) return;
      const next = removeAt(items, index);
      record(next, target.number);
      if (linked) player?.setQueue(next.map((item) => item.variantId));
    },
    [items, linked, currentIndex, record, player],
  );

  const move = useCallback(
    (from: number, to: number) => {
      if (!reorderable) return;
      const next = moveItem(items, from, to);
      record(next);
      if (linked) player?.setQueue(next.map((item) => item.variantId));
    },
    [items, reorderable, linked, record, player],
  );

  const toggleShuffle = useCallback(() => {
    const on = !(linked ? (state.playlist?.shuffled ?? shuffle) : shuffle);
    // Ligar Embaralhar desfaz a ordem "há mais tempo" (spec 4.9, D9).
    change(on ? { shuffle: on, order: 'number' } : { shuffle: on });
    if (!linked || !player) return;
    // D8: a faixa atual e as anteriores ficam; só as seguintes mudam, sem recarregar o áudio.
    const fresh = newSeed();
    setSeed(fresh);
    const base = buildQueue(selected, edit, { shuffle: false, seed: fresh }).items.map((item) => item.variantId);
    player.setQueue(reorderRest(state.queue, state.index, base, { shuffle: on, seed: fresh }), {
      shuffled: on,
      origin: on ? queueKey(criterion, 'number') : key,
    });
  }, [linked, state.playlist, state.queue, state.index, shuffle, change, player, selected, edit, criterion, key]);

  const toggleRepeat = useCallback(() => {
    const on = !(linked ? (state.playlist?.repeat ?? repeat) : repeat);
    change({ repeat: on });
    if (state.playlist !== null) player?.setRepeat(on);
  }, [linked, state.playlist, repeat, change, player]);

  return {
    items,
    selected,
    linked,
    currentIndex,
    reorderable,
    truncated,
    shuffleOn: linked ? (state.playlist?.shuffled ?? shuffle) : shuffle,
    repeatOn: linked ? (state.playlist?.repeat ?? repeat) : repeat,
    byVariant,
    play,
    remove,
    move,
    toggleShuffle,
    toggleRepeat,
  };
}
