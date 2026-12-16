import { z } from 'zod';
import { PLAYABLE_MAX_VARIANTS } from '@/domain/audio';
import type { PlaylistInit } from './player-playlist';
import { MARK_MAX_RATE, MARK_MIN_RATE } from './player-types';

// O que o aparelho guarda do player: quem ouvia, a fila, onde estava. Nunca a URL (vale por horas e é segredo) nem o
// título (a volta busca de novo).
export type SavedPlayer = {
  userId: string;
  variantIds: string[];
  index: number;
  positionMs: number;
  // Só quando a fila é uma playlist (1.10); o dado antigo, sem o campo, continua válido.
  playlist?: PlaylistInit | undefined;
};

export interface PlayerStore {
  // Só o que é do usuário e confere com o esquema; o resto some do aparelho e volta `null`.
  load(userId: string): SavedPlayer | null;
  save(saved: SavedPlayer): void;
  clear(): void;
}

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const PLAYER_STORAGE_KEY = 'tea.player.v1';

const savedSchema = z
  .strictObject({
    userId: z.string().min(1).max(200),
    variantIds: z.array(z.uuid()).min(1).max(PLAYABLE_MAX_VARIANTS),
    index: z.number().int().min(0),
    positionMs: z
      .number()
      .finite()
      .min(0)
      .max(24 * 60 * 60 * 1000),
    playlist: z
      .strictObject({
        origin: z.string().max(4000),
        repeat: z.boolean(),
        shuffled: z.boolean(),
        baseOrder: z.array(z.uuid()).max(PLAYABLE_MAX_VARIANTS),
        rate: z.number().finite().min(MARK_MIN_RATE).max(MARK_MAX_RATE),
      })
      .optional(),
  })
  .refine((saved) => saved.index < saved.variantIds.length);

// `storage` é `null` quando o aparelho não deixa usar (modo privado, bloqueado): o player funciona sem guardar nada.
export function createPlayerStore(storage: StorageLike | null): PlayerStore {
  const attempt = <T>(action: () => T): T | null => {
    try {
      return action();
    } catch {
      return null;
    }
  };
  const clear = () => {
    if (storage) attempt(() => storage.removeItem(PLAYER_STORAGE_KEY));
  };
  return {
    load(userId) {
      if (!storage) return null;
      const raw = attempt(() => storage.getItem(PLAYER_STORAGE_KEY));
      if (raw === null) return null;
      const parsed = attempt(() => savedSchema.safeParse(JSON.parse(raw)));
      if (!parsed?.success || parsed.data.userId !== userId) {
        // Inválido ou de outra conta: não serve a ninguém.
        clear();
        return null;
      }
      return parsed.data;
    },
    save(saved) {
      if (!storage) return;
      const body = JSON.stringify({
        userId: saved.userId,
        variantIds: saved.variantIds,
        index: saved.index,
        positionMs: Math.max(0, Math.round(saved.positionMs)),
        ...(saved.playlist ? { playlist: saved.playlist } : {}),
      });
      attempt(() => storage.setItem(PLAYER_STORAGE_KEY, body));
    },
    clear,
  };
}

// `localStorage` pode lançar só de ser lido (cookies bloqueados).
export function browserStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
